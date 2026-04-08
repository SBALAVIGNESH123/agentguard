// ============================================================================
// AgentGuard — Audit Trail (Enterprise)
// Records who did what, when, for compliance and forensics.
// Every admin action (login, policy change, approval) is logged.
// ============================================================================

import { logger } from './logger';

export interface AuditRecord {
  id: string;
  timestamp: string;
  user_id: string;
  user_email: string;
  user_role: string;
  action: string;        // e.g. 'auth.login_success', 'policy.toggle', 'approval.approve'
  resource: string;       // e.g. 'session', 'policy:default', 'decision:dec_xxx'
  details: string;
  ip_address: string;
  user_agent: string;
}

const AUDIT_MAX = 5000;

// Singleton audit log
const globalAudit = globalThis as unknown as { __agAuditLog?: AuditRecord[] };
if (!globalAudit.__agAuditLog) {
  globalAudit.__agAuditLog = [];
}
const auditLog: AuditRecord[] = globalAudit.__agAuditLog;

/**
 * Record an audit event.
 */
export function recordAudit(entry: Omit<AuditRecord, 'id' | 'timestamp'>): void {
  const record: AuditRecord = {
    id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: new Date().toISOString(),
    ...entry,
  };

  auditLog.unshift(record);
  if (auditLog.length > AUDIT_MAX) {
    auditLog.length = AUDIT_MAX;
  }

  logger.info('Audit event', {
    action: record.action,
    user: record.user_email,
    resource: record.resource,
  });
}

/**
 * Get audit trail with optional filters.
 */
export function getAuditTrail(filters?: {
  user_id?: string;
  action?: string;
  resource?: string;
  limit?: number;
}): AuditRecord[] {
  let results = [...auditLog];
  if (filters?.user_id) results = results.filter(r => r.user_id === filters.user_id);
  if (filters?.action) results = results.filter(r => r.action.startsWith(filters.action!));
  if (filters?.resource) results = results.filter(r => r.resource === filters.resource);
  return results.slice(0, filters?.limit || 100);
}

/**
 * Get audit statistics.
 */
export function getAuditStats() {
  const now = Date.now();
  const last24h = auditLog.filter(r => now - new Date(r.timestamp).getTime() < 86_400_000);
  return {
    total: auditLog.length,
    last_24h: last24h.length,
    login_attempts: last24h.filter(r => r.action.startsWith('auth.')).length,
    policy_changes: last24h.filter(r => r.action.startsWith('policy.')).length,
    approvals: last24h.filter(r => r.action.startsWith('approval.')).length,
  };
}
