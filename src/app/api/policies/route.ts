// ============================================================
// GET/POST /api/policies — Policy management
// Production-grade: POST requires dashboard auth
// ============================================================

import { NextRequest, NextResponse } from 'next/server';
import { getPolicies, addPolicy, addPolicyFromJSON, togglePolicy } from '@/lib/engine';
import { validateDashboardAccess } from '@/lib/middleware';

export async function GET() {
  return NextResponse.json({ policies: getPolicies() });
}

export async function POST(req: NextRequest) {
  try {
    // Dashboard auth — only authenticated users can modify policies
    if (!validateDashboardAccess(req)) {
      return NextResponse.json(
        { error: 'Unauthorized', message: 'Dashboard access required to modify policies.' },
        { status: 401 }
      );
    }

    const contentType = req.headers.get('content-type') || '';
    
    if (contentType.includes('text/yaml') || contentType.includes('text/plain')) {
      const yamlStr = await req.text();
      if (yamlStr.length > 65_536) {
        return NextResponse.json({ error: 'Policy YAML too large (max 64KB)' }, { status: 400 });
      }
      const policy = addPolicy(yamlStr);
      if (!policy) return NextResponse.json({ error: 'Invalid YAML' }, { status: 400 });
      return NextResponse.json({ success: true, policy });
    }

    const body = await req.json();
    
    // Toggle endpoint
    if (body.toggle !== undefined && body.id) {
      const policy = togglePolicy(body.id, body.toggle);
      if (!policy) return NextResponse.json({ error: 'Policy not found' }, { status: 404 });
      return NextResponse.json({ success: true, policy });
    }
    
    const policy = addPolicyFromJSON(body);
    return NextResponse.json({ success: true, policy });
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 400 });
  }
}
