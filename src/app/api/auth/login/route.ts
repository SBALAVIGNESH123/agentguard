// ============================================================================
// POST /api/auth/login — Enterprise session authentication
// Returns JWT-like session token with role, login lockout protection.
// ============================================================================

import { NextRequest, NextResponse } from 'next/server';
import { validateCredentials, type UserRole } from '@/lib/rbac';
import { stateStore } from '@/lib/state-store';
import { recordAudit } from '@/lib/audit';
import { logger } from '@/lib/logger';

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 minutes

async function isLockedOut(email: string): Promise<boolean> {
  const entry = await stateStore.get<{ attempts: number; lockedUntil: number }>(`lockout:${email.toLowerCase()}`);
  if (!entry) return false;
  if (entry.lockedUntil > Date.now()) return true;
  await stateStore.delete(`lockout:${email.toLowerCase()}`);
  return false;
}

async function recordFailedAttempt(email: string): Promise<void> {
  const key = `lockout:${email.toLowerCase()}`;
  const entry = (await stateStore.get<{ attempts: number; lockedUntil: number }>(key)) || { attempts: 0, lockedUntil: 0 };
  entry.attempts++;
  if (entry.attempts >= MAX_FAILED_ATTEMPTS) {
    entry.lockedUntil = Date.now() + LOCKOUT_DURATION_MS;
    logger.warn('Login lockout activated', { email: email.toLowerCase(), durationMs: LOCKOUT_DURATION_MS });
  }
  await stateStore.set(key, entry, LOCKOUT_DURATION_MS);
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { email, password } = body;

    if (!email || !password) {
      return NextResponse.json(
        { success: false, error: 'Email and password are required' },
        { status: 400 }
      );
    }

    // Check lockout
    if (await isLockedOut(email)) {
      recordAudit({
        user_id: 'unknown',
        user_email: email,
        user_role: 'unknown',
        action: 'auth.login_locked',
        resource: 'session',
        details: 'Login attempt during lockout period',
        ip_address: req.headers.get('x-forwarded-for') || 'unknown',
        user_agent: req.headers.get('user-agent') || 'unknown',
      });
      return NextResponse.json(
        { success: false, error: 'Account temporarily locked. Try again in 15 minutes.' },
        { status: 429 }
      );
    }

    const user = validateCredentials(email, password);

    if (!user) {
      await recordFailedAttempt(email);
      recordAudit({
        user_id: 'unknown',
        user_email: email,
        user_role: 'unknown',
        action: 'auth.login_failed',
        resource: 'session',
        details: 'Invalid credentials',
        ip_address: req.headers.get('x-forwarded-for') || 'unknown',
        user_agent: req.headers.get('user-agent') || 'unknown',
      });
      return NextResponse.json(
        { success: false, error: 'Invalid email or password' },
        { status: 401 }
      );
    }

    // Success — clear lockout
    await stateStore.delete(`lockout:${email.toLowerCase()}`);

    // Generate session token
    const sessionToken = `ag_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 14)}`;
    const session = {
      user_id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      created_at: Date.now(),
    };

    // Store session (4h TTL)
    await stateStore.set(`session:${sessionToken}`, session, 4 * 60 * 60 * 1000);

    recordAudit({
      user_id: user.id,
      user_email: user.email,
      user_role: user.role,
      action: 'auth.login_success',
      resource: 'session',
      details: `User ${user.name} authenticated successfully`,
      ip_address: req.headers.get('x-forwarded-for') || 'unknown',
      user_agent: req.headers.get('user-agent') || 'unknown',
    });

    logger.info('Login successful', { userId: user.id, email: user.email, role: user.role });

    // Set session cookie
    const response = NextResponse.json({
      success: true,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
      },
      token: sessionToken,
    });

    response.cookies.set('agentguard-session', sessionToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 4 * 60 * 60, // 4 hours
      path: '/',
    });

    return response;
  } catch (error) {
    logger.error('Login error', { error: error instanceof Error ? error.message : String(error) });
    return NextResponse.json(
      { success: false, error: 'Internal server error' },
      { status: 500 }
    );
  }
}
