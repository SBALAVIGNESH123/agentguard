// ============================================================
// POST /api/decide — Core policy evaluation endpoint
// Production-grade: rate limiting, API key auth, idempotency
// ============================================================

import { NextRequest, NextResponse } from 'next/server';
import { evaluate } from '@/lib/engine';
import { checkRateLimit, validateApiKey, checkIdempotency, storeIdempotency, logRequest } from '@/lib/middleware';
import type { DecideRequest } from '@/lib/types';

export async function POST(req: NextRequest) {
  const startTime = performance.now();
  let agentId = '(unknown)';

  try {
    // API Key validation
    if (!validateApiKey(req)) {
      return NextResponse.json(
        { error: 'Unauthorized', message: 'Invalid or missing API key. Set X-API-Key header.' },
        { status: 401 }
      );
    }

    const body = await req.json() as DecideRequest;

    // Validate required fields
    if (!body.agent_id || !body.action || !body.capability) {
      return NextResponse.json(
        { error: 'Bad Request', message: 'Missing required fields: agent_id, action, capability' },
        { status: 400 }
      );
    }

    // Track agent for error logging
    agentId = body.agent_id;

    // Input length validation — prevent DoS via oversized payloads
    const MAX_FIELD = 4096;
    if (body.agent_id.length > 256 || body.action.length > MAX_FIELD || (body.target && body.target.length > MAX_FIELD)) {
      return NextResponse.json(
        { error: 'Bad Request', message: 'Field exceeds maximum length (agent_id: 256, action/target: 4096)' },
        { status: 400 }
      );
    }

    // Rate limiting
    const rateLimit = checkRateLimit(body.agent_id);
    if (!rateLimit.allowed) {
      const res = NextResponse.json(
        { error: 'Rate Limited', message: `Agent ${body.agent_id} exceeded 300 requests/min. Retry after ${Math.ceil(rateLimit.resetIn / 1000)}s.` },
        { status: 429 }
      );
      res.headers.set('X-RateLimit-Limit', '300');
      res.headers.set('X-RateLimit-Remaining', '0');
      res.headers.set('X-RateLimit-Reset', String(Math.ceil(rateLimit.resetIn / 1000)));
      res.headers.set('Retry-After', String(Math.ceil(rateLimit.resetIn / 1000)));
      return res;
    }

    // Idempotency
    const idempotencyKey = req.headers.get('idempotency-key');
    const cached = checkIdempotency(idempotencyKey);
    if (cached) {
      const res = NextResponse.json(cached);
      res.headers.set('X-Idempotency-Replayed', 'true');
      return res;
    }

    // Evaluate
    const result = evaluate(body);

    const response = {
      success: true,
      decision: result,
    };

    // Cache for idempotency
    storeIdempotency(idempotencyKey, response);

    const latency = performance.now() - startTime;
    logRequest({
      timestamp: new Date().toISOString(),
      method: 'POST',
      path: '/api/decide',
      agent_id: body.agent_id,
      status: 200,
      latency_ms: +latency.toFixed(2),
    });

    const res = NextResponse.json(response);
    res.headers.set('X-RateLimit-Limit', '300');
    res.headers.set('X-RateLimit-Remaining', String(rateLimit.remaining));
    res.headers.set('X-Decision-Id', result.id);
    res.headers.set('X-Decision-Latency-Ns', String(result.latency_ns));
    return res;
  } catch (error) {
    const latency = performance.now() - startTime;
    logRequest({
      timestamp: new Date().toISOString(),
      method: 'POST',
      path: '/api/decide',
      agent_id: agentId,
      status: 400,
      latency_ms: +latency.toFixed(2),
    });

    return NextResponse.json(
      { error: 'Bad Request', message: String(error) },
      { status: 400 }
    );
  }
}

// Also support GET for health probing
export async function GET() {
  return NextResponse.json({
    endpoint: 'POST /api/decide',
    description: 'Submit an agent action for policy evaluation',
    required_fields: ['agent_id', 'action', 'capability'],
    optional_fields: ['target', 'context'],
    rate_limit: '300 requests/minute per agent',
    authentication: process.env.API_KEY ? 'API key required (X-API-Key header)' : 'Open access (no API key configured)',
  });
}
