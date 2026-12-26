// Finds the Sprites connectors and calls services through them.
// No key is ever read or stored here: the gateway adds it outside the Sprite.
// This address only exists inside a Sprite, and the platform knows which Sprite is asking.
const LIST_URL = 'http://sprite.internal/v1/gateway/list';

/** Every connected base URL in the gateway's answer, by provider name. */
export function readConnections(answer) {
  const found = {};
  const walk = (node) => {
    if (!node || typeof node !== 'object') return;
    if (typeof node.gateway_base_url === 'string') {
      const url = node.gateway_base_url.replace(/\/+$/, '');
      const provider = url.match(/\/gateway\/([^/]+)/)?.[1];
      if (provider) found[provider] ??= url;
    }
    Object.values(node).forEach(walk);
  };
  // `restricted` lists connectors this Sprite may not use, so only look at its own.
  walk(answer?.connections ?? answer);
  return found;
}

export function createGateway({ env = process.env, fetch = globalThis.fetch } = {}) {
  let cached;
  let cachedAt = 0;

  async function connections() {
    const fixed = {};
    if (env.GITHUB_GATEWAY_URL) fixed.github = env.GITHUB_GATEWAY_URL.replace(/\/+$/, '');
    if (env.OPENROUTER_GATEWAY_URL) fixed.openrouter = env.OPENROUTER_GATEWAY_URL.replace(/\/+$/, '');
    if (fixed.github && fixed.openrouter) return fixed;
    if (!cached || Date.now() - cachedAt > 60_000) {
      try {
        const res = await fetch(LIST_URL, { signal: AbortSignal.timeout(8000) });
        cached = res.ok ? readConnections(await res.json()) : {};
      } catch {
        cached = {};
      }
      cachedAt = Date.now();
    }
    return { ...cached, ...fixed };
  }

  return {
    connections,
    async request(provider, path, { method = 'GET', body, headers = {}, timeout = 20_000 } = {}) {
      const base = (await connections())[provider];
      if (!base) throw Object.assign(new Error(`The ${provider} connector is not connected.`), { code: 'NOT_CONNECTED' });
      return fetch(base + path, {
        method,
        headers: { ...headers, ...(body ? { 'content-type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(timeout),
      });
    },
  };
}
