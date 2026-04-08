// ============================================================================
// AgentGuard — Graceful Shutdown (Enterprise)
// Ensures in-flight requests complete before process exit.
// ============================================================================

import { logger } from './logger';

let isShuttingDown = false;
const SHUTDOWN_TIMEOUT_MS = 10_000; // 10 seconds max

const shutdownHandlers: Array<() => Promise<void> | void> = [];

/**
 * Register a cleanup handler to run on shutdown.
 */
export function onShutdown(handler: () => Promise<void> | void): void {
  shutdownHandlers.push(handler);
}

/**
 * Check if the server is shutting down (for health checks).
 */
export function isGracefulShutdown(): boolean {
  return isShuttingDown;
}

async function shutdown(signal: string): Promise<void> {
  if (isShuttingDown) return;
  isShuttingDown = true;

  logger.info('Graceful shutdown initiated', { signal, handlers: shutdownHandlers.length });

  // Run all handlers with timeout
  const timeout = setTimeout(() => {
    logger.error('Shutdown timeout exceeded, forcing exit');
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS);

  try {
    for (const handler of shutdownHandlers) {
      try {
        await handler();
      } catch (error) {
        logger.error('Shutdown handler failed', {
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    logger.info('Graceful shutdown complete');
    clearTimeout(timeout);
    process.exit(0);
  } catch (error) {
    logger.error('Shutdown failed', {
      error: error instanceof Error ? error.message : String(error),
    });
    clearTimeout(timeout);
    process.exit(1);
  }
}

// Register signal handlers (only in server runtime, not during build)
if (typeof process !== 'undefined' && !process.env.NEXT_PHASE) {
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  process.on('uncaughtException', (error) => {
    logger.error('Uncaught exception', { error: error.message, stack: error.stack });
    shutdown('uncaughtException');
  });

  process.on('unhandledRejection', (reason) => {
    logger.error('Unhandled rejection', {
      reason: reason instanceof Error ? reason.message : String(reason),
    });
  });
}
