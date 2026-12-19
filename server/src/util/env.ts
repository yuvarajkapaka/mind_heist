/** Set by the integration tests to shorten timers. Never set MH_TEST in production. */
export const IS_TEST = globalThis.process?.env?.MH_TEST === '1';
