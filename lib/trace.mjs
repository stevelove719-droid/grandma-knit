// Optional agent tracing with Sentry. Without a SENTRY_DSN nothing is loaded and nothing is sent.
// Traces say how the work went (time, tokens, refusals). They leave out who the sweater was for:
// no usernames, no prompts, no answers, no web addresses, no visitors' IP addresses.
const AGENT = 'Grandma';
const silent = { setAttributes() {}, setStatus() {} };

export function createTracer(sentry) {
  const span = (operation, name, attributes, work) => {
    if (!sentry) return work(silent);
    return sentry.startSpan({
      op: `gen_ai.${operation}`,
      name: `${operation} ${name}`,
      attributes: { 'gen_ai.operation.name': operation, 'gen_ai.agent.name': AGENT, ...attributes },
    }, work);
  };
  return {
    on: Boolean(sentry),
    agent: (attributes, work) => span('invoke_agent', AGENT, attributes, work),
    chat: (model, work) => span('chat', model, { 'gen_ai.request.model': model, 'gen_ai.provider.name': 'openrouter' }, work),
    tool: (name, work) => span('execute_tool', name, { 'gen_ai.tool.name': name, 'gen_ai.tool.type': 'function' }, work),
    flush: async () => { await sentry?.flush(2000); },
  };
}

export async function startTracing({ env = process.env, log = console.error } = {}) {
  if (!env.SENTRY_DSN) return createTracer();
  try {
    const Sentry = await import('@sentry/node');
    Sentry.init({
      dsn: env.SENTRY_DSN,
      tracesSampleRate: 1,
      environment: env.SENTRY_ENVIRONMENT || 'production',
      // The default integrations record web requests, and GitHub's addresses hold usernames.
      defaultIntegrations: false,
      dataCollection: { userInfo: false, httpBodies: [], urlQueryParams: false, cookies: false, httpHeaders: { request: false, response: false }, genAI: { inputs: false, outputs: false } },
      serverName: 'grandma',
    });
    return createTracer(Sentry);
  } catch (error) {
    log(`Tracing is off: ${error.message}`);
    return createTracer();
  }
}
