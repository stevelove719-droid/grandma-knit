import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../app.mjs';
import { createGateway, readConnections } from '../lib/gateway.mjs';
import { findFacts, localTime, longestStreak } from '../lib/facts.mjs';
import { readYear, sweaterYear } from '../lib/github.mjs';
import { workbasket, knitWithGrandma } from '../lib/grandma.mjs';
import { drawSweater, patchFor } from '../lib/knit.mjs';
import { MOTIFS, SIZE, YARN } from '../lib/motifs.mjs';
import { sinceLastTime } from '../lib/memory.mjs';
import { DEMO_NOW, inventedGateway, inventedYear, json } from './invented.mjs';

const NOW = new Date(DEMO_NOW);
const read = () => readYear(inventedGateway(), 'sam', NOW);
const call = (name, args, id = name) => ({ id, type: 'function', function: { name, arguments: typeof args === 'string' ? args : JSON.stringify(args) } });
const turn = (...tool_calls) => json({ choices: [{ message: { role: 'assistant', content: null, tool_calls } }] });

async function start(options = {}) {
  const dataDir = await mkdtemp(join(tmpdir(), 'grandma-'));
  const server = createApp({ gateway: inventedGateway(), dataDir, env: {}, now: () => NOW, log() {}, ...options });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const knit = async (login, headers = { 'content-type': 'application/json' }) => {
    const res = await fetch(`${base}/api/knit`, { method: 'POST', headers, body: JSON.stringify({ login }) });
    const events = res.ok ? (await res.text()).trim().split('\n').map((l) => JSON.parse(l)) : [];
    return { res, events, last: events.at(-1) };
  };
  return { base, knit, dataDir, close: () => new Promise((resolve) => server.close(resolve)) };
}

test('every motif is 13 by 13 in known yarn, and shows up on every body colour', () => {
  for (const [name, rows] of Object.entries(MOTIFS)) {
    assert.equal(rows.length, SIZE, name);
    for (const row of rows) assert.ok(row.length === SIZE && [...row].every((c) => c === '.' || YARN[c]), name);
  }
  const same = { body: 'O', bands: 'T', trim: 'P' };
  assert.equal(patchFor('snowflake', same), null);
  assert.notEqual(patchFor('crab', same), null);
});

test('connections are found wherever the gateway lists them, and no key is sent', async () => {
  const answer = { connections: [{ provider: 'github', gateway_base_url: 'http://sprite.internal/v1/gateway/github/conn_1/' }, { provider: 'openrouter', gateway_base_url: 'http://sprite.internal/v1/gateway/openrouter/conn_2' }], restricted: [{ provider: 'slack', gateway_base_url: 'http://sprite.internal/v1/gateway/slack/conn_3' }], available: [{ setup_url: 'x' }] };
  assert.deepEqual(readConnections(answer), { github: 'http://sprite.internal/v1/gateway/github/conn_1', openrouter: 'http://sprite.internal/v1/gateway/openrouter/conn_2' });
  const seen = [];
  const gateway = createGateway({ env: {}, fetch: async (url, init) => { seen.push([url, init]); return json(url.endsWith('/list') ? answer : {}); } });
  await gateway.request('github', '/users/sam');
  assert.equal(seen[1][0], 'http://sprite.internal/v1/gateway/github/conn_1/users/sam');
  assert.ok(!Object.keys(seen[1][1].headers).some((h) => /auth/i.test(h)));
  await assert.rejects(createGateway({ env: {}, fetch: async () => json({}) }).request('github', '/'), { code: 'NOT_CONNECTED' });
});

test('GitHub is only read, only public work is asked for, and private things are dropped', async () => {
  const gateway = inventedGateway({ year: (login) => { const y = inventedYear(login); y.commits.items[0].repository.private = true; return y; } });
  const data = await readYear(gateway, 'sam', NOW);
  assert.ok(gateway.requests.every((r) => !r.method && !r.body));
  assert.ok(gateway.requests.filter((r) => r.path.startsWith('/search')).every((r) => decodeURIComponent(r.path).includes('is:public')));
  assert.equal(data.commits.length, 68);
  assert.ok(!JSON.stringify(data).includes('secret-plans'));
});

test('hours come from the time zone in the commit, and January still belongs to last year', () => {
  assert.equal(localTime('2026-12-24T03:10:00.000-05:00').hour, 3);
  assert.equal(longestStreak([5, 3, 4, 4, 9]), 3);
  assert.equal(sweaterYear(new Date('2027-01-01T05:00:00Z')), 2026);
});

test('the facts match the invented year', async () => {
  const facts = findFacts(await read(), NOW);
  assert.match(facts.night.text, /^9 commits made between midnight and 5 AM$/);
  assert.match(facts.unfinished.text, /^2 projects started in 2026/);
  assert.deepEqual(facts.unfinished.evidence.map((e) => e.split(',')[0]), ['blockchain-for-socks', 'my-own-email-client']);
  assert.match(facts.streak.text, /9 days/);
  assert.match(facts.stars.text, /^36 stars/);
  assert.match(facts.merged.text, /^14 pull requests/);
  assert.equal(facts['lang-rust'].motif, 'crab');
  for (const f of Object.values(facts)) assert.ok(MOTIFS[f.motif], f.id);
});

test('someone with an empty year still gets a sweater', async () => {
  const empty = (login) => ({ user: { login }, commits: { total_count: 0, items: [] }, prs: { total_count: 0 }, repos: [] });
  const gateway = inventedGateway({ year: empty });
  const facts = findFacts(await readYear(gateway, 'newbie', NOW), NOW);
  assert.deepEqual(Object.keys(facts), ['year']);
  const sweater = await knitWithGrandma({ gateway, login: 'newbie', year: 2026, facts, since: null, env: {} });
  assert.equal(sweater.motifs.length, 1);
  assert.ok(sweater.greeting && sweater.words);
  assert.match(drawSweater(sweater, 'newbie', 2026), /^<svg.*<\/svg>$/s);
});

test('Grandma may not knit what no fact backs, or say a number she was not told', async () => {
  const { use, sweater } = workbasket(findFacts(await read(), NOW), null);
  assert.equal(use('knit_motif', { fact: 'lottery', remark: 'You won!' }).ok, false);
  assert.equal(use('knit_motif', { fact: 'night', remark: 'All 5000 of them, at night!' }).ok, false);
  assert.equal(use('knit_words', { words: '777 BUGS' }).ok, false);
  assert.equal(use('knit_words', { words: 'FAR TOO MANY LETTERS' }).ok, false);
  assert.equal(use('finish', { greeting: 'Done.' }).ok, false);
  assert.equal(use('constructor', {}).ok, false);
  assert.equal(use('knit_motif', { fact: 'night', remark: 'All 9 of them, at night!' }).ok, true);
  assert.equal(use('knit_motif', { fact: 'night', remark: 'Again.' }).ok, false);
  assert.equal(sweater.motifs.length, 1);
});

test('the model runs the loop through tools, sees refusals, and reads evidence', async () => {
  const asked = [];
  const answers = [
    () => turn(call('look_closer', { fact: 'night' }), call('knit_motif', { fact: 'nonsense', remark: 'x' })),
    () => turn(call('choose_yarn', { body: 'pink', bands: 'green', trim: 'orange' }), call('knit_motif', { fact: 'night', remark: 'An owl for you.' }), call('knit_motif', '{broken')),
    () => turn(call('knit_motif', { fact: 'fixes', remark: 'Bugs, dear.' }), call('knit_motif', { fact: 'lang-rust', remark: 'A crab.' }), call('knit_words', { words: 'go to bed' }), call('remember', { note: 'Never sleeps.' })),
    () => turn(call('finish', { greeting: 'Arms up!' })),
  ];
  const model = (path, { body }) => {
    if (path !== '/v1/chat/completions') return json({}, 404);
    asked.push(structuredClone(body));
    return answers[asked.length - 1]();
  };
  const gateway = inventedGateway({ model });
  const facts = findFacts(await read(), NOW);
  const steps = [];
  const sweater = await knitWithGrandma({ gateway, login: 'sam', year: 2026, facts, since: null, env: {}, onStep: (s) => steps.push(s.kind) });
  assert.equal(sweater.mind, 'model');
  assert.deepEqual(sweater.motifs.map((m) => m.motif), ['owl', 'bug', 'crab']);
  assert.equal(sweater.words, 'GO TO BED');
  assert.equal(sweater.note, 'Never sleeps.');
  assert.deepEqual(steps.slice(0, 3), ['look', 'yarn', 'motif']);
  const results = asked[1].messages.filter((m) => m.role === 'tool').map((m) => JSON.parse(m.content));
  assert.match(results[0].evidence[0], /sourdough-tracker/);
  assert.equal(results[1].ok, false);
});

test('when the model fails halfway, the fixed rules finish what it started', async () => {
  let n = 0;
  const model = () => (n++ ? json({ error: 'no credit' }, 402) : turn(call('knit_motif', { fact: 'stars', remark: 'Stars!' })));
  const sweater = await knitWithGrandma({ gateway: inventedGateway({ model }), login: 'sam', year: 2026, facts: findFacts(await read(), NOW), since: null, env: {} });
  assert.equal(sweater.mind, 'both');
  assert.equal(sweater.motifs[0].remark, 'Stars!');
  assert.equal(sweater.motifs.length, 6);
  assert.ok(sweater.greeting);
});

test('text can never break out of the picture', () => {
  const svg = drawSweater({ yarn: { body: 'P', bands: 'G', trim: 'O' }, motifs: [{ motif: 'owl' }], words: '"><script>' }, '<b>', 2026);
  assert.ok(!/<script|<b>/.test(svg));
});

test('a sweater is streamed, remembered on disk, and shown again', async () => {
  const app = await start();
  const { events, last } = await app.knit('sam');
  assert.equal(events[0].kind, 'read');
  assert.equal(last.type, 'sweater');
  assert.equal(last.sweater.note, undefined);
  const record = JSON.parse(await readFile(join(app.dataDir, 'sam.json'), 'utf8'));
  assert.deepEqual(record.unfinished.map((r) => r.name), ['blockchain-for-socks', 'my-own-email-client']);
  assert.equal((await (await fetch(`${app.base}/api/sweater?u=SAM`)).json()).login, 'sam');
  const again = await app.knit('sam');
  assert.equal(again.last.visits, 1, 'she rests between sweaters for one person');
  await app.close();
});

test('on the next visit she notices what changed', async () => {
  let when = NOW;
  let moved = false;
  const year = (login) => {
    const y = inventedYear(login);
    if (moved) y.repos.find((r) => r.name === 'my-own-email-client').pushed_at = '2026-12-27T00:00:00Z';
    return y;
  };
  const app = await start({ now: () => when, gateway: inventedGateway({ year }) });
  await app.knit('sam');
  moved = true;
  when = new Date('2026-12-28T00:00:00Z');
  const { last } = await app.knit('sam');
  assert.equal(last.visits, 2);
  assert.match(last.sweater.greeting, /picked up my-own-email-client at last/);
  assert.equal(sinceLastTime(null, {}), null);
  await app.close();
});

test('bad requests are refused politely', async () => {
  const app = await start();
  for (const login of ['../../etc/passwd', '', 'a--b', '-a', 'x'.repeat(40), 7, null]) assert.equal((await app.knit(login)).res.status, 400, String(login));
  assert.equal((await app.knit('sam', { 'content-type': 'text/plain' })).res.status, 415);
  assert.match((await app.knit('nobody')).last.text, /can't find anyone/);
  assert.equal((await fetch(`${app.base}/../app.mjs`)).status, 404);
  assert.equal((await fetch(`${app.base}/%2e%2e/app.mjs`)).status, 404);
  assert.equal((await fetch(`${app.base}/api/knit`)).status, 405);
  assert.equal((await fetch(`${app.base}/`)).status, 200);
  await app.close();
});

test('she takes five new people a minute, and says so', async () => {
  const app = await start();
  for (let i = 0; i < 5; i++) assert.equal((await app.knit(`kid${i}`)).last.type, 'sweater');
  assert.match((await app.knit('kid7')).last.text, /queue/);
  await app.close();
});

test('traces show each turn and tool, and never who the sweater was for', async () => {
  const { createServer } = await import('node:http');
  const { startTracing } = await import('../lib/trace.mjs');
  let sent = '';
  const inbox = createServer(async (req, res) => { for await (const c of req) sent += c; res.end('{}'); });
  await new Promise((resolve) => inbox.listen(0, '127.0.0.1', resolve));
  const tracer = await startTracing({ env: { SENTRY_DSN: `http://key@127.0.0.1:${inbox.address().port}/1` } });
  assert.ok(tracer.on);
  let n = 0;
  const model = async () => {
    if (n++) return turn(call('knit_motif', { fact: 'fixes', remark: 'B.' }), call('knit_motif', { fact: 'stars', remark: 'C.' }), call('finish', { greeting: 'Arms up, secretlogin!' }));
    return json({ model: 'anthropic/claude-haiku-5.5', usage: { prompt_tokens: 1234, completion_tokens: 56 }, choices: [{ finish_reason: 'tool_calls', message: { role: 'assistant', tool_calls: [call('look_closer', { fact: 'night' }), call('knit_motif', { fact: 'night', remark: 'A.' }), call('knit_motif', { fact: 'made-up', remark: 'x' })] } }] });
  };
  const gateway = inventedGateway({ model });
  const facts = findFacts(await readYear(gateway, 'secretlogin', NOW), NOW);
  await knitWithGrandma({ gateway, login: 'secretlogin', year: 2026, facts, since: null, env: {}, tracer });
  await tracer.flush();
  await new Promise((resolve) => inbox.close(resolve));
  for (const expected of ['gen_ai.invoke_agent', 'gen_ai.chat', 'execute_tool knit_motif', '"grandma.refused"', '1234']) assert.ok(sent.includes(expected), expected);
  assert.ok(!/secretlogin|sourdough|Arms up/.test(sent), 'private words left the building');
  if (process.env.SHOW_TRACE) console.log(sent);
});

test('when GitHub slows her down halfway, she knits from the newest hundred commits', async () => {
  const inner = inventedGateway();
  const hundred = Array.from({ length: 100 }, (_, i) => ({ ...inventedYear('sam').commits.items[i % 60], sha: `s${i}` }));
  const gateway = { ...inner, request: async (p, path, o) => {
    if (!path.startsWith('/search/commits')) return inner.request(p, path, o);
    return path.endsWith('page=1') ? json({ total_count: 900, items: hundred }) : json({ message: 'secondary rate limit' }, 403);
  } };
  const data = await readYear(gateway, 'sam', NOW, async () => {});
  assert.equal(data.commits.length, 100);
  assert.equal(data.readAll, false);
  assert.match(findFacts(data, NOW).year.text, /^at least 100/);
  assert.ok(Object.values(findFacts(data, NOW)).some((f) => /newest 100|latest 100|last 100/.test(f.text)), 'she says it is only part of the year');
});

test("copies of a commit in other people's forks are not counted", async () => {
  const gateway = inventedGateway({ year: (login) => {
    const y = inventedYear(login);
    const [one] = y.commits.items;
    y.commits.items.push({ ...one, repository: { full_name: 'x/copy', private: false } }, { ...one, sha: 'new', repository: { full_name: 'x/fork', private: false, fork: true } });
    y.commits.total_count = y.commits.items.length;
    return y;
  } });
  const data = await readYear(gateway, 'sam', NOW);
  assert.equal(data.commits.length, 69);
  assert.equal(data.readAll, true);
});
