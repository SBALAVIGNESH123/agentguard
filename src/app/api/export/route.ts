// ============================================================
// GET /api/export — Export decisions as CSV or JSON
// ============================================================

import { NextRequest, NextResponse } from 'next/server';
import { getAuditLog } from '@/lib/engine';

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const format = url.searchParams.get('format') || 'json';
  const limit = parseInt(url.searchParams.get('limit') || '1000');

  const entries = getAuditLog({ limit });

  if (format === 'csv') {
    const headers = ['id', 'timestamp', 'agent_id', 'agent_name', 'decision', 'capability', 'action', 'target', 'rule_matched', 'policy_matched', 'reason', 'severity', 'latency_ns', 'approval_status', 'approved_by'];
    const rows = entries.map(e =>
      headers.map(h => {
        const val = e[h as keyof typeof e];
        if (val === undefined || val === null) return '';
        const str = String(val);
        return str.includes(',') || str.includes('"') ? `"${str.replace(/"/g, '""')}"` : str;
      }).join(',')
    );
    const csv = [headers.join(','), ...rows].join('\n');

    return new Response(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="agentguard-decisions-${new Date().toISOString().slice(0, 10)}.csv"`,
      },
    });
  }

  return NextResponse.json({
    exported_at: new Date().toISOString(),
    total: entries.length,
    entries,
  });
}
