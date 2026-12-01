import { NextRequest, NextResponse } from 'next/server';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { retryChatDeliveries } from '@/lib/services/projectChatNotifications';

const issuer = 'https://token.actions.githubusercontent.com';
const keys = createRemoteJWKSet(new URL(issuer + '/.well-known/jwks'));
const audience = 'https://made-in-casa-pro.vercel.app/api/internal/chat-notifications';
const workflow = 'TDanyStark/made_in_casa_pro/.github/workflows/chat-notifications.yml@refs/heads/main';

export async function POST(req: NextRequest) {
  const token = req.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  try {
    const { payload } = await jwtVerify(token, keys, { issuer, audience, algorithms: ['RS256'], requiredClaims: ['exp', 'iat'] });
    if (payload.repository_id !== '935737801' || payload.workflow_ref !== workflow ||
        !['schedule', 'workflow_dispatch'].includes(String(payload.event_name))) {
      return NextResponse.json({ error: 'Acceso prohibido' }, { status: 403 });
    }
  } catch {
    return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  }
  const result = await retryChatDeliveries();
  return NextResponse.json(result, { status: result.failed ? 503 : 200 });
}
