// ============================================================
// GET/POST /api/agents — Agent registry management
// ============================================================

import { NextRequest, NextResponse } from 'next/server';
import { getAgents, registerAgent, updateAgent } from '@/lib/engine';

export async function GET() {
  return NextResponse.json({ agents: getAgents() });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    if (!body.id && !body.agent_id) {
      return NextResponse.json({ error: 'Missing agent id' }, { status: 400 });
    }
    const agent = registerAgent({ ...body, id: body.id || body.agent_id });
    return NextResponse.json({ success: true, agent });
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 400 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    if (!body.id) {
      return NextResponse.json({ error: 'Missing agent id' }, { status: 400 });
    }
    const agent = updateAgent(body.id, body);
    if (!agent) return NextResponse.json({ error: 'Agent not found' }, { status: 404 });
    return NextResponse.json({ success: true, agent });
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 400 });
  }
}
