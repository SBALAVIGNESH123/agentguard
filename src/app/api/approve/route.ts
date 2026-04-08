// ============================================================
// POST /api/approve — Human-in-the-loop approval
// Production-grade: dashboard auth required
// ============================================================

import { NextRequest, NextResponse } from 'next/server';
import { approveDecision } from '@/lib/engine';
import { validateDashboardAccess } from '@/lib/middleware';

export async function POST(req: NextRequest) {
  try {
    // Dashboard auth — only authenticated users can approve actions
    if (!validateDashboardAccess(req)) {
      return NextResponse.json(
        { error: 'Unauthorized', message: 'Dashboard access required. Set DASHBOARD_KEY env var.' },
        { status: 401 }
      );
    }

    const body = await req.json();
    const { decision_id, approved, reviewer } = body;

    if (!decision_id || approved === undefined) {
      return NextResponse.json(
        { error: 'Missing required fields: decision_id, approved' },
        { status: 400 }
      );
    }

    if (typeof decision_id !== 'string' || decision_id.length > 256) {
      return NextResponse.json(
        { error: 'Invalid decision_id' },
        { status: 400 }
      );
    }

    const result = approveDecision(
      decision_id,
      Boolean(approved),
      typeof reviewer === 'string' ? reviewer.slice(0, 128) : 'admin'
    );

    if (!result) {
      return NextResponse.json(
        { error: 'Decision not found or already resolved' },
        { status: 404 }
      );
    }

    return NextResponse.json({ success: true, decision: result });
  } catch (error) {
    return NextResponse.json(
      { error: 'Invalid request', details: String(error) },
      { status: 400 }
    );
  }
}
