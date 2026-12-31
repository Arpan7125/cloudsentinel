/**
 * Graceful shutdown on SIGINT (Ctrl+C) and SIGTERM (`docker stop`, systemd).
 *
 * Steps run in order; each is given the chance to finish but none can hold the
 * process open past `timeoutMs`. The database flush is the step that matters:
 * it writes any changes still waiting in the save window, so a clean stop
 * never loses the last second of writes.
 *
 * Returns the shutdown function, so tests can call it without a real signal.
 */
export function installShutdownHandlers({
  steps,
  log = console,
  exit = (code) => process.exit(code),
  timeoutMs = 10_000,
  signals = ['SIGINT', 'SIGTERM'],
  proc = process,
}) {
  let shuttingDown = false;

  async function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    log.info?.(`[Server] ${signal} received, shutting down...`);

    const deadline = setTimeout(() => {
      log.error?.('[Server] Shutdown timed out; exiting anyway.');
      exit(1);
    }, timeoutMs);
    deadline.unref?.();

    let code = 0;
    for (const [name, step] of steps) {
      try {
        await step();
      } catch (err) {
        code = 1;
        log.error?.(`[Server] Shutdown step "${name}" failed:`, err);
      }
    }
    clearTimeout(deadline);
    log.info?.('[Server] Shutdown complete.');
    exit(code);
  }

  for (const signal of signals) proc.on(signal, () => shutdown(signal));
  return shutdown;
}
