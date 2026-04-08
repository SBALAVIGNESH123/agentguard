// ============================================================
// GET /api/stats — Dashboard statistics
// ============================================================

import { NextResponse } from 'next/server';
import { getStats, getPendingApprovals } from '@/lib/engine';

export async function GET() {
  return NextResponse.json({
    stats: getStats(),
    pending_approvals: getPendingApprovals(),
  });
}
