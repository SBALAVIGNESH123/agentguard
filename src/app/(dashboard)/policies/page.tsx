'use client';

import { useEffect, useState } from 'react';
import type { Policy } from '@/lib/types';

export default function PoliciesPage() {
  const [policies, setPolicies] = useState<Policy[]>([]);

  useEffect(() => {
    fetchPolicies();
  }, []);

  const fetchPolicies = () => {
    fetch('/api/policies').then(r => r.json()).then(d => setPolicies(d.policies || [])).catch(() => {});
  };

  const togglePolicy = async (id: string, enabled: boolean) => {
    await fetch('/api/policies', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, toggle: enabled }),
    });
    fetchPolicies();
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h2>Policy Management</h2>
          <div className="subtitle">Define and manage permission rules for your agents</div>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <div className="live-badge">
            {policies.filter(p => p.enabled).length} active policies
          </div>
        </div>
      </div>

      {policies.length === 0 ? (
        <div className="empty-state">
          <div className="icon">📋</div>
          <h3>No Policies</h3>
          <p>Create your first policy to start governing agent behavior.</p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {policies.map(policy => (
            <div key={policy.id} className="policy-card">
              <div className="policy-card-header">
                <div>
                  <h4 style={{ fontSize: 16, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
                    📋 {policy.name}
                    <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 500 }}>v{policy.version}</span>
                  </h4>
                  <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 4 }}>{policy.description}</div>
                </div>
                <button
                  className={`toggle ${policy.enabled ? 'active' : ''}`}
                  onClick={() => togglePolicy(policy.id, !policy.enabled)}
                />
              </div>

              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 12 }}>
                {policy.rules.length} rules • Last updated: {new Date(policy.updated_at).toLocaleDateString()}
              </div>

              <div className="rules-list">
                {policy.rules.map((rule, i) => (
                  <div key={i} className="rule-item">
                    <span className={`decision-badge ${rule.decision}`} style={{ minWidth: 80, justifyContent: 'center' }}>
                      {rule.decision === 'allow' ? '✓' : rule.decision === 'deny' ? '✕' : '?'} {rule.decision}
                    </span>
                    <span className="rule-name">{rule.name}</span>
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                      {rule.capabilities.map(cap => (
                        <span key={cap} className="capability-tag" style={{ fontSize: 10 }}>{cap}</span>
                      ))}
                    </div>
                    {rule.severity && (
                      <span className={`severity-badge ${rule.severity}`}>{rule.severity}</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
