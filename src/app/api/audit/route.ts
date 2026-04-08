// ============================================================
// GET /api/audit — Decision history
// ============================================================

import { NextRequest, NextResponse } from 'next/server';
import { getAuditLog } from '@/lib/engine';
import type { Decision, Capability } from '@/lib/types';

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const agent_id = url.searchParams.get('agent_id') || undefined;
  const decision = url.searchParams.get('decision') as Decision | undefined;
  const capability = url.searchParams.get('capability') as Capability | undefined;
  const limit = parseInt(url.searchParams.get('limit') || '100');

  const entries = getAuditLog({ agent_id, decision, capability, limit });
  return NextResponse.json({ entries, total: entries.length });
}
