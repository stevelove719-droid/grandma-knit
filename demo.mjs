// Shows Grandma without any connector, on an invented person's year. For trying things out, not for the entry.
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from './app.mjs';
import { inventedGateway, DEMO_NOW } from './test/invented.mjs';

const port = Number(process.env.PORT || 3000);
const dataDir = process.env.GRANDMA_DATA_DIR || (await mkdtemp(join(tmpdir(), 'grandma-')));
createApp({ gateway: inventedGateway(), dataDir, demo: true, now: () => new Date(DEMO_NOW) })
  .listen(port, () => console.log(`Demo with invented data on http://localhost:${port}. Any username works.`));
