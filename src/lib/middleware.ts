// ============================================================
// AgentGuard — Production Middleware
// Rate Limiter, API Key Auth, Idempotency, Request Logging
// ============================================================

// ── Rate Limiter ────────────────────────────────────────────
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();

const RATE_LIMIT_WINDOW_MS = 60_000; // 1 minute
const RATE_LIMIT_MAX = 300; // 300 requests per minute per agent

export function checkRateLimit(agentId: string): { allowed: boolean; remaining: number; resetIn: number } {
  const now = Date.now();
  const key = `rl:${agentId}`;
  const entry = rateLimitMap.get(key);

  if (!entry || now > entry.resetAt) {
    rateLimitMap.set(key, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return { allowed: true, remaining: RATE_LIMIT_MAX - 1, resetIn: RATE_LIMIT_WINDOW_MS };
  }

  entry.count++;
  if (entry.count > RATE_LIMIT_MAX) {
    return { allowed: false, remaining: 0, resetIn: entry.resetAt - now };
  }

  return { allowed: true, remaining: RATE_LIMIT_MAX - entry.count, resetIn: entry.resetAt - now };
}

// Periodic cleanup of expired rate limit entries (runs every 2 min)
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of rateLimitMap) {
    if (now > entry.resetAt) {
      rateLimitMap.delete(key);
    }
  }
}, 120_000);

// ── API Key Authentication ──────────────────────────────────
export function validateApiKey(request: Request): boolean {
  const configuredKey = process.env.API_KEY;
  if (!configuredKey) return true; // No key configured = open access

  const headerKey = request.headers.get('x-api-key') || request.headers.get('authorization')?.replace('Bearer ', '');
  return headerKey === configuredKey;
}

/**
 * Validate dashboard/admin access.
 * Uses DASHBOARD_KEY env var if set, otherwise open access.
 * For browser requests, checks cookie; for API requests, checks header.
 */
export function validateDashboardAccess(request: Request): boolean {
  const dashboardKey = process.env.DASHBOARD_KEY;
  if (!dashboardKey) return true; // No key configured = open access

  // Check header (for API calls from dashboard)
  const headerKey = request.headers.get('x-dashboard-key');
  if (headerKey === dashboardKey) return true;

  // Check cookie (for browser sessions)
  const cookies = request.headers.get('cookie') || '';
  const match = cookies.match(/agentguard_session=([^;]+)/);
  if (match && match[1] === dashboardKey) return true;

  return false;
}

// ── Idempotency Cache ───────────────────────────────────────
const IDEMPOTENCY_MAX_SIZE = 10_000;
const IDEMPOTENCY_TTL_MS = 300_000; // 5 minutes
const idempotencyCache = new Map<string, { response: unknown; expiresAt: number }>();

export function checkIdempotency(key: string | null): unknown | null {
  if (!key) return null;
  const cached = idempotencyCache.get(key);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.response;
  }
  if (cached) idempotencyCache.delete(key);
  return null;
}

export function storeIdempotency(key: string | null, response: unknown): void {
  if (!key) return;

  // Enforce hard cap — evict oldest entries before adding
  if (idempotencyCache.size >= IDEMPOTENCY_MAX_SIZE) {
    const now = Date.now();
    let evicted = 0;
    for (const [k, v] of idempotencyCache) {
      if (now > v.expiresAt || evicted < 100) {
        idempotencyCache.delete(k);
        evicted++;
      }
      if (idempotencyCache.size < IDEMPOTENCY_MAX_SIZE * 0.9) break;
    }
  }

  idempotencyCache.set(key, { response, expiresAt: Date.now() + IDEMPOTENCY_TTL_MS });
}

// Periodic cleanup of expired idempotency entries (runs every 1 min)
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of idempotencyCache) {
    if (now > v.expiresAt) idempotencyCache.delete(k);
  }
}, 60_000);

// ── Request Logging ─────────────────────────────────────────
export interface RequestLog {
  timestamp: string;
  method: string;
  path: string;
  agent_id?: string;
  status: number;
  latency_ms: number;
  ip?: string;
}

const requestLogs: RequestLog[] = [];

export function logRequest(log: RequestLog): void {
  requestLogs.unshift(log);
  if (requestLogs.length > 5000) requestLogs.length = 5000;
}

export function getRequestLogs(limit = 100): RequestLog[] {
  return requestLogs.slice(0, limit);
}
