// Reads one person's public GitHub year through the GitHub connector. GET requests only.
const PAGES = 3;

export class GitHubError extends Error {
  constructor(message, code) { super(message); this.code = code; }
}

/** The holiday year: in January Grandma is still knitting last year's sweater. */
export function sweaterYear(now) {
  return now.getUTCMonth() === 0 ? now.getUTCFullYear() - 1 : now.getUTCFullYear();
}

export async function readYear(gateway, login, now = new Date(), pause = () => new Promise((resolve) => setTimeout(resolve, 1200))) {
  const year = sweaterYear(now);
  const headers = { accept: 'application/vnd.github+json', 'user-agent': 'grandma-knit' };
  const get = async (path) => {
    let res;
    try {
      res = await gateway.request('github', path, { headers });
    } catch (error) {
      if (error.code === 'NOT_CONNECTED') throw new GitHubError('Grandma has no GitHub connector yet.', 'NOT_CONNECTED');
      throw new GitHubError('GitHub did not answer. Try again in a minute.', 'DOWN');
    }
    if (res.status === 404 || res.status === 422) throw new GitHubError(`Grandma can't find anyone called ${login} on GitHub.`, 'NOT_FOUND');
    if (res.status === 403 || res.status === 429) throw new GitHubError('GitHub asked Grandma to slow down. Try again in a minute.', 'BUSY');
    if (!res.ok) throw new GitHubError(`GitHub answered with an error (${res.status}).`, 'DOWN');
    return res.json();
  };

  const user = await get(`/users/${login}`);
  const name = user.login ?? login;
  const span = `${year}-01-01..${year}-12-31`;
  const find = (kind, q, more) => get(`/search/${kind}?q=${encodeURIComponent(q)}&${more}`);

  // GitHub slows down anyone who searches in a burst, so the searches take turns.
  const repos = await get(`/users/${name}/repos?type=owner&sort=pushed&per_page=100`);
  const prs = await find('issues', `author:${name} type:pr is:merged is:public merged:${span}`, 'per_page=1');
  const search = (page) => find('commits', `author:${name} author-date:${span} is:public`, `sort=author-date&order=desc&per_page=100&page=${page}`);
  const first = await search(1);
  const items = [...first.items];
  for (let page = 2; page <= PAGES && items.length < first.total_count && items.length === (page - 1) * 100; page++) {
    await pause();
    try {
      items.push(...(await search(page)).items);
    } catch (error) {
      // The newest hundred are enough for a sweater.
      if (!(error instanceof GitHubError)) throw error;
      break;
    }
  }

  // The search also finds every copy of a commit in other people's forks. Count each piece of work once.
  // It only asks for public work, and the check for `private` makes sure of it.
  const seen = new Set();
  const commits = items.filter((c) => {
    if (!c.repository || c.repository.private || c.repository.fork || seen.has(c.sha)) return false;
    return Boolean(seen.add(c.sha));
  });

  return {
    login: name,
    year,
    readAt: now.toISOString(),
    totalCommits: commits.length,
    readAll: items.length >= first.total_count && !first.incomplete_results,
    mergedPrs: prs.total_count,
    commits: commits.map((c) => ({
      repo: c.repository.full_name,
      date: c.commit.author.date,
      message: String(c.commit.message).split('\n')[0].slice(0, 120),
    })),
    repos: repos.filter((r) => !r.private).map((r) => ({
      name: r.name, language: r.language, stars: r.stargazers_count, fork: r.fork,
      archived: r.archived, created: r.created_at, pushed: r.pushed_at,
    })),
  };
}
