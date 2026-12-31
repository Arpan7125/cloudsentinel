/**
 * Console output for development only. API payloads include session details,
 * two-factor setup keys and recovery codes, which must not be left in the
 * console of a deployed dashboard.
 */
export const devLog: Pick<Console, 'log' | 'debug' | 'error' | 'groupCollapsed' | 'groupEnd'> = import.meta.env.DEV
  ? console
  : { log() {}, debug() {}, error() {}, groupCollapsed() {}, groupEnd() {} };
