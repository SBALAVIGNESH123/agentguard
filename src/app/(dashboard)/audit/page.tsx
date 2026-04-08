'use client';

import { useEffect, useState } from 'react';
import type { AuditEntry, Decision, Capability } from '@/lib/types';
import { CAPABILITY_ICONS, ALL_CAPABILITIES } from '@/lib/types';

export default function AuditPage() {
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [filterDecision, setFilterDecision] = useState<string>('');
  const [filterCapability, setFilterCapability] = useState<string>('');

  useEffect(() => {
    fetchAudit();
    const interval = setInterval(fetchAudit, 5000);
    return () => clearInterval(interval);
  }, [filterDecision, filterCapability]);

  const fetchAudit = () => {
    const params = new URLSearchParams();
    if (filterDecision) params.set('decision', filterDecision);
    if (filterCapability) params.set('capability', filterCapability);
    params.set('limit', '200');
    fetch(`/api/audit?${params}`).then(r => r.json()).then(d => setEntries(d.entries || [])).catch(() => {});
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h2>Audit Log</h2>
          <div className="subtitle">Complete decision history for compliance and analysis</div>
        </div>
        <div className="live-badge">{entries.length} entries</div>
      </div>

      {/* Filters */}
      <div style={{ display: 'flex', gap: 12, marginBottom: 20, flexWrap: 'wrap' }}>
        <select
          style={{ padding: '8px 12px', borderRadius: 8, background: 'var(--bg-card)', border: '1px solid var(--border)', color: 'var(--text-primary)', fontSize: 13 }}
          value={filterDecision}
          onChange={e => setFilterDecision(e.target.value)}
        >
          <option value="">All Decisions</option>
          <option value="allow">✅ Allow</option>
          <option value="deny">🚫 Deny</option>
          <option value="escalate">⏳ Escalate</option>
        </select>

        <select
          style={{ padding: '8px 12px', borderRadius: 8, background: 'var(--bg-card)', border: '1px solid var(--border)', color: 'var(--text-primary)', fontSize: 13 }}
          value={filterCapability}
          onChange={e => setFilterCapability(e.target.value)}
        >
          <option value="">All Capabilities</option>
          {ALL_CAPABILITIES.map(cap => (
            <option key={cap} value={cap}>{CAPABILITY_ICONS[cap]} {cap}</option>
          ))}
        </select>

        {(filterDecision || filterCapability) && (
          <button
            className="btn btn-ghost"
            onClick={() => { setFilterDecision(''); setFilterCapability(''); }}
          >
            Clear Filters
          </button>
        )}
      </div>

      {/* Audit Table */}
      <div className="decision-feed">
        <div className="feed-header">
          <h3>📊 Decision History</h3>
        </div>

        <div className="decision-row" style={{ fontWeight: 700, fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', animation: 'none' }}>
          <div>Decision</div>
          <div>Capability</div>
          <div>Action</div>
          <div>Agent</div>
          <div>Rule</div>
          <div>Latency</div>
        </div>

        {entries.length === 0 ? (
          <div className="empty-state">
            <div className="icon">📊</div>
            <h3>No Audit Entries</h3>
            <p>Decision history will appear here as agents interact with the system.</p>
          </div>
        ) : (
          entries.map(entry => (
            <div key={entry.id} className="decision-row">
              <div>
                <span className={`decision-badge ${entry.decision}`}>
                  {entry.decision === 'allow' ? '✓' : entry.decision === 'deny' ? '✕' : '?'} {entry.decision}
                </span>
              </div>
              <div>
                <span className="capability-tag">
                  {CAPABILITY_ICONS[entry.capability]} {entry.capability.replace('_', ' ')}
                </span>
              </div>
              <div className="action-text" title={entry.action}>
                {entry.target ? `${entry.action} → ${entry.target}` : entry.action}
              </div>
              <div className="agent-name">{entry.agent_name}</div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', fontFamily: 'JetBrains Mono, monospace' }}>
                {entry.rule_matched || '—'}
              </div>
              <div className="time-text">
                {(entry.latency_ns / 1_000_000).toFixed(2)}ms
              </div>
            </div>
          ))
        )}
      </div>
    </>
  );
}
