// ============================================================
// GET /api/health — Enterprise System Health Check
// Includes engine stats, alerter status, memory, and shutdown state.
// ============================================================

import { NextResponse } from 'next/server';
import { getStats } from '@/lib/engine';
import { isGracefulShutdown } from '@/lib/shutdown';
import { getAlertStats } from '@/lib/alerter';

export async function GET() {
  const stats = getStats();
  const alertStats = getAlertStats();
  const shutdownPending = isGracefulShutdown();
  const mem = process.memoryUsage();

  return NextResponse.json({
    status: shutdownPending ? 'draining' : 'healthy',
    service: 'agentguard',
    version: '1.0.0',
    uptime_seconds: Math.floor(process.uptime()),
    engine: {
      total_decisions: stats.total_decisions,
      active_agents: stats.active_agents,
      active_policies: stats.active_policies,
      pending_approvals: stats.pending_approvals,
      avg_latency_ms: stats.avg_latency_ms,
      deny_rate_pct: stats.deny_rate,
    },
    alerts: alertStats,
    memory: {
      heap_used_mb: Math.round(mem.heapUsed / 1024 / 1024),
      rss_mb: Math.round(mem.rss / 1024 / 1024),
    },
    timestamp: new Date().toISOString(),
  });
}
