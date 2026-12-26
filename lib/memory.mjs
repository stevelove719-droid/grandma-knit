// Grandma's memory: one small file per person on the Sprite's own disk, which outlives sleep and restarts.
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export function createMemory(dir) {
  const file = (login) => join(dir, `${login.toLowerCase()}.json`);
  return {
    async recall(login) {
      try {
        return JSON.parse(await readFile(file(login), 'utf8'));
      } catch (error) {
        if (error.code === 'ENOENT' || error instanceof SyntaxError) return null;
        throw error;
      }
    },
    async keep(login, record) {
      await mkdir(dir, { recursive: true });
      const part = `${file(login)}.${process.pid}.part`;
      await writeFile(part, JSON.stringify(record));
      await rename(part, file(login));
    },
  };
}

/** What has changed since the last sweater, in words Grandma can use. */
export function sinceLastTime(before, data) {
  if (!before) return null;
  const touched = (before.unfinished ?? []).filter((old) => {
    const repo = data.repos.find((r) => r.name === old.name);
    return repo && repo.pushed > old.pushed;
  }).map((r) => r.name);
  const still = (before.unfinished ?? []).map((r) => r.name).filter((n) => !touched.includes(n) && data.repos.some((r) => r.name === n));
  return {
    visits: before.visits,
    lastVisit: before.lastVisit,
    newCommits: before.year === data.year && before.readAll && data.readAll ? Math.max(0, data.totalCommits - before.totalCommits) : null,
    pickedUpAgain: touched,
    stillUnfinished: still,
    note: before.note ?? null,
  };
}
