// ============================================================================
// AgentGuard — Structured Logger (Production)
// JSON-formatted logs with configurable levels and contextual metadata.
// ============================================================================

type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LEVEL_ORDER: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
};

const configuredLevel: LogLevel = (process.env.LOG_LEVEL as LogLevel) || 'info';

function shouldLog(level: LogLevel): boolean {
  return LEVEL_ORDER[level] >= LEVEL_ORDER[configuredLevel];
}

function formatEntry(level: LogLevel, message: string, context?: Record<string, unknown>): string {
  return JSON.stringify({
    timestamp: new Date().toISOString(),
    level,
    service: 'agentguard',
    message,
    ...context,
  });
}

export const logger = {
  debug(message: string, context?: Record<string, unknown>): void {
    if (shouldLog('debug')) console.debug(formatEntry('debug', message, context));
  },

  info(message: string, context?: Record<string, unknown>): void {
    if (shouldLog('info')) console.info(formatEntry('info', message, context));
  },

  warn(message: string, context?: Record<string, unknown>): void {
    if (shouldLog('warn')) console.warn(formatEntry('warn', message, context));
  },

  error(message: string, context?: Record<string, unknown>): void {
    if (shouldLog('error')) console.error(formatEntry('error', message, context));
  },
};
