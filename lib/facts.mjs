// Boils a GitHub year down to facts. A motif can be knitted only when a fact backs it.
const DAY = 86_400_000;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Local wall-clock parts, from the time zone that git wrote into the commit. */
export function localTime(iso) {
  const m = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)/.exec(iso);
  if (!m) return null;
  const [, y, mo, d, h, min] = m.map(Number);
  const midnight = Date.UTC(y, mo - 1, d);
  return { day: midnight / DAY, weekday: new Date(midnight).getUTCDay(), month: mo, date: d, hour: h, minute: min, key: `${m[1]}-${m[2]}-${m[3]}` };
}

export function longestStreak(days) {
  const sorted = [...new Set(days)].sort((a, b) => a - b);
  let best = 0;
  let run = 0;
  sorted.forEach((day, i) => {
    run = i && day === sorted[i - 1] + 1 ? run + 1 : 1;
    best = Math.max(best, run);
  });
  return best;
}

const mostCommon = (list) => {
  const counts = new Map();
  for (const x of list) counts.set(x, (counts.get(x) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]);
};

export function findFacts(data, now = new Date()) {
  const { commits, repos, year } = data;
  const timed = commits.map((c) => ({ ...c, at: localTime(c.date) })).filter((c) => c.at);
  const read = data.readAll ? '' : ` of the latest ${timed.length} I read`;
  const facts = {};
  const add = (id, motif, text, evidence = []) => { facts[id] = { id, motif, text, evidence: evidence.slice(0, 5) }; };
  const show = (c) => `${c.at.key} ${String(c.at.hour).padStart(2, '0')}:${String(c.at.minute).padStart(2, '0')} "${c.message}" in ${c.repo}`;

  const night = timed.filter((c) => c.at.hour < 5);
  if (night.length) add('night', 'owl', `${plural(night.length, 'commit')}${read} made between midnight and 5 AM`, night.sort((a, b) => (Math.abs(a.at.hour - 3) - Math.abs(b.at.hour - 3))).map(show));

  const early = timed.filter((c) => c.at.hour >= 5 && c.at.hour < 8);
  if (early.length >= 3) add('early', 'mug', `${plural(early.length, 'commit')}${read} made between 5 and 8 AM`, early.map(show));

  const fixes = timed.filter((c) => /\b(fix(e[sd])?|bug|oops|hotfix|typo)\b/i.test(c.message));
  if (fixes.length >= 3) add('fixes', 'bug', `${plural(fixes.length, 'commit')}${read} that fixed something`, fixes.map(show));

  const weekend = timed.filter((c) => c.at.weekday === 0 || c.at.weekday === 6);
  if (weekend.length >= 5) add('weekend', 'candycane', `${plural(weekend.length, 'commit')}${read} made on a weekend`, weekend.map(show));

  const holiday = timed.filter((c) => c.at.month === 12 && (c.at.date === 24 || c.at.date === 25));
  if (holiday.length) add('holiday', 'tree', `${plural(holiday.length, 'commit')} made on Christmas Eve or Christmas Day`, holiday.map(show));

  const streak = longestStreak(timed.map((c) => c.at.day));
  if (streak >= 4) add('streak', 'reindeer', `a run of ${streak} days in a row with a commit`);

  // Left alone: started this year, never a fork, and quiet for 60 days.
  const left = repos.filter((r) => !r.fork && !r.archived && new Date(r.created).getUTCFullYear() === year && now - new Date(r.pushed) > 60 * DAY);
  if (left.length) add('unfinished', 'tombstone', `${plural(left.length, 'project')} started in ${year} and not touched for 60 days or more`, left.map((r) => `${r.name}, last touched ${r.pushed.slice(0, 10)}`));

  if (data.mergedPrs > 0) add('merged', 'gift', `${plural(data.mergedPrs, 'pull request')} merged in ${year}`);

  const stars = repos.filter((r) => !r.fork).reduce((sum, r) => sum + r.stars, 0);
  if (stars >= 5) add('stars', 'star', `${stars} stars across your own projects`, repos.filter((r) => r.stars && !r.fork).sort((a, b) => b.stars - a.stars).map((r) => `${r.name}: ${r.stars}`));

  const favourite = mostCommon(timed.map((c) => c.repo))[0];
  if (favourite?.[1] >= 10) add('favourite', 'fruitcake', `${plural(favourite[1], 'commit')}${read} went into ${favourite[0]}`);

  const languages = mostCommon(repos.filter((r) => !r.fork && r.language && new Date(r.pushed).getUTCFullYear() >= year).map((r) => r.language));
  const animals = { Python: 'snake', Rust: 'crab', Go: 'gopher' };
  for (const [language, count] of languages) {
    if (animals[language]) add(`lang-${language.toLowerCase()}`, animals[language], `${plural(count, 'project')} in ${language} this year`);
  }
  if (languages.length >= 4) add('languages', 'sock', `${languages.length} different languages, like odd socks`, languages.map(([l, n]) => `${l}: ${n}`));

  const months = new Set(timed.map((c) => c.at.month));
  if (read === '' && timed.length >= 10 && months.size <= 6) add('hibernation', 'snowman', `${12 - months.size} months with no public commits at all`);

  // Always true, so every sweater can be finished.
  add('year', 'snowflake', data.totalCommits ? `${data.readAll ? '' : 'at least '}${plural(data.totalCommits, 'public commit')} in ${year}` : `no public commits that I could find in ${year}`);
  return facts;
}
