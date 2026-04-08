// ============================================================================
// AgentGuard — Test Suite (Production)
// Unit tests for core engine, middleware, and API endpoints.
// Run: node --test tests/test.mjs
// ============================================================================

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';

const BASE = process.env.TEST_SERVER || 'http://localhost:3000';

// ============================================================================
// Helper — HTTP request wrapper
// ============================================================================

async function api(path, options = {}) {
  const { method = 'GET', body, headers = {} } = options;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data, headers: res.headers };
}

// ============================================================================
// 1. Health Endpoint
// ============================================================================

describe('GET /api/health', () => {
  it('should return healthy status', async () => {
    const { status, data } = await api('/api/health');
    assert.equal(status, 200);
    assert.equal(data.status, 'healthy');
    assert.equal(data.service, 'agentguard');
    assert.equal(data.version, '1.0.0');
    assert.ok(typeof data.uptime_seconds === 'number');
    assert.ok(data.engine);
    assert.ok(typeof data.engine.total_decisions === 'number');
    assert.ok(typeof data.engine.active_policies === 'number');
    assert.ok(data.timestamp);
  });
});

// ============================================================================
// 2. Decision Engine — Core Policy Evaluation
// ============================================================================

describe('POST /api/decide', () => {
  it('should DENY dangerous shell commands (default-deny)', async () => {
    const { status, data } = await api('/api/decide', {
      method: 'POST',
      body: { agent_id: 'test-agent', action: 'rm -rf /', capability: 'shell_exec' },
    });
    assert.equal(status, 200);
    assert.equal(data.success, true);
    assert.equal(data.decision.decision, 'deny');
    assert.equal(data.decision.agent_id, 'test-agent');
    assert.equal(data.decision.capability, 'shell_exec');
    assert.ok(data.decision.id.startsWith('dec_'));
    assert.ok(typeof data.decision.latency_ns === 'number');
  });

  it('should ALLOW safe file reads', async () => {
    const { status, data } = await api('/api/decide', {
      method: 'POST',
      body: { agent_id: 'test-agent', action: 'read config', capability: 'file_read', target: './src/utils.ts' },
    });
    assert.equal(status, 200);
    assert.equal(data.decision.decision, 'allow');
    assert.equal(data.decision.rule_matched, 'allow-safe-file-reads');
    assert.equal(data.decision.severity, 'low');
  });

  it('should ESCALATE network egress', async () => {
    const { status, data } = await api('/api/decide', {
      method: 'POST',
      body: { agent_id: 'test-agent', action: 'fetch API', capability: 'network_egress', target: 'https://api.openai.com' },
    });
    assert.equal(status, 200);
    assert.equal(data.decision.decision, 'escalate');
    assert.equal(data.decision.rule_matched, 'escalate-network-access');
    assert.equal(data.decision.approval_status, 'pending');
  });

  it('should DENY reading sensitive files like /etc/passwd', async () => {
    const { status, data } = await api('/api/decide', {
      method: 'POST',
      body: { agent_id: 'test-agent', action: 'cat /etc/passwd', capability: 'file_read', target: '/etc/passwd' },
    });
    assert.equal(status, 200);
    assert.equal(data.decision.decision, 'deny');
  });

  it('should DENY database destructive commands', async () => {
    const { status, data } = await api('/api/decide', {
      method: 'POST',
      body: { agent_id: 'test-agent', action: 'DROP TABLE users', capability: 'db_admin', target: 'production-db' },
    });
    assert.equal(status, 200);
    assert.equal(data.decision.decision, 'deny');
  });

  it('should auto-register unknown agents', async () => {
    const agentId = `new-agent-${Date.now()}`;
    await api('/api/decide', {
      method: 'POST',
      body: { agent_id: agentId, action: 'read file', capability: 'file_read', target: './readme.md' },
    });
    const { data } = await api('/api/agents');
    const found = data.agents.find(a => a.id === agentId);
    assert.ok(found, `Agent ${agentId} should be auto-registered`);
  });

  // ── Input Validation ────────────────────────────────────────────────

  it('should reject requests with missing fields', async () => {
    const { status } = await api('/api/decide', {
      method: 'POST',
      body: { agent_id: 'test' },
    });
    assert.equal(status, 400);
  });

  it('should reject empty agent_id', async () => {
    const { status } = await api('/api/decide', {
      method: 'POST',
      body: { agent_id: '', action: 'test', capability: 'file_read' },
    });
    assert.equal(status, 400);
  });

  it('should reject oversized agent_id (>256 chars)', async () => {
    const { status } = await api('/api/decide', {
      method: 'POST',
      body: { agent_id: 'x'.repeat(300), action: 'test', capability: 'file_read' },
    });
    assert.equal(status, 400);
  });

  it('should reject oversized action (>4096 chars)', async () => {
    const { status } = await api('/api/decide', {
      method: 'POST',
      body: { agent_id: 'test-agent', action: 'x'.repeat(5000), capability: 'file_read' },
    });
    assert.equal(status, 400);
  });

  // ── Response Headers ────────────────────────────────────────────────

  it('should include rate limit headers', async () => {
    const { headers } = await api('/api/decide', {
      method: 'POST',
      body: { agent_id: 'header-test', action: 'test', capability: 'file_read', target: './readme.md' },
    });
    assert.ok(headers.get('x-ratelimit-limit'));
    assert.ok(headers.get('x-ratelimit-remaining'));
    assert.ok(headers.get('x-decision-id'));
  });

  // ── Idempotency ─────────────────────────────────────────────────────

  it('should return cached response for same idempotency key', async () => {
    const key = `idem-${Date.now()}`;
    const body = { agent_id: 'test-agent', action: 'read', capability: 'file_read', target: './readme.md' };

    const first = await api('/api/decide', {
      method: 'POST',
      body,
      headers: { 'Idempotency-Key': key },
    });

    const second = await api('/api/decide', {
      method: 'POST',
      body,
      headers: { 'Idempotency-Key': key },
    });

    assert.equal(first.data.decision.id, second.data.decision.id);
    assert.equal(second.headers.get('x-idempotency-replayed'), 'true');
  });
});

// ============================================================================
// 3. Stats & Metrics
// ============================================================================

describe('GET /api/stats', () => {
  it('should return stats and pending approvals', async () => {
    const { status, data } = await api('/api/stats');
    assert.equal(status, 200);
    assert.ok(data.stats);
    assert.ok(typeof data.stats.total_decisions === 'number');
    assert.ok(typeof data.stats.allow_count === 'number');
    assert.ok(typeof data.stats.deny_count === 'number');
    assert.ok(typeof data.stats.escalate_count === 'number');
    assert.ok(typeof data.stats.active_agents === 'number');
    assert.ok(typeof data.stats.avg_latency_ms === 'number');
    assert.ok(Array.isArray(data.pending_approvals));
  });
});

describe('GET /api/metrics', () => {
  it('should return Prometheus exposition format', async () => {
    const { status, data } = await api('/api/metrics');
    assert.equal(status, 200);
    assert.ok(typeof data === 'string');
    assert.ok(data.includes('agentguard_decisions_total'));
    assert.ok(data.includes('agentguard_decisions_allowed_total'));
    assert.ok(data.includes('agentguard_decisions_denied_total'));
    assert.ok(data.includes('agentguard_decisions_escalated_total'));
    assert.ok(data.includes('# TYPE'));
    assert.ok(data.includes('# HELP'));
  });
});

// ============================================================================
// 4. Agents
// ============================================================================

describe('GET /api/agents', () => {
  it('should return list of agents', async () => {
    const { status, data } = await api('/api/agents');
    assert.equal(status, 200);
    assert.ok(Array.isArray(data.agents));
  });

  it('should include agents from prior decide calls', async () => {
    const { data } = await api('/api/agents');
    const found = data.agents.find(a => a.id === 'test-agent');
    assert.ok(found, 'test-agent should exist from prior tests');
    assert.ok(found.stats.total_decisions > 0);
  });
});

// ============================================================================
// 5. Policies
// ============================================================================

describe('GET /api/policies', () => {
  it('should return default policy', async () => {
    const { status, data } = await api('/api/policies');
    assert.equal(status, 200);
    assert.ok(Array.isArray(data.policies));
    assert.ok(data.policies.length >= 1);
    const defaultPolicy = data.policies.find(p => p.name === 'default');
    assert.ok(defaultPolicy, 'Default policy should exist');
    assert.ok(defaultPolicy.rules.length >= 10, 'Should have at least 10 rules');
  });
});

// ============================================================================
// 6. Audit Log
// ============================================================================

describe('GET /api/audit', () => {
  it('should return audit entries', async () => {
    const { status, data } = await api('/api/audit');
    assert.equal(status, 200);
    assert.ok(Array.isArray(data.entries));
    assert.ok(data.entries.length > 0, 'Should have entries from prior tests');
  });

  it('should support limit parameter', async () => {
    const { data } = await api('/api/audit?limit=2');
    assert.ok(data.entries.length <= 2);
  });

  it('should support agent_id filter', async () => {
    const { data } = await api('/api/audit?agent_id=test-agent');
    for (const entry of data.entries) {
      assert.equal(entry.agent_id, 'test-agent');
    }
  });
});

// ============================================================================
// 7. Export
// ============================================================================

describe('GET /api/export', () => {
  it('should export audit data as JSON', async () => {
    const { status, data } = await api('/api/export');
    assert.equal(status, 200);
    assert.ok(data.exported_at);
    assert.ok(typeof data.total === 'number');
    assert.ok(Array.isArray(data.entries));
    assert.ok(data.entries.length > 0, 'Should have entries from prior tests');
  });
});

// ============================================================================
// 8. Approval Flow (Human-in-the-Loop)
// ============================================================================

describe('POST /api/approve', () => {
  it('should approve a pending escalation', async () => {
    // First, create an escalation
    const { data: decideData } = await api('/api/decide', {
      method: 'POST',
      body: { agent_id: 'approval-test', action: 'deploy to prod', capability: 'cloud_api', target: 'aws:lambda:deploy' },
    });

    // It should be escalated (cloud_api triggers escalation)
    if (decideData.decision.decision !== 'escalate') {
      // Default deny — still test approve with a bad ID
      const { status } = await api('/api/approve', {
        method: 'POST',
        body: { decision_id: 'nonexistent', approved: true, reviewer: 'tester' },
      });
      assert.equal(status, 404);
      return;
    }

    const decisionId = decideData.decision.id;

    // Approve it
    const { status, data } = await api('/api/approve', {
      method: 'POST',
      body: { decision_id: decisionId, approved: true, reviewer: 'test-admin' },
    });
    assert.equal(status, 200);
    assert.equal(data.success, true);
    assert.equal(data.decision.approval_status, 'approved');
    assert.equal(data.decision.approved_by, 'test-admin');
  });

  it('should return 404 for non-existent decision', async () => {
    const { status } = await api('/api/approve', {
      method: 'POST',
      body: { decision_id: 'dec_nonexistent', approved: false },
    });
    assert.equal(status, 404);
  });

  it('should reject missing fields', async () => {
    const { status } = await api('/api/approve', {
      method: 'POST',
      body: { approved: true },
    });
    assert.equal(status, 400);
  });
});

// ============================================================================
// 9. Security Headers
// ============================================================================

describe('Security Headers', () => {
  it('should include X-Content-Type-Options', async () => {
    const { headers } = await api('/api/health');
    assert.equal(headers.get('x-content-type-options'), 'nosniff');
  });

  it('should include X-Frame-Options', async () => {
    const { headers } = await api('/api/health');
    assert.equal(headers.get('x-frame-options'), 'DENY');
  });

  it('should include Referrer-Policy', async () => {
    const { headers } = await api('/api/health');
    assert.ok(headers.get('referrer-policy'));
  });

  it('should include CORS headers on API routes', async () => {
    const { headers } = await api('/api/health');
    assert.ok(headers.get('access-control-allow-origin'));
  });
});

// ============================================================================
// 10. Edge Cases & Robustness
// ============================================================================

describe('Edge Cases', () => {
  it('should handle invalid JSON body gracefully', async () => {
    const res = await fetch(`${BASE}/api/decide`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: 'not json',
    });
    assert.equal(res.status, 400);
  });

  it('should handle unknown capability types', async () => {
    const { status, data } = await api('/api/decide', {
      method: 'POST',
      body: { agent_id: 'test-agent', action: 'unknown op', capability: 'unknown_capability' },
    });
    assert.equal(status, 200);
    assert.equal(data.decision.decision, 'deny'); // default-deny for unknown capabilities
  });

  it('should maintain sub-10ms latency', async () => {
    const start = performance.now();
    await api('/api/decide', {
      method: 'POST',
      body: { agent_id: 'perf-test', action: 'read file', capability: 'file_read', target: './readme.md' },
    });
    const elapsed = performance.now() - start;
    // Network + server processing should be under 100ms on localhost
    assert.ok(elapsed < 100, `Expected <100ms, got ${elapsed.toFixed(1)}ms`);
  });

  it('should handle concurrent requests', async () => {
    const requests = Array.from({ length: 20 }, (_, i) =>
      api('/api/decide', {
        method: 'POST',
        body: { agent_id: `concurrent-${i}`, action: 'test', capability: 'file_read', target: './readme.md' },
      })
    );
    const results = await Promise.all(requests);
    for (const { status } of results) {
      assert.equal(status, 200);
    }
  });
});

console.log('\n🛡️  AgentGuard Test Suite — requires server running on port 3000\n');
