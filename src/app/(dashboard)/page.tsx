'use client';

import { useEffect, useState, useRef, useCallback } from 'react';
import {
  Shield, ShieldAlert, ShieldCheck, ShieldOff,
  Activity, Zap, Clock, Bot, BarChart3, WifiOff, RefreshCw,
} from 'lucide-react';
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell,
} from 'recharts';
import type { DecisionResult, DashboardStats } from '@/lib/types';
import { CAPABILITY_ICONS } from '@/lib/types';

// ── KPI Card component ─────────────────────────────────────────
function KpiCard({ label, value, icon: Icon, color, delay = 0 }: {
  label: string;
  value: string | number;
  icon: React.ComponentType<{ size?: number; style?: React.CSSProperties }>;
  color: string;
  delay?: number;
}) {
  return (
    <div className="glass-panel" style={{
      padding: '20px 24px',
      display: 'flex', alignItems: 'center', gap: 16,
      animationDelay: `${delay * 80}ms`,
    }}>
      <div style={{
        width: 40, height: 40, borderRadius: 10,
        background: `${color}15`, border: `1px solid ${color}25`,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        flexShrink: 0,
      }}>
        <Icon size={18} style={{ color }} />
      </div>
      <div>
        <div style={{ fontSize: 24, fontWeight: 800, color: 'var(--text-primary)', letterSpacing: '-0.5px' }}>
          {value}
        </div>
        <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px' }}>
          {label}
        </div>
      </div>
    </div>
  );
}

// ── Security Gauge component ───────────────────────────────────
function SecurityGauge({ denyRate }: { denyRate: number }) {
  const level = denyRate > 60 ? 'critical' : denyRate > 40 ? 'high' : denyRate > 20 ? 'medium' : 'low';
  const color = level === 'critical' ? '#ef4444' : level === 'high' ? '#f97316' : level === 'medium' ? '#f59e0b' : '#22c55e';
  const label = level === 'critical' ? 'Critical Risk' : level === 'high' ? 'High Risk' : level === 'medium' ? 'Moderate' : 'Healthy';
  const score = Math.max(0, 100 - denyRate);

  return (
    <div style={{ textAlign: 'center' }}>
      <div style={{ position: 'relative', width: 160, height: 90, margin: '0 auto', overflow: 'hidden' }}>
        <svg viewBox="0 0 100 50" style={{ width: '100%', height: '100%' }}>
          <path d="M 10 50 A 40 40 0 0 1 90 50" fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth="8" strokeLinecap="round" />
          <path d="M 10 50 A 40 40 0 0 1 90 50" fill="none" stroke={color} strokeWidth="8" strokeLinecap="round"
            strokeDasharray={`${(score / 100) * 126} 126`}
            style={{ transition: 'all 0.8s cubic-bezier(0.4, 0, 0.2, 1)', filter: `drop-shadow(0 0 6px ${color}40)` }} />
        </svg>
        <div style={{ position: 'absolute', bottom: 2, left: '50%', transform: 'translateX(-50%)' }}>
          <div style={{ fontSize: 26, fontWeight: 800, color, letterSpacing: '-1px' }}>{score}</div>
        </div>
      </div>
      <div style={{ fontSize: 10, color, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '1px', marginTop: 4 }}>{label}</div>
    </div>
  );
}

// ── Decision Distribution Chart ──────────────────────────────
function DecisionPieChart({ allow, deny, escalate }: { allow: number; deny: number; escalate: number }) {
  const data = [
    { name: 'Allow', value: allow || 0, color: '#22c55e' },
    { name: 'Deny', value: deny || 0, color: '#ef4444' },
    { name: 'Escalate', value: escalate || 0, color: '#f59e0b' },
  ].filter(d => d.value > 0);

  const total = allow + deny + escalate;

  if (total === 0) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: 'var(--text-muted)', fontSize: 12 }}>
        No decisions yet
      </div>
    );
  }

  return (
    <div style={{ position: 'relative', width: '100%', height: 200 }}>
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie data={data} cx="50%" cy="50%" innerRadius={50} outerRadius={75}
            paddingAngle={3} dataKey="value" strokeWidth={0}>
            {data.map((entry, i) => (
              <Cell key={i} fill={entry.color} style={{ filter: `drop-shadow(0 0 4px ${entry.color}40)` }} />
            ))}
          </Pie>
        </PieChart>
      </ResponsiveContainer>
      <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', textAlign: 'center' }}>
        <div style={{ fontSize: 28, fontWeight: 800, color: 'var(--text-primary)', letterSpacing: '-1px' }}>{total}</div>
        <div style={{ fontSize: 9, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '1px' }}>Decisions</div>
      </div>
    </div>
  );
}

// ── Custom Chart Tooltip ─────────────────────────────────────
function ChartTooltip({ active, payload, label }: { active?: boolean; payload?: Array<{ color: string; name: string; value: number }>; label?: string }) {
  if (!active || !payload) return null;
  return (
    <div className="glass-panel" style={{ padding: '8px 12px', fontSize: 12 }}>
      <p style={{ color: 'var(--text-muted)', marginBottom: 4 }}>{label}</p>
      {payload.map((p, i) => (
        <p key={i} style={{ color: p.color, fontWeight: 600 }}>{p.name}: {p.value}</p>
      ))}
    </div>
  );
}

// ── Main Dashboard ────────────────────────────────────────────
export default function LiveFeedPage() {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [decisions, setDecisions] = useState<DecisionResult[]>([]);
  const [filter, setFilter] = useState<string>('all');
  const [sseConnected, setSseConnected] = useState(false);
  const eventSourceRef = useRef<EventSource | null>(null);

  // Build time-series from decisions for the chart
  const timeSeries = decisions.slice(0, 30).reverse().map((d, i) => ({
    time: new Date(d.timestamp).toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' }),
    latency: d.latency_ns / 1_000_000,
    index: i,
  }));

  const connectSSE = useCallback(() => {
    if (eventSourceRef.current) eventSourceRef.current.close();

    const es = new EventSource('/api/sse');
    eventSourceRef.current = es;
    es.onopen = () => setSseConnected(true);

    es.addEventListener('decision', (e) => {
      const decision = JSON.parse(e.data) as DecisionResult;
      setDecisions(prev => [decision, ...prev].slice(0, 200));
    });

    es.addEventListener('stats', (e) => {
      setStats(JSON.parse(e.data));
    });

    es.onerror = () => {
      setSseConnected(false);
      es.close();
      setTimeout(connectSSE, 3000);
    };
  }, []);

  useEffect(() => {
    fetch('/api/audit?limit=50').then(r => r.json()).then(d => {
      setDecisions(d.entries || []);
    }).catch(() => {});

    fetch('/api/stats').then(r => r.json()).then(d => {
      setStats(d.stats);
    }).catch(() => {});

    connectSSE();
    return () => { if (eventSourceRef.current) eventSourceRef.current.close(); };
  }, [connectSSE]);

  const filtered = filter === 'all' ? decisions : decisions.filter(d => d.decision === filter);

  return (
    <>
      {/* Header */}
      <div className="page-header">
        <div>
          <h2 style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Activity size={22} style={{ color: 'var(--accent)' }} />
            Live Decision Feed
          </h2>
          <div className="subtitle">Real-time policy evaluation for all connected AI agents</div>
        </div>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          <button className="btn btn-ghost" onClick={() => { window.open('/api/export?format=csv', '_blank'); }}
            style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <BarChart3 size={14} /> Export CSV
          </button>
          <div className="live-badge">
            <div className="live-dot" />
            <span>{stats?.decisions_per_minute || 0} decisions/min</span>
          </div>
        </div>
      </div>

      {/* SSE disconnection alert */}
      {!sseConnected && decisions.length > 0 && (
        <div className="glass-panel" style={{
          padding: '12px 20px', marginBottom: 16,
          display: 'flex', alignItems: 'center', gap: 12,
          borderColor: 'rgba(245, 158, 11, 0.2)', background: 'rgba(245, 158, 11, 0.03)',
        }}>
          <WifiOff size={14} style={{ color: '#f59e0b', flexShrink: 0 }} />
          <span style={{ fontSize: 12, color: '#fbbf24', flex: 1 }}>Real-time connection lost. Attempting to reconnect…</span>
          <button onClick={connectSSE} style={{
            display: 'flex', alignItems: 'center', gap: 4, padding: '4px 12px',
            borderRadius: 8, fontSize: 11, fontWeight: 600,
            background: 'rgba(245, 158, 11, 0.1)', border: '1px solid rgba(245, 158, 11, 0.2)',
            color: '#f59e0b', cursor: 'pointer',
          }}>
            <RefreshCw size={12} /> Reconnect
          </button>
        </div>
      )}

      {/* KPI row */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 16, marginBottom: 24 }}>
        <KpiCard label="Total Decisions" value={stats?.total_decisions || 0} icon={Zap} color="#8b5cf6" delay={0} />
        <KpiCard label="Allowed" value={stats?.allow_count || 0} icon={ShieldCheck} color="#22c55e" delay={1} />
        <KpiCard label="Denied" value={stats?.deny_count || 0} icon={ShieldOff} color="#ef4444" delay={2} />
        <KpiCard label="Escalated" value={stats?.escalate_count || 0} icon={ShieldAlert} color="#f59e0b" delay={3} />
        <KpiCard label="Avg Latency" value={`${stats?.avg_latency_ms || 0}ms`} icon={Clock} color="#3b82f6" delay={4} />
      </div>

      {/* Charts row */}
      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: 16, marginBottom: 24 }}>
        {/* Decision Latency Chart */}
        <div className="glass-panel" style={{ padding: 24, minHeight: 280 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
            <h3 style={{ fontSize: 14, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Activity size={16} style={{ color: 'var(--accent)' }} />
              Decision Latency
            </h3>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span className="live-dot" style={{ width: 6, height: 6 }} />
              <span style={{ fontSize: 10, color: 'var(--text-muted)', fontFamily: 'JetBrains Mono, monospace' }}>
                {sseConnected ? 'LIVE' : 'OFFLINE'}
              </span>
            </div>
          </div>
          {timeSeries.length === 0 ? (
            <div style={{
              height: 200, borderRadius: 8,
              border: '1px dashed rgba(255,255,255,0.08)', background: 'rgba(0,0,0,0.3)',
              display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8,
            }}>
              <Activity size={24} style={{ color: 'var(--text-muted)', opacity: 0.3 }} />
              <span style={{ color: 'var(--text-muted)', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}>
                Waiting for agent decisions…
              </span>
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={200}>
              <AreaChart data={timeSeries}>
                <defs>
                  <linearGradient id="latencyGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#8b5cf6" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#8b5cf6" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.03)" />
                <XAxis dataKey="time" stroke="#555" tick={{ fontSize: 10 }} />
                <YAxis stroke="#555" tick={{ fontSize: 10 }} unit="ms" />
                <Tooltip content={<ChartTooltip />} />
                <Area type="monotone" dataKey="latency" stroke="#8b5cf6" fill="url(#latencyGrad)" strokeWidth={2} name="Latency" />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>

        {/* Decision Distribution */}
        <div className="glass-panel" style={{ padding: 24, minHeight: 280 }}>
          <h3 style={{ fontSize: 14, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
            <Shield size={16} style={{ color: 'var(--accent)' }} />
            Distribution
          </h3>
          <DecisionPieChart
            allow={stats?.allow_count || 0}
            deny={stats?.deny_count || 0}
            escalate={stats?.escalate_count || 0}
          />
          <div style={{ display: 'flex', justifyContent: 'center', gap: 16, marginTop: 12 }}>
            {[
              { label: 'Allow', color: '#22c55e' },
              { label: 'Deny', color: '#ef4444' },
              { label: 'Escalate', color: '#f59e0b' },
            ].map(({ label, color }) => (
              <div key={label} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: 'var(--text-muted)' }}>
                <div style={{ width: 8, height: 8, borderRadius: '50%', background: color }} />
                {label}
              </div>
            ))}
          </div>
        </div>

        {/* Security Gauge */}
        <div className="glass-panel" style={{ padding: 24, minHeight: 280, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
          <h3 style={{ fontSize: 14, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8, marginBottom: 20, alignSelf: 'flex-start' }}>
            <ShieldCheck size={16} style={{ color: 'var(--allow)' }} />
            Security Score
          </h3>
          <SecurityGauge denyRate={stats?.deny_rate || 0} />
          <div style={{ marginTop: 16, display: 'flex', gap: 12, fontSize: 11 }}>
            <div style={{ textAlign: 'center' }}>
              <div style={{ color: 'var(--text-muted)' }}>Agents</div>
              <div style={{ fontSize: 18, fontWeight: 800 }}>{stats?.active_agents || 0}</div>
            </div>
            <div style={{ width: 1, background: 'var(--border)' }} />
            <div style={{ textAlign: 'center' }}>
              <div style={{ color: 'var(--text-muted)' }}>Policies</div>
              <div style={{ fontSize: 18, fontWeight: 800 }}>{stats?.active_policies || 0}</div>
            </div>
            <div style={{ width: 1, background: 'var(--border)' }} />
            <div style={{ textAlign: 'center' }}>
              <div style={{ color: 'var(--text-muted)' }}>Pending</div>
              <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--escalate)' }}>{stats?.pending_approvals || 0}</div>
            </div>
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
        <div className="filters">
          {(['all', 'allow', 'deny', 'escalate'] as const).map(f => (
            <button
              key={f}
              className={`filter-btn ${filter === f ? 'active' : ''}`}
              onClick={() => setFilter(f)}
            >
              {f === 'all' ? 'All' : f === 'allow' ? '✓ Allow' : f === 'deny' ? '✕ Deny' : '? Escalate'}
            </button>
          ))}
        </div>
        <div style={{ fontSize: 12, color: 'var(--text-muted)', fontFamily: 'JetBrains Mono, monospace' }}>
          {filtered.length} events
        </div>
      </div>

      {/* Decision Feed */}
      <div className="glass-panel decision-feed" style={{ padding: 0 }}>
        <div className="feed-header" style={{ padding: '16px 24px' }}>
          <h3 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Zap size={16} style={{ color: 'var(--accent)' }} />
            Decision Stream
          </h3>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <span style={{ fontSize: 10, color: 'var(--text-muted)', fontFamily: 'JetBrains Mono, monospace' }}>
              {sseConnected ? 'SSE connected' : 'Reconnecting…'}
            </span>
            <div className="live-dot" style={{ width: 6, height: 6 }} />
          </div>
        </div>

        {/* Column Headers */}
        <div className="decision-row" style={{
          borderBottom: '1px solid var(--border)', fontWeight: 700,
          fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase',
          letterSpacing: '0.5px', animation: 'none', padding: '10px 24px',
        }}>
          <div>Decision</div>
          <div>Capability</div>
          <div>Action</div>
          <div>Agent</div>
          <div>Severity</div>
          <div>Time</div>
        </div>

        {filtered.length === 0 ? (
          <div className="empty-state">
            <div style={{ width: 60, height: 60, borderRadius: 16, background: 'var(--accent-dim)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
              <Shield size={28} style={{ color: 'var(--accent)' }} />
            </div>
            <h3>No Decisions Yet</h3>
            <p>Connect an agent using the Python or JS SDK. Decisions will stream here in real-time via SSE.</p>
            <div style={{ marginTop: 16 }}>
              <div className="code-block" style={{ maxWidth: 520, margin: '0 auto', textAlign: 'left', fontSize: 11 }}>
{`# Quick start
pip install agent-guard

from agent_guard import AgentGuard
guard = AgentGuard(agent_id="my-agent")
guard.check("file_read", action="read config")`}
              </div>
            </div>
          </div>
        ) : (
          <div style={{ maxHeight: 500, overflowY: 'auto' }}>
            {filtered.slice(0, 100).map((d) => (
              <div key={d.id} className="decision-row" style={{ padding: '12px 24px' }}>
                <div>
                  <span className={`decision-badge ${d.decision}`}>
                    {d.decision === 'allow' ? '✓' : d.decision === 'deny' ? '✕' : '?'} {d.decision}
                  </span>
                </div>
                <div>
                  <span className="capability-tag">
                    {CAPABILITY_ICONS[d.capability]} {d.capability.replace('_', ' ')}
                  </span>
                </div>
                <div className="action-text" title={`${d.action}${d.target ? ` → ${d.target}` : ''}\n\nRule: ${d.rule_matched}\nReason: ${d.reason}`}>
                  {d.target ? `${d.action} → ${d.target}` : d.action}
                </div>
                <div className="agent-name">{d.agent_name}</div>
                <div>
                  {d.severity && (
                    <span className={`severity-badge ${d.severity}`}>{d.severity}</span>
                  )}
                </div>
                <div className="time-text">
                  {new Date(d.timestamp).toLocaleTimeString()}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Footer */}
      <footer style={{
        textAlign: 'center', color: 'var(--text-muted)', fontSize: 11,
        padding: '24px 0 12px', borderTop: '1px solid var(--border-subtle)',
        marginTop: 32,
      }}>
        AgentGuard — The Permission Layer for AI Agents — Enterprise Edition
      </footer>
    </>
  );
}
