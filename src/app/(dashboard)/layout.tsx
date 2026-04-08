'use client';

import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { useEffect, useState, useCallback } from 'react';
import {
  Zap, Bot, FileText, Bell, BarChart3, Settings,
  ChevronLeft, ChevronRight, Shield, Wifi, WifiOff,
} from 'lucide-react';

const NAV_ITEMS = [
  { href: '/', icon: Zap, label: 'Live Feed' },
  { href: '/agents', icon: Bot, label: 'Agents' },
  { href: '/policies', icon: FileText, label: 'Policies' },
  { href: '/approvals', icon: Bell, label: 'Approvals', showBadge: true },
  { href: '/audit', icon: BarChart3, label: 'Audit Log' },
  { href: '/settings', icon: Settings, label: 'Settings' },
];

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [pendingCount, setPendingCount] = useState(0);
  const [collapsed, setCollapsed] = useState(false);
  const [serverStatus, setServerStatus] = useState<'connected' | 'disconnected' | 'checking'>('checking');

  const checkHealth = useCallback(async () => {
    try {
      const res = await fetch('/api/health');
      setServerStatus(res.ok ? 'connected' : 'disconnected');
    } catch {
      setServerStatus('disconnected');
    }
  }, []);

  useEffect(() => {
    const fetchPending = async () => {
      try {
        const res = await fetch('/api/stats');
        const data = await res.json();
        setPendingCount(data.stats?.pending_approvals || 0);
      } catch { /* ignore */ }
    };
    fetchPending();
    checkHealth();
    const interval = setInterval(fetchPending, 3000);
    const healthInterval = setInterval(checkHealth, 10000);
    return () => { clearInterval(interval); clearInterval(healthInterval); };
  }, [checkHealth]);

  return (
    <div>
      <aside className={`sidebar ${collapsed ? 'collapsed' : ''}`} style={{ width: collapsed ? 64 : undefined }}>
        {/* Brand */}
        <div className="sidebar-logo">
          <div className="logo-icon">
            <Shield size={18} style={{ color: 'white' }} />
          </div>
          {!collapsed && (
            <div style={{ overflow: 'hidden' }}>
              <h1>AgentGuard</h1>
              <div style={{ fontSize: '9px', color: 'var(--text-muted)', fontWeight: 600, letterSpacing: '1.5px', textTransform: 'uppercase' as const, fontFamily: 'JetBrains Mono, monospace' }}>
                Enterprise
              </div>
            </div>
          )}
        </div>

        {/* Navigation */}
        <nav className="sidebar-nav">
          {NAV_ITEMS.map(item => {
            const isActive = item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`nav-item ${isActive ? 'active' : ''}`}
                title={collapsed ? item.label : undefined}
              >
                <Icon size={18} style={{ flexShrink: 0 }} />
                {!collapsed && <span>{item.label}</span>}
                {!collapsed && item.showBadge && pendingCount > 0 && (
                  <span className="badge">{pendingCount}</span>
                )}
                {isActive && !collapsed && (
                  <div style={{
                    marginLeft: 'auto',
                    width: 6, height: 6,
                    borderRadius: '50%',
                    background: 'var(--accent)',
                    boxShadow: '0 0 8px var(--accent)',
                  }} />
                )}
              </Link>
            );
          })}
        </nav>

        {/* Collapse toggle */}
        <div style={{ padding: '8px 10px', borderTop: '1px solid var(--border-subtle)' }}>
          <button onClick={() => setCollapsed(!collapsed)} className="nav-item" style={{ justifyContent: collapsed ? 'center' : undefined }}>
            {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
            {!collapsed && <span style={{ fontSize: 12 }}>Collapse</span>}
          </button>
        </div>

        {/* Connection indicator */}
        {!collapsed && (
          <div className="sidebar-footer">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              {serverStatus === 'connected' ? (
                <>
                  <span className="live-dot" style={{ width: 8, height: 8 }} />
                  <span style={{ fontSize: 10, color: 'var(--allow)', fontFamily: 'JetBrains Mono, monospace' }}>Connected</span>
                </>
              ) : serverStatus === 'disconnected' ? (
                <>
                  <WifiOff size={10} style={{ color: 'var(--deny)' }} />
                  <span style={{ fontSize: 10, color: 'var(--deny)', fontFamily: 'JetBrains Mono, monospace' }}>Disconnected</span>
                </>
              ) : (
                <>
                  <Wifi size={10} style={{ color: 'var(--text-muted)', animation: 'pulse 1.5s ease-in-out infinite' }} />
                  <span style={{ fontSize: 10, color: 'var(--text-muted)', fontFamily: 'JetBrains Mono, monospace' }}>Checking…</span>
                </>
              )}
            </div>
            <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>
              AgentGuard v1.0 · Enterprise
            </div>
          </div>
        )}
      </aside>

      <main className="main-content" style={{ marginLeft: collapsed ? 64 : undefined }}>
        {children}
      </main>
    </div>
  );
}
