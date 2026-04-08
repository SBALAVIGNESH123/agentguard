// ============================================================================
// GET /api/auth/session — Check current session
// POST /api/auth/logout — Destroy session
// ============================================================================

import { NextRequest, NextResponse } from 'next/server';
import { stateStore } from '@/lib/state-store';
import { recordAudit } from '@/lib/audit';
import { logger } from '@/lib/logger';
import type { UserRole } from '@/lib/rbac';

interface SessionData {
  user_id: string;
  email: string;
  name: string;
  role: UserRole;
  created_at: number;
}

async function getSession(req: NextRequest): Promise<SessionData | null> {
  const token = req.cookies.get('agentguard-session')?.value
    || req.headers.get('authorization')?.replace('Bearer ', '');
  if (!token) return null;
  return stateStore.get<SessionData>(`session:${token}`);
}

export async function GET(req: NextRequest) {
  const session = await getSession(req);
  if (!session) {
    return NextResponse.json({ authenticated: false }, { status: 401 });
  }
  return NextResponse.json({
    authenticated: true,
    user: {
      id: session.user_id,
      email: session.email,
      name: session.name,
      role: session.role,
    },
  });
}

export async function POST(req: NextRequest) {
  const token = req.cookies.get('agentguard-session')?.value
    || req.headers.get('authorization')?.replace('Bearer ', '');

  if (token) {
    const session = await stateStore.get<SessionData>(`session:${token}`);
    if (session) {
      recordAudit({
        user_id: session.user_id,
        user_email: session.email,
        user_role: session.role,
        action: 'auth.logout',
        resource: 'session',
        details: 'User logged out',
        ip_address: req.headers.get('x-forwarded-for') || 'unknown',
        user_agent: req.headers.get('user-agent') || 'unknown',
      });
    }
    await stateStore.delete(`session:${token}`);
  }

  const response = NextResponse.json({ success: true });
  response.cookies.delete('agentguard-session');
  return response;
}
