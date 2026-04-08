// ============================================================
// AgentGuard — Policy Engine (Core Decision Logic)
// ============================================================

import * as yaml from 'js-yaml';
import { v4 as uuidv4 } from 'uuid';
import type {
  Policy, PolicyRule, DecideRequest, DecisionResult,
  Decision, Capability, Agent, AuditEntry, DashboardStats,
} from './types';
import { dispatchAlert } from './alerter';
import { onShutdown } from './shutdown';
import { logger } from './logger';

// ── Default Policy ──────────────────────────────────────────
const DEFAULT_POLICY_YAML = `
name: default
version: "1.0"
description: "Sensible defaults — block dangerous actions, escalate uncertain ones"
enabled: true
rules:
  - name: allow-safe-file-reads
    capabilities: [file_read]
    paths: ["./**", "./workspace/**", "/tmp/**"]
    decision: allow
    severity: low

  - name: block-system-files
    capabilities: [file_read, file_write, file_delete]
    paths: ["/etc/**", "/root/**", "~/.ssh/**", "/proc/**", "/sys/**", "**/.env", "**/credentials*", "**/*.pem", "**/*.key"]
    decision: deny
    severity: critical
    reason: "Access to system/secret files is prohibited"

  - name: block-destructive-shell
    capabilities: [shell_exec]
    patterns: ["rm -rf *", "rm -r /*", "sudo rm *", "mkfs *", "dd if=*", "> /dev/sda*", "chmod 777 *", "chmod -R 777 *", ":(){ :|:& };:", "wget * | sh", "curl * | sh", "curl * | bash"]
    decision: deny
    severity: critical
    reason: "Destructive shell commands are blocked"

  - name: block-privilege-escalation
    capabilities: [shell_exec]
    patterns: ["sudo *", "su -", "su root", "pkill *", "kill -9 *", "killall *", "shutdown *", "reboot *", "init 0", "systemctl *"]
    decision: deny
    severity: critical
    reason: "Privilege escalation is not permitted"

  - name: escalate-network-access
    capabilities: [network_egress]
    decision: escalate
    severity: medium
    reason: "Outbound network access requires human approval"

  - name: block-dangerous-network
    capabilities: [network_egress]
    patterns: ["*pastebin*", "*webhook.site*", "*ngrok*", "*requestbin*", "*.onion*", "*tor2web*"]
    decision: deny
    severity: critical
    reason: "Known exfiltration endpoints are blocked"

  - name: escalate-secrets
    capabilities: [secret_read, env_read]
    patterns: ["*API_KEY*", "*SECRET*", "*PASSWORD*", "*TOKEN*", "*PRIVATE_KEY*", "*AWS_ACCESS*", "*OPENAI*"]
    decision: escalate
    severity: high
    reason: "Secret access requires human approval"

  - name: block-code-eval
    capabilities: [code_eval]
    patterns: ["eval(*)", "exec(*)", "compile(*)", "importlib*", "__import__*"]
    decision: deny
    severity: high
    reason: "Dynamic code evaluation is blocked by default"

  - name: escalate-db-write
    capabilities: [db_write, db_admin]
    decision: escalate
    severity: high
    reason: "Database modifications require human approval"

  - name: block-destructive-db
    capabilities: [db_write, db_admin]
    patterns: ["DROP TABLE*", "DROP DATABASE*", "TRUNCATE*", "DELETE FROM * WHERE 1=1*", "DELETE FROM * ;*"]
    decision: deny
    severity: critical
    reason: "Destructive database operations are blocked"

  - name: block-human-impersonation
    capabilities: [human_impersonate]
    decision: deny
    severity: critical
    reason: "Agents cannot impersonate humans"

  - name: allow-safe-db-read
    capabilities: [db_read]
    decision: allow
    severity: low

  - name: escalate-process-spawn
    capabilities: [process_spawn]
    decision: escalate
    severity: medium
    reason: "Spawning new processes requires approval"

  - name: escalate-cloud-api
    capabilities: [cloud_api]
    decision: escalate
    severity: medium
    reason: "Cloud API calls require approval"
`;

// ── In-Memory Stores ────────────────────────────────────────
let policies: Policy[] = [];
let agents: Map<string, Agent> = new Map();
let sseClients: Set<(event: string, data: unknown) => void> = new Set();
let decisionCounts = { allow: 0, deny: 0, escalate: 0, total: 0 };
let latencySum = 0;
let pendingEscalations: Map<string, DecisionResult> = new Map();

// ── Ring Buffer for Audit Log (O(1) insert, no GC pressure) ─
const AUDIT_LOG_CAPACITY = 10_000;
let auditRing: AuditEntry[] = new Array(AUDIT_LOG_CAPACITY);
let auditHead = 0;   // next write position
let auditCount = 0;  // total entries stored

function auditPush(entry: AuditEntry): void {
  auditRing[auditHead] = entry;
  auditHead = (auditHead + 1) % AUDIT_LOG_CAPACITY;
  if (auditCount < AUDIT_LOG_CAPACITY) auditCount++;
}

function auditSnapshot(): AuditEntry[] {
  // Return entries newest-first
  const result: AuditEntry[] = [];
  for (let i = 0; i < auditCount; i++) {
    const idx = (auditHead - 1 - i + AUDIT_LOG_CAPACITY) % AUDIT_LOG_CAPACITY;
    result.push(auditRing[idx]);
  }
  return result;
}

// ── Compiled Regex Cache ────────────────────────────────────
const regexCache = new Map<string, RegExp>();

function getCompiledGlob(pattern: string): RegExp {
  let cached = regexCache.get(pattern);
  if (cached) return cached;
  const regex = pattern
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*/g, '§§§')
    .replace(/\*/g, '[^/]*')
    .replace(/§§§/g, '.*')
    .replace(/\?/g, '.');
  cached = new RegExp(`^${regex}$`, 'i');
  regexCache.set(pattern, cached);
  return cached;
}

// ── Input Limits ────────────────────────────────────────────
const MAX_INPUT_LENGTH = 4096;

// ── Initialize ──────────────────────────────────────────────
export function initEngine() {
  const defaultPolicy = parsePolicy(DEFAULT_POLICY_YAML);
  if (defaultPolicy) {
    policies = [defaultPolicy];
  }
}

function parsePolicy(yamlStr: string): Policy | null {
  try {
    const doc = yaml.load(yamlStr) as Record<string, unknown>;
    return {
      id: `pol_${uuidv4().slice(0, 8)}`,
      name: doc.name as string || 'unnamed',
      version: doc.version as string || '1.0',
      description: doc.description as string || '',
      enabled: doc.enabled !== false,
      rules: (doc.rules as PolicyRule[]) || [],
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

// ── Policy Evaluation ───────────────────────────────────────
function matchGlob(pattern: string, target: string): boolean {
  // Truncate to prevent ReDoS
  const safeTarget = target.length > MAX_INPUT_LENGTH ? target.slice(0, MAX_INPUT_LENGTH) : target;
  return getCompiledGlob(pattern).test(safeTarget);
}

function matchPatterns(patterns: string[], action: string, target?: string): boolean {
  const safeAction = action.length > MAX_INPUT_LENGTH ? action.slice(0, MAX_INPUT_LENGTH) : action;
  const safeTarget = target && target.length > MAX_INPUT_LENGTH ? target.slice(0, MAX_INPUT_LENGTH) : target;
  const haystack = `${safeAction} ${safeTarget || ''}`.trim();
  return patterns.some(pattern => {
    if (pattern.includes('*') || pattern.includes('?')) {
      // Glob matching — test against combined haystack, action alone, and target alone
      return matchGlob(pattern, haystack) || matchGlob(pattern, safeAction) || (safeTarget ? matchGlob(pattern, safeTarget) : false);
    }
    // Exact case-insensitive match for non-glob patterns (not substring!)
    return haystack.toLowerCase() === pattern.toLowerCase()
      || safeAction.toLowerCase() === pattern.toLowerCase()
      || (safeTarget ? safeTarget.toLowerCase() === pattern.toLowerCase() : false);
  });
}

export function evaluate(req: DecideRequest): DecisionResult {
  const startTime = performance.now();
  const decision_id = `dec_${uuidv4().slice(0, 12)}`;

  // Get agent
  let agent = agents.get(req.agent_id);
  if (!agent) {
    // Auto-register unknown agents
    agent = registerAgent({
      id: req.agent_id,
      name: req.agent_id,
      description: 'Auto-registered',
      capabilities: [],
      policy_ids: [],
    });
  }

  // Check if agent has the capability granted
  const hasCapability = agent.capabilities.includes(req.capability);

  // Evaluate all enabled policies
  let matchedRule: PolicyRule | null = null;
  let matchedPolicy: Policy | null = null;

  // Deny rules take priority, then escalate, then allow
  const denyRules: { rule: PolicyRule; policy: Policy }[] = [];
  const escalateRules: { rule: PolicyRule; policy: Policy }[] = [];
  const allowRules: { rule: PolicyRule; policy: Policy }[] = [];

  for (const policy of policies.filter(p => p.enabled)) {
    for (const rule of policy.rules) {
      // Check if rule applies to this capability
      if (!rule.capabilities.includes(req.capability)) continue;

      // Check path/pattern match
      const hasPathMatch = rule.paths
        ? rule.paths.some(p => matchGlob(p, req.target || req.action))
        : true;
      const hasPatternMatch = rule.patterns
        ? matchPatterns(rule.patterns, req.action, req.target)
        : true;

      // Rule must match BOTH paths and patterns if both are specified
      const ruleMatches = rule.paths && rule.patterns
        ? hasPathMatch && hasPatternMatch
        : rule.paths
          ? hasPathMatch
          : rule.patterns
            ? hasPatternMatch
            : true;

      if (ruleMatches) {
        if (rule.decision === 'deny') denyRules.push({ rule, policy });
        else if (rule.decision === 'escalate') escalateRules.push({ rule, policy });
        else allowRules.push({ rule, policy });
      }
    }
  }

  // Priority: deny > escalate > allow > default-deny
  let finalDecision: Decision;
  let reason: string;

  if (denyRules.length > 0) {
    const best = denyRules.sort((a, b) =>
      severityWeight(b.rule.severity) - severityWeight(a.rule.severity)
    )[0];
    matchedRule = best.rule;
    matchedPolicy = best.policy;
    finalDecision = 'deny';
    reason = matchedRule.reason || `Blocked by rule: ${matchedRule.name}`;
  } else if (escalateRules.length > 0) {
    const best = escalateRules[0];
    matchedRule = best.rule;
    matchedPolicy = best.policy;
    finalDecision = 'escalate';
    reason = matchedRule.reason || `Requires approval: ${matchedRule.name}`;
  } else if (allowRules.length > 0) {
    const best = allowRules[0];
    matchedRule = best.rule;
    matchedPolicy = best.policy;
    finalDecision = 'allow';
    reason = 'Allowed by policy';
  } else {
    // Default: deny if no rule matches
    finalDecision = 'deny';
    reason = 'No matching policy rule — default deny';
  }

  const endTime = performance.now();
  const latencyNs = Math.round((endTime - startTime) * 1_000_000);

  const result: DecisionResult = {
    id: decision_id,
    agent_id: req.agent_id,
    agent_name: agent.name,
    action: req.action,
    capability: req.capability,
    target: req.target,
    decision: finalDecision,
    rule_matched: matchedRule?.name,
    policy_matched: matchedPolicy?.name,
    reason,
    severity: matchedRule?.severity,
    latency_ns: latencyNs,
    timestamp: new Date().toISOString(),
    context: req.context,
    approval_status: finalDecision === 'escalate' ? 'pending' : undefined,
  };

  // Store in audit log (ring buffer — O(1))
  auditPush(result);

  // Update stats
  decisionCounts.total++;
  decisionCounts[finalDecision]++;
  latencySum += latencyNs / 1_000_000;

  // Update agent stats
  agent.stats.total_decisions++;
  agent.stats[finalDecision === 'allow' ? 'allowed' : finalDecision === 'deny' ? 'denied' : 'escalated']++;
  agent.last_seen = new Date().toISOString();

  // Store escalations
  if (finalDecision === 'escalate') {
    pendingEscalations.set(decision_id, result);
  }

  // Notify SSE clients
  broadcastSSE('decision', result);

  // Dispatch webhook alerts for deny/escalate (non-blocking)
  if (finalDecision === 'deny' || finalDecision === 'escalate') {
    dispatchAlert(result).catch(err => {
      logger.error('Alert dispatch failed', { error: err instanceof Error ? err.message : String(err) });
    });
  }

  return result;
}

function severityWeight(s?: string): number {
  switch (s) {
    case 'critical': return 4;
    case 'high': return 3;
    case 'medium': return 2;
    case 'low': return 1;
    default: return 0;
  }
}

// ── Agent Management ────────────────────────────────────────
export function registerAgent(data: Partial<Agent> & { id: string }): Agent {
  const existing = agents.get(data.id);
  if (existing) return existing;

  const agent: Agent = {
    id: data.id,
    name: data.name || data.id,
    description: data.description || '',
    capabilities: data.capabilities || [],
    policy_ids: data.policy_ids || [],
    status: 'active',
    created_at: new Date().toISOString(),
    last_seen: new Date().toISOString(),
    stats: { total_decisions: 0, allowed: 0, denied: 0, escalated: 0 },
  };
  agents.set(agent.id, agent);
  return agent;
}

export function getAgents(): Agent[] {
  return Array.from(agents.values());
}

export function getAgent(id: string): Agent | undefined {
  return agents.get(id);
}

export function updateAgent(id: string, data: Partial<Agent>): Agent | null {
  const agent = agents.get(id);
  if (!agent) return null;
  Object.assign(agent, data, { id }); // never overwrite ID
  return agent;
}

// ── Policy Management ───────────────────────────────────────
export function getPolicies(): Policy[] {
  return policies;
}

export function getPolicy(id: string): Policy | undefined {
  return policies.find(p => p.id === id);
}

export function addPolicy(yamlStr: string): Policy | null {
  const policy = parsePolicy(yamlStr);
  if (policy) {
    policies.push(policy);
    return policy;
  }
  return null;
}

export function addPolicyFromJSON(data: Partial<Policy>): Policy {
  const policy: Policy = {
    id: `pol_${uuidv4().slice(0, 8)}`,
    name: data.name || 'unnamed',
    version: data.version || '1.0',
    description: data.description || '',
    enabled: data.enabled !== false,
    rules: data.rules || [],
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
  policies.push(policy);
  return policy;
}

export function togglePolicy(id: string, enabled: boolean): Policy | null {
  const policy = policies.find(p => p.id === id);
  if (!policy) return null;
  policy.enabled = enabled;
  policy.updated_at = new Date().toISOString();
  return policy;
}

// ── Approval System ─────────────────────────────────────────
export function getPendingApprovals(): DecisionResult[] {
  return Array.from(pendingEscalations.values());
}

export function approveDecision(decisionId: string, approved: boolean, reviewer: string): DecisionResult | null {
  const decision = pendingEscalations.get(decisionId);
  if (!decision) return null;

  decision.approval_status = approved ? 'approved' : 'denied';
  decision.approved_by = reviewer;
  decision.approved_at = new Date().toISOString();
  pendingEscalations.delete(decisionId);

  // Update audit log (search ring buffer)
  for (let i = 0; i < auditCount; i++) {
    const idx = (auditHead - 1 - i + AUDIT_LOG_CAPACITY) % AUDIT_LOG_CAPACITY;
    if (auditRing[idx] && auditRing[idx].id === decisionId) {
      auditRing[idx].approval_status = decision.approval_status;
      auditRing[idx].approved_by = reviewer;
      auditRing[idx].approved_at = decision.approved_at;
      break;
    }
  }

  broadcastSSE('approval_update', decision);
  return decision;
}

// ── Audit Log ───────────────────────────────────────────────
export function getAuditLog(filters?: {
  agent_id?: string;
  decision?: Decision;
  capability?: Capability;
  limit?: number;
}): AuditEntry[] {
  let results = auditSnapshot();
  if (filters?.agent_id) results = results.filter(r => r.agent_id === filters.agent_id);
  if (filters?.decision) results = results.filter(r => r.decision === filters.decision);
  if (filters?.capability) results = results.filter(r => r.capability === filters.capability);
  return results.slice(0, filters?.limit || 100);
}

// ── Dashboard Stats ─────────────────────────────────────────
export function getStats(): DashboardStats {
  const snapshot = auditSnapshot();
  const recentDecisions = snapshot.filter(d =>
    Date.now() - new Date(d.timestamp).getTime() < 60_000
  );

  return {
    total_decisions: decisionCounts.total,
    decisions_per_minute: recentDecisions.length,
    allow_count: decisionCounts.allow,
    deny_count: decisionCounts.deny,
    escalate_count: decisionCounts.escalate,
    pending_approvals: pendingEscalations.size,
    active_agents: agents.size,
    active_policies: policies.filter(p => p.enabled).length,
    avg_latency_ms: decisionCounts.total > 0 ? +(latencySum / decisionCounts.total).toFixed(3) : 0,
    deny_rate: decisionCounts.total > 0 ? +(decisionCounts.deny / decisionCounts.total * 100).toFixed(1) : 0,
  };
}

// ── SSE Broadcasting ────────────────────────────────────────
export function addSSEClient(callback: (event: string, data: unknown) => void) {
  sseClients.add(callback);
  return () => sseClients.delete(callback);
}

function broadcastSSE(event: string, data: unknown) {
  sseClients.forEach(cb => {
    try { cb(event, data); } catch { /* ignore closed connections */ }
  });
}

// ── Auto-init ───────────────────────────────────────────────
initEngine();
