// An invented GitHub year in the shape of GitHub's REST answers. Nobody real is in here.
export const DEMO_NOW = '2026-12-26T18:00:00Z';

const MESSAGES = ['fix the fix', 'oops', 'please work', 'add dark mode', 'fix typo in typo fix', 'wip', 'refactor everything', 'bug: turn it off and on', 'update readme', 'it works, do not touch'];
const pad = (n) => String(n).padStart(2, '0');

export function inventedYear(login = 'demo-grandchild') {
  const commits = [];
  const commit = (date, i, repo) => commits.push({
    sha: `sha${commits.length}`,
    commit: { message: `${MESSAGES[i % MESSAGES.length]}\n\nlonger text`, author: { date } },
    repository: { full_name: `${login}/${repo}`, private: false, fork: false },
  });
  for (let i = 0; i < 9; i++) commit(`2026-12-${pad(24 - i)}T03:${pad(10 + i)}:00.000-05:00`, i, 'sourdough-tracker');
  for (let i = 0; i < 60; i++) commit(`2026-${pad(11 - (i % 9))}-${pad(1 + (i % 27))}T${pad(9 + (i % 12))}:30:00.000-05:00`, i, i % 3 ? 'sourdough-tracker' : 'cat-door');
  const repo = (name, language, created, pushed, stars = 0, extra = {}) => ({ name, language, created_at: created, pushed_at: pushed, stargazers_count: stars, fork: false, archived: false, private: false, ...extra });
  return {
    user: { login },
    commits: { total_count: commits.length, items: commits },
    prs: { total_count: 14, items: [] },
    repos: [
      repo('sourdough-tracker', 'Rust', '2026-02-01T00:00:00Z', '2026-12-24T08:00:00Z', 31),
      repo('cat-door', 'Python', '2025-03-01T00:00:00Z', '2026-11-20T08:00:00Z', 4),
      repo('blockchain-for-socks', 'TypeScript', '2026-03-02T00:00:00Z', '2026-03-05T08:00:00Z'),
      repo('my-own-email-client', 'Go', '2026-05-02T00:00:00Z', '2026-05-09T08:00:00Z', 1),
      repo('secret-plans', 'C', '2026-01-02T00:00:00Z', '2026-01-09T08:00:00Z', 0, { private: true }),
      repo('somebody-elses', 'Java', '2026-01-02T00:00:00Z', '2026-01-09T08:00:00Z', 0, { fork: true }),
    ],
  };
}

export const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** Stands in for the connectors: GitHub always, and a model when `model` is given. */
export function inventedGateway({ year = inventedYear, model, requests = [] } = {}) {
  return {
    requests,
    connections: async () => ({ github: 'invented', ...(model ? { openrouter: 'invented' } : {}) }),
    async request(provider, path, options = {}) {
      requests.push({ provider, path, ...options });
      if (provider === 'openrouter') return model(path, options);
      const url = new URL(path, 'http://github');
      const login = /^\/users\/([^/]+)/.exec(url.pathname)?.[1];
      if (login === 'nobody') return json({ message: 'Not Found' }, 404);
      const y = year(login ?? /author:(\S+)/.exec(url.searchParams.get('q'))?.[1]);
      if (url.pathname === '/search/commits') return json(url.searchParams.get('page') === '1' ? y.commits : { ...y.commits, items: [] });
      if (url.pathname === '/search/issues') return json(y.prs);
      return json(url.pathname.endsWith('/repos') ? y.repos : y.user);
    },
  };
}
