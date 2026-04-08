'use client';

import { useEffect, useState } from 'react';

interface HealthData {
  status: string;
  version: string;
  uptime_seconds: number;
  engine: {
    total_decisions: number;
    active_agents: number;
    active_policies: number;
    pending_approvals: number;
    avg_latency_ms: number;
    deny_rate_pct: number;
  };
}

export default function SettingsPage() {
  const [health, setHealth] = useState<HealthData | null>(null);

  useEffect(() => {
    fetch('/api/health').then(r => r.json()).then(setHealth).catch(() => {});
    const interval = setInterval(() => {
      fetch('/api/health').then(r => r.json()).then(setHealth).catch(() => {});
    }, 5000);
    return () => clearInterval(interval);
  }, []);

  const formatUptime = (seconds: number): string => {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = Math.floor(seconds % 60);
    return `${h}h ${m}m ${s}s`;
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h2>⚙️ Settings & Status</h2>
          <div className="subtitle">System configuration and health monitoring</div>
        </div>
        <div className="live-badge" style={{ borderColor: health?.status === 'healthy' ? 'var(--allow)' : 'var(--deny)' }}>
          <div className="live-dot" style={{ background: health?.status === 'healthy' ? 'var(--allow)' : 'var(--deny)' }} />
          {health?.status || 'checking...'}
        </div>
      </div>

      {/* System Health */}
      <div className="policy-card" style={{ marginBottom: 16 }}>
        <div className="policy-card-header">
          <h4 style={{ fontSize: 16, fontWeight: 700 }}>🏥 System Health</h4>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 14 }}>
          <div className="agent-stat">
            <div className="label">Status</div>
            <div className="value" style={{ color: 'var(--allow)', fontSize: 16 }}>{health?.status || '—'}</div>
          </div>
          <div className="agent-stat">
            <div className="label">Version</div>
            <div className="value" style={{ color: 'var(--accent)', fontSize: 16 }}>{health?.version || '—'}</div>
          </div>
          <div className="agent-stat">
            <div className="label">Uptime</div>
            <div className="value" style={{ color: 'var(--text-primary)', fontSize: 16 }}>{health ? formatUptime(health.uptime_seconds) : '—'}</div>
          </div>
        </div>
      </div>

      {/* Engine Stats */}
      <div className="policy-card" style={{ marginBottom: 16 }}>
        <div className="policy-card-header">
          <h4 style={{ fontSize: 16, fontWeight: 700 }}>🛡️ Policy Engine</h4>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 14 }}>
          <div className="agent-stat">
            <div className="label">Total Decisions</div>
            <div className="value" style={{ color: 'var(--accent)' }}>{health?.engine?.total_decisions || 0}</div>
          </div>
          <div className="agent-stat">
            <div className="label">Avg Latency</div>
            <div className="value" style={{ color: 'var(--allow)' }}>{health?.engine?.avg_latency_ms || 0}<span style={{ fontSize: 10, color: 'var(--text-muted)' }}>ms</span></div>
          </div>
          <div className="agent-stat">
            <div className="label">Deny Rate</div>
            <div className="value" style={{ color: 'var(--deny)' }}>{health?.engine?.deny_rate_pct || 0}<span style={{ fontSize: 10, color: 'var(--text-muted)' }}>%</span></div>
          </div>
        </div>
      </div>

      {/* API Configuration */}
      <div className="policy-card" style={{ marginBottom: 16 }}>
        <div className="policy-card-header">
          <h4 style={{ fontSize: 16, fontWeight: 700 }}>🔗 API Endpoints</h4>
        </div>
        <div className="rules-list">
          {[
            { method: 'POST', path: '/api/decide', desc: 'Evaluate agent action against policies', auth: 'API Key' },
            { method: 'POST', path: '/api/approve', desc: 'Approve/deny escalated actions', auth: 'Session' },
            { method: 'GET', path: '/api/agents', desc: 'List registered agents', auth: 'None' },
            { method: 'POST', path: '/api/agents', desc: 'Register a new agent', auth: 'None' },
            { method: 'GET', path: '/api/policies', desc: 'List all policies', auth: 'None' },
            { method: 'POST', path: '/api/policies', desc: 'Create/update policy', auth: 'None' },
            { method: 'GET', path: '/api/audit', desc: 'Query decision history', auth: 'None' },
            { method: 'GET', path: '/api/stats', desc: 'Dashboard statistics', auth: 'None' },
            { method: 'GET', path: '/api/sse', desc: 'Real-time decision stream (SSE)', auth: 'None' },
            { method: 'GET', path: '/api/health', desc: 'System health check', auth: 'None' },
            { method: 'GET', path: '/api/metrics', desc: 'Prometheus metrics', auth: 'None' },
            { method: 'GET', path: '/api/export', desc: 'Export decisions as CSV/JSON', auth: 'None' },
          ].map((ep, i) => (
            <div key={i} className="rule-item">
              <span className={`decision-badge ${ep.method === 'POST' ? 'escalate' : 'allow'}`} style={{ minWidth: 55, justifyContent: 'center', fontSize: 10 }}>
                {ep.method}
              </span>
              <span style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: 12, color: 'var(--accent)', fontWeight: 600, minWidth: 160 }}>
                {ep.path}
              </span>
              <span className="rule-name" style={{ color: 'var(--text-secondary)', fontWeight: 400 }}>{ep.desc}</span>
              <span className="capability-tag" style={{ fontSize: 9 }}>{ep.auth}</span>
            </div>
          ))}
        </div>
      </div>

      {/* SDK Quick Start */}
      <div className="policy-card" style={{ marginBottom: 16 }}>
        <div className="policy-card-header">
          <h4 style={{ fontSize: 16, fontWeight: 700 }}>🐍 Quick Start — Python</h4>
        </div>
        <div className="code-block">{`from agent_guard import AgentGuard

guard = AgentGuard(server="http://localhost:3000", agent_id="my-agent")

# Check before acting
decision = guard.check("file_read", action="read config", target="/etc/passwd")
if decision.allowed:
    do_thing()
else:
    print(f"Blocked: {decision.reason}")

# Or use the decorator
@guard.protect("shell_exec")
def run_command(cmd: str):
    return subprocess.run(cmd, shell=True)

run_command("ls -la")     # ✅ Allowed
run_command("rm -rf /")   # ❌ DeniedError`}</div>
      </div>

      <div className="policy-card">
        <div className="policy-card-header">
          <h4 style={{ fontSize: 16, fontWeight: 700 }}>📦 Quick Start — JavaScript</h4>
        </div>
        <div className="code-block">{`import { AgentGuard } from 'agent-guard';

const guard = new AgentGuard({ agentId: 'my-agent' });

const decision = await guard.check('shell_exec', {
  action: 'rm -rf /tmp/cache',
  target: '/tmp/cache'
});

if (!decision.allowed) {
  console.log(\`Blocked: \${decision.reason}\`);
}

// Or wrap a function
const safeExec = guard.protect(execCmd, { capability: 'shell_exec' });
await safeExec('ls -la');   // ✅ Allowed
await safeExec('rm -rf /'); // ❌ DeniedError`}</div>
      </div>
    </>
  );
}
