// The web service: one page, one call that streams Grandma at work, and one that shows the last sweater.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readYear, GitHubError } from './lib/github.mjs';
import { findFacts } from './lib/facts.mjs';
import { knitWithGrandma } from './lib/grandma.mjs';
import { drawSweater } from './lib/knit.mjs';
import { createMemory, sinceLastTime } from './lib/memory.mjs';

const PUBLIC = join(fileURLToPath(new URL('.', import.meta.url)), 'public');
const FILES = new Set(['index.html', 'style.css', 'app.js', 'demo.mp4', 'fonts/kalam-latin-400-normal.woff2', 'fonts/kalam-latin-700-normal.woff2', 'fonts/mountains-of-christmas-latin-700-normal.woff2']);
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.woff2': 'font/woff2', '.mp4': 'video/mp4' };
const LOGIN = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i;
const HEADERS = {
  'content-security-policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
};

/** Allows `max` uses in any window of `ms`. */
function allowance(max, ms) {
  let used = [];
  return () => {
    const now = Date.now();
    used = used.filter((t) => now - t < ms);
    if (used.length >= max) return false;
    used.push(now);
    return true;
  };
}

export function createApp({ gateway, dataDir, env = process.env, now = () => new Date(), log = console.error, demo = false, tracer }) {
  const memory = createMemory(dataDir);
  const busy = new Set();
  // GitHub allows 30 searches a minute, and a sweater takes up to four.
  // It also objects to bursts, so this stays well under.
  const mayRead = allowance(5, 60_000);
  const mayThink = allowance(Number(env.GRANDMA_MODEL_SWEATERS_PER_DAY ?? 100), 86_400_000);
  const rest = Number(env.GRANDMA_REST_MINUTES ?? 10) * 60_000;

  const show = (record) => ({ login: record.login, year: record.year, svg: drawSweater(record.sweater, record.login, record.year), sweater: { ...record.sweater, note: undefined }, visits: record.visits, knittedAt: record.lastVisit, demo });

  async function knit(login, send) {
    const before = await memory.recall(login);
    if (before && now() - new Date(before.lastVisit) < rest) {
      send({ type: 'step', kind: 'note', text: "Grandma only just finished yours. Here it is again." });
      return send({ type: 'sweater', ...show(before) });
    }
    if (!mayRead()) throw new GitHubError('There is a queue at the door. Try again in a minute.', 'BUSY');

    send({ type: 'step', kind: 'read', text: before ? `Oh, it's ${before.login} again! Reading what you've been up to` : `Putting my glasses on to read about ${login}` });
    const data = await readYear(gateway, login, now());
    const facts = findFacts(data, now());
    const since = sinceLastTime(before, data);
    const { note, ...sweater } = await knitWithGrandma({
      gateway, facts, since, env, log, tracer, login: data.login, year: data.year,
      useModel: mayThink(),
      onStep: (step) => send({ type: 'step', ...step }),
    });
    const record = {
      login: data.login, year: data.year, totalCommits: data.totalCommits, readAll: data.readAll, sweater,
      note: note || before?.note || '',
      visits: (before?.visits ?? 0) + 1,
      lastVisit: now().toISOString(),
      unfinished: data.repos.filter((r) => facts.unfinished?.evidence.some((e) => e.startsWith(`${r.name},`))).map(({ name, pushed }) => ({ name, pushed })),
    };
    await memory.keep(login, record);
    send({ type: 'sweater', ...show(record) });
  }

  async function handle(req, res) {
    const url = new URL(req.url, 'http://grandma');
    const reply = (status, body, headers = {}) => {
      res.writeHead(status, { ...HEADERS, 'content-type': 'application/json; charset=utf-8', ...headers });
      res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
    };

    if (url.pathname === '/api/knit') {
      if (req.method !== 'POST') return reply(405, { error: 'Use POST.' }, { allow: 'POST' });
      // Another site's page can't send this type without asking first, so it can't spend Grandma's yarn.
      if (!/^application\/json\b/.test(req.headers['content-type'] ?? '')) return reply(415, { error: 'Send JSON.' });
      let raw = '';
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 500) return reply(413, { error: 'Too long.' }, { connection: 'close' });
      }
      let login;
      try { login = JSON.parse(raw)?.login; } catch { /* answered below */ }
      if (typeof login !== 'string' || !LOGIN.test(login)) return reply(400, { error: "That doesn't look like a GitHub username, dear." });
      const key = login.toLowerCase();
      if (busy.has(key)) return reply(409, { error: 'Grandma is already knitting that one.' });
      busy.add(key);
      res.writeHead(200, { ...HEADERS, 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store', 'x-accel-buffering': 'no' });
      const send = (event) => { if (!res.destroyed) res.write(`${JSON.stringify(event)}\n`); };
      try {
        await knit(login, send);
      } catch (error) {
        if (!(error instanceof GitHubError)) log(error);
        send({ type: 'error', text: error instanceof GitHubError ? error.message : 'Grandma dropped a stitch. Please try again.' });
      } finally {
        busy.delete(key);
      }
      return res.end();
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') return reply(405, { error: 'Use GET.' }, { allow: 'GET, HEAD' });

    if (url.pathname === '/api/sweater') {
      const login = url.searchParams.get('u') ?? '';
      const record = LOGIN.test(login) ? await memory.recall(login) : null;
      return record ? reply(200, show(record), { 'cache-control': 'no-store' }) : reply(404, { error: 'No sweater yet.' });
    }
    if (url.pathname === '/api/health') {
      const c = await gateway.connections();
      return reply(200, { ok: true, github: Boolean(c.github), model: Boolean(c.openrouter), demo }, { 'cache-control': 'no-store' });
    }

    const name = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    if (!FILES.has(name)) return reply(404, { error: 'Not found.' });
    const cache = name.endsWith('.woff2') ? 'public, max-age=604800' : 'no-cache';
    return reply(200, await readFile(join(PUBLIC, name)), { 'content-type': TYPES[extname(name)], 'cache-control': cache });
  }

  return createServer((req, res) => {
    handle(req, res).catch((error) => {
      log(error);
      if (!res.headersSent) res.writeHead(500, { 'content-type': 'application/json' });
      res.end();
    });
  });
}
