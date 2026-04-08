// ============================================================================
// GET /api/audit-trail — Enterprise audit trail for admin actions
// Returns audit records with filters for compliance reporting.
// ============================================================================

import { NextRequest, NextResponse } from 'next/server';
import { getAuditTrail, getAuditStats } from '@/lib/audit';
import { validateDashboardAccess } from '@/lib/middleware';

export async function GET(req: NextRequest) {
  // Dashboard auth — audit trail requires authentication
  if (!validateDashboardAccess(req)) {
    return NextResponse.json(
      { error: 'Unauthorized — dashboard access required' },
      { status: 401 }
    );
  }

  const url = new URL(req.url);
  const user_id = url.searchParams.get('user_id') || undefined;
  const action = url.searchParams.get('action') || undefined;
  const resource = url.searchParams.get('resource') || undefined;
  const limit = parseInt(url.searchParams.get('limit') || '100');

  const entries = getAuditTrail({ user_id, action, resource, limit });
  const stats = getAuditStats();

  return NextResponse.json({
    entries,
    stats,
    total: entries.length,
  });
}
