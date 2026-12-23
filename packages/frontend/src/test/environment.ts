/**
 * jsdom, but with Node's own way to cancel a request: jsdom brings another, and
 * since Node 24 its fetch refuses to be handed it.
 */
import { builtinEnvironments, type Environment } from 'vitest/environments';

const { jsdom } = builtinEnvironments;

export default {
  ...jsdom,
  async setup(global, options) {
    const { AbortController, AbortSignal } = globalThis;
    const environment = await jsdom.setup(global, options);
    Object.assign(global, { AbortController, AbortSignal });
    return environment;
  },
} satisfies Environment;
