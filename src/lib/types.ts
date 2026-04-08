// ============================================================
// AgentGuard — Core Type Definitions
// ============================================================

/** All 15 capability types that agents can request */
export type Capability =
  | 'file_read'
  | 'file_write'
  | 'file_delete'
  | 'shell_exec'
  | 'network_egress'
  | 'network_listen'
  | 'db_read'
  | 'db_write'
  | 'db_admin'
  | 'secret_read'
  | 'env_read'
  | 'process_spawn'
  | 'cloud_api'
  | 'human_impersonate'
  | 'code_eval';

export const ALL_CAPABILITIES: Capability[] = [
  'file_read', 'file_write', 'file_delete',
  'shell_exec', 'network_egress', 'network_listen',
  'db_read', 'db_write', 'db_admin',
  'secret_read', 'env_read', 'process_spawn',
  'cloud_api', 'human_impersonate', 'code_eval',
];

export const CAPABILITY_LABELS: Record<Capability, string> = {
  file_read: 'File Read',
  file_write: 'File Write',
  file_delete: 'File Delete',
  shell_exec: 'Shell Execution',
  network_egress: 'Network Outbound',
  network_listen: 'Network Listen',
  db_read: 'Database Read',
  db_write: 'Database Write',
  db_admin: 'Database Admin',
  secret_read: 'Secret Access',
  env_read: 'Environment Variables',
  process_spawn: 'Process Spawn',
  cloud_api: 'Cloud API',
  human_impersonate: 'Human Impersonation',
  code_eval: 'Code Evaluation',
};

export const CAPABILITY_ICONS: Record<Capability, string> = {
  file_read: '📄', file_write: '✏️', file_delete: '🗑️',
  shell_exec: '💻', network_egress: '🌐', network_listen: '📡',
  db_read: '🔍', db_write: '💾', db_admin: '⚙️',
  secret_read: '🔑', env_read: '🔧', process_spawn: '🔄',
  cloud_api: '☁️', human_impersonate: '🎭', code_eval: '⚡',
};

/** Severity levels for policy rules */
export type Severity = 'low' | 'medium' | 'high' | 'critical';

/** Policy decision types */
export type Decision = 'allow' | 'deny' | 'escalate';

/** A single policy rule */
export interface PolicyRule {
  name: string;
  capabilities: Capability[];
  paths?: string[];
  patterns?: string[];
  decision: Decision;
  severity?: Severity;
  reason?: string;
}

/** A complete policy document */
export interface Policy {
  id: string;
  name: string;
  version: string;
  description: string;
  enabled: boolean;
  rules: PolicyRule[];
  created_at: string;
  updated_at: string;
}

/** A registered agent */
export interface Agent {
  id: string;
  name: string;
  description: string;
  capabilities: Capability[];
  policy_ids: string[];
  status: 'active' | 'suspended' | 'pending';
  created_at: string;
  last_seen: string;
  stats: {
    total_decisions: number;
    allowed: number;
    denied: number;
    escalated: number;
  };
}

/** Request to check a capability */
export interface DecideRequest {
  agent_id: string;
  action: string;
  capability: Capability;
  target?: string;
  context?: Record<string, unknown>;
}

/** Response from the policy engine */
export interface DecisionResult {
  id: string;
  agent_id: string;
  agent_name: string;
  action: string;
  capability: Capability;
  target?: string;
  decision: Decision;
  rule_matched?: string;
  policy_matched?: string;
  reason: string;
  severity?: Severity;
  latency_ns: number;
  timestamp: string;
  context?: Record<string, unknown>;
  /** For escalated decisions — whether human has responded */
  approval_status?: 'pending' | 'approved' | 'denied' | 'timeout';
  approved_by?: string;
  approved_at?: string;
}

/** Audit log entry */
export interface AuditEntry extends DecisionResult {
  ip?: string;
  user_agent?: string;
}

/** Dashboard stats */
export interface DashboardStats {
  total_decisions: number;
  decisions_per_minute: number;
  allow_count: number;
  deny_count: number;
  escalate_count: number;
  pending_approvals: number;
  active_agents: number;
  active_policies: number;
  avg_latency_ms: number;
  deny_rate: number;
}

/** SSE event types */
export type SSEEventType = 'decision' | 'stats' | 'approval_update';

export interface SSEEvent {
  type: SSEEventType;
  data: DecisionResult | DashboardStats;
}
