// ============================================================
// GET /api/metrics — Enterprise Prometheus exposition format
// Includes engine metrics, process metrics, and alerter stats.
// ============================================================

import { getStats } from '@/lib/engine';
import { getAlertStats } from '@/lib/alerter';

export async function GET() {
  const stats = getStats();
  const alertStats = getAlertStats();
  const mem = process.memoryUsage();

  const lines = [
    // ── Process metrics ───────────────────────────────────────
    '# HELP process_uptime_seconds Process uptime in seconds',
    '# TYPE process_uptime_seconds gauge',
    `process_uptime_seconds ${Math.round(process.uptime())}`,
    '',
    '# HELP process_heap_bytes Process heap memory usage in bytes',
    '# TYPE process_heap_bytes gauge',
    `process_heap_bytes ${mem.heapUsed}`,
    '',
    '# HELP process_rss_bytes Process RSS memory in bytes',
    '# TYPE process_rss_bytes gauge',
    `process_rss_bytes ${mem.rss}`,
    '',

    // ── Decision metrics ──────────────────────────────────────
    '# HELP agentguard_decisions_total Total number of policy decisions',
    '# TYPE agentguard_decisions_total counter',
    `agentguard_decisions_total ${stats.total_decisions}`,
    '',
    '# HELP agentguard_decisions_allowed_total Total allowed decisions',
    '# TYPE agentguard_decisions_allowed_total counter',
    `agentguard_decisions_allowed_total ${stats.allow_count}`,
    '',
    '# HELP agentguard_decisions_denied_total Total denied decisions',
    '# TYPE agentguard_decisions_denied_total counter',
    `agentguard_decisions_denied_total ${stats.deny_count}`,
    '',
    '# HELP agentguard_decisions_escalated_total Total escalated decisions',
    '# TYPE agentguard_decisions_escalated_total counter',
    `agentguard_decisions_escalated_total ${stats.escalate_count}`,
    '',
    '# HELP agentguard_decisions_per_minute Current decisions per minute',
    '# TYPE agentguard_decisions_per_minute gauge',
    `agentguard_decisions_per_minute ${stats.decisions_per_minute}`,
    '',
    '# HELP agentguard_deny_rate_percent Percentage of denied decisions',
    '# TYPE agentguard_deny_rate_percent gauge',
    `agentguard_deny_rate_percent ${stats.deny_rate}`,
    '',
    '# HELP agentguard_pending_approvals Number of pending human approvals',
    '# TYPE agentguard_pending_approvals gauge',
    `agentguard_pending_approvals ${stats.pending_approvals}`,
    '',
    '# HELP agentguard_active_agents Number of active agents',
    '# TYPE agentguard_active_agents gauge',
    `agentguard_active_agents ${stats.active_agents}`,
    '',
    '# HELP agentguard_active_policies Number of active policies',
    '# TYPE agentguard_active_policies gauge',
    `agentguard_active_policies ${stats.active_policies}`,
    '',
    '# HELP agentguard_decision_latency_ms Average decision latency in milliseconds',
    '# TYPE agentguard_decision_latency_ms gauge',
    `agentguard_decision_latency_ms ${stats.avg_latency_ms}`,
    '',

    // ── Alerter metrics ───────────────────────────────────────
    '# HELP agentguard_alerts_dispatched_total Total webhook alerts dispatched',
    '# TYPE agentguard_alerts_dispatched_total counter',
    `agentguard_alerts_dispatched_total ${alertStats.dispatched_total}`,
    '',
    '# HELP agentguard_alerts_suppressed_total Total alerts suppressed by cooldown',
    '# TYPE agentguard_alerts_suppressed_total counter',
    `agentguard_alerts_suppressed_total ${alertStats.suppressed_total}`,
    '',
    '# HELP agentguard_webhooks_configured Number of configured webhook endpoints',
    '# TYPE agentguard_webhooks_configured gauge',
    `agentguard_webhooks_configured ${alertStats.webhooks_configured}`,
    '',
  ];

  return new Response(lines.join('\n'), {
    headers: { 'Content-Type': 'text/plain; version=0.0.4; charset=utf-8' },
  });
}
