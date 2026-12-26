import { join } from 'node:path';
import { homedir } from 'node:os';
import { createApp } from './app.mjs';
import { createGateway } from './lib/gateway.mjs';
import { startTracing } from './lib/trace.mjs';

const port = Number(process.env.PORT || 3000);
const dataDir = process.env.GRANDMA_DATA_DIR || join(homedir(), '.grandma-knit');
const tracer = await startTracing();
createApp({ gateway: createGateway(), dataDir, tracer }).listen(port, () => console.log(`Grandma is in. Port ${port}, memory in ${dataDir}, tracing ${tracer.on ? 'on' : 'off'}`));
