'use client';

import { useEffect, useState } from 'react';
import type { Agent } from '@/lib/types';
import { CAPABILITY_ICONS, CAPABILITY_LABELS } from '@/lib/types';

export default function AgentsPage() {
  const [agents, setAgents] = useState<Agent[]>([]);

  useEffect(() => {
    fetch('/api/agents').then(r => r.json()).then(d => setAgents(d.agents || [])).catch(() => {});
    const interval = setInterval(() => {
      fetch('/api/agents').then(r => r.json()).then(d => setAgents(d.agents || [])).catch(() => {});
    }, 5000);
    return () => clearInterval(interval);
  }, []);

  return (
    <>
      <div className="page-header">
        <div>
          <h2>Agent Registry</h2>
          <div className="subtitle">All registered agents and their capabilities</div>
        </div>
        <div className="live-badge">
          <div className="live-dot" />
          <span>{agents.filter(a => a.status === 'active').length} active</span>
        </div>
      </div>

      {agents.length === 0 ? (
        <div className="empty-state">
          <div className="icon">🤖</div>
          <h3>No Agents Registered</h3>
          <p>Agents are automatically registered when they send their first action to the /api/decide endpoint.</p>
        </div>
      ) : (
        <div className="cards-grid">
          {agents.map(agent => (
            <div key={agent.id} className="agent-card">
              <div className="agent-card-header">
                <div className="agent-avatar">{agent.name[0]?.toUpperCase()}</div>
                <div>
                  <h4>{agent.name}</h4>
                  <div className="agent-id">{agent.id}</div>
                </div>
                <div className={`status-dot ${agent.status}`} />
              </div>

              {agent.description && (
                <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 12 }}>
                  {agent.description}
                </div>
              )}

              <div className="agent-stats">
                <div className="agent-stat">
                  <div className="label">Allowed</div>
                  <div className="value" style={{ color: 'var(--allow)' }}>{agent.stats.allowed}</div>
                </div>
                <div className="agent-stat">
                  <div className="label">Denied</div>
                  <div className="value" style={{ color: 'var(--deny)' }}>{agent.stats.denied}</div>
                </div>
                <div className="agent-stat">
                  <div className="label">Escalated</div>
                  <div className="value" style={{ color: 'var(--escalate)' }}>{agent.stats.escalated}</div>
                </div>
              </div>

              {agent.capabilities.length > 0 && (
                <div className="capabilities-list">
                  {agent.capabilities.map(cap => (
                    <span key={cap} className="capability-tag">
                      {CAPABILITY_ICONS[cap]} {CAPABILITY_LABELS[cap]}
                    </span>
                  ))}
                </div>
              )}

              <div style={{ marginTop: 14, fontSize: 11, color: 'var(--text-muted)' }}>
                Last seen: {new Date(agent.last_seen).toLocaleString()}
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
