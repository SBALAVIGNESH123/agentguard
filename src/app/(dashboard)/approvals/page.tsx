'use client';

import { useEffect, useState } from 'react';
import type { DecisionResult } from '@/lib/types';
import { CAPABILITY_ICONS } from '@/lib/types';

export default function ApprovalsPage() {
  const [pending, setPending] = useState<DecisionResult[]>([]);
  const [resolved, setResolved] = useState<DecisionResult[]>([]);

  useEffect(() => {
    fetchPending();
    const interval = setInterval(fetchPending, 3000);
    return () => clearInterval(interval);
  }, []);

  const fetchPending = () => {
    fetch('/api/stats').then(r => r.json()).then(d => {
      // d.pending_approvals is the DecisionResult[] array from the stats endpoint
      const approvals = d.pending_approvals;
      if (Array.isArray(approvals)) {
        setPending(approvals);
      }
    }).catch(() => {});
  };

  const handleApproval = async (decisionId: string, approved: boolean) => {
    const res = await fetch('/api/approve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision_id: decisionId, approved, reviewer: 'admin' }),
    });
    const data = await res.json();
    if (data.success) {
      setResolved(prev => [data.decision, ...prev]);
      setPending(prev => prev.filter(p => p.id !== decisionId));
    }
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h2>🔔 Human-in-the-Loop Approvals</h2>
          <div className="subtitle">Actions escalated by policy that require human review</div>
        </div>
        {pending.length > 0 && (
          <div className="live-badge" style={{ borderColor: 'var(--escalate)', color: 'var(--escalate)' }}>
            <div className="live-dot" style={{ background: 'var(--escalate)' }} />
            <span>{pending.length} pending</span>
          </div>
        )}
      </div>

      {/* Pending Approvals */}
      {pending.length === 0 && resolved.length === 0 ? (
        <div className="empty-state">
          <div className="icon">✅</div>
          <h3>No Pending Approvals</h3>
          <p>When an agent requests a capability that requires human review (like network access or secret reads), it will appear here for your approval.</p>
        </div>
      ) : (
        <>
          {pending.length > 0 && (
            <div style={{ marginBottom: 24 }}>
              <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 14, color: 'var(--escalate)' }}>
                ⏳ Pending ({pending.length})
              </h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {pending.map(d => (
                  <div key={d.id} className="approval-card">
                    <div className="header">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <span className="decision-badge escalate">⏳ ESCALATED</span>
                        <span className="agent-name">{d.agent_name}</span>
                      </div>
                      <span className="time-text">{new Date(d.timestamp).toLocaleString()}</span>
                    </div>

                    <div className="detail-row">
                      <span className="detail-label">Capability:</span>
                      <span className="capability-tag">
                        {CAPABILITY_ICONS[d.capability]} {d.capability}
                      </span>
                    </div>
                    <div className="detail-row">
                      <span className="detail-label">Action:</span>
                      <span style={{ color: 'var(--text-primary)', fontWeight: 500 }}>{d.action}</span>
                    </div>
                    {d.target && (
                      <div className="detail-row">
                        <span className="detail-label">Target:</span>
                        <span style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: 12, color: 'var(--text-secondary)' }}>{d.target}</span>
                      </div>
                    )}
                    <div className="detail-row">
                      <span className="detail-label">Reason:</span>
                      <span style={{ color: 'var(--escalate)' }}>{d.reason}</span>
                    </div>

                    <div className="actions">
                      <button className="btn btn-allow" onClick={() => handleApproval(d.id, true)}>
                        ✅ Approve
                      </button>
                      <button className="btn btn-deny" onClick={() => handleApproval(d.id, false)}>
                        🚫 Deny
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {resolved.length > 0 && (
            <div>
              <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 14, color: 'var(--text-secondary)' }}>
                Recently Resolved ({resolved.length})
              </h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {resolved.map(d => (
                  <div key={d.id} className="rule-item" style={{ opacity: 0.7 }}>
                    <span className={`decision-badge ${d.approval_status === 'approved' ? 'allow' : 'deny'}`}>
                      {d.approval_status === 'approved' ? '✓ Approved' : '✕ Denied'}
                    </span>
                    <span className="agent-name">{d.agent_name}</span>
                    <span className="capability-tag">{d.capability}</span>
                    <span className="action-text">{d.action}</span>
                    <span className="time-text" style={{ marginLeft: 'auto' }}>
                      by {d.approved_by}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </>
  );
}
