import { cookies } from 'next/headers';
import { NextResponse, type NextRequest } from 'next/server';
import { parsePositiveInt32 } from '@/lib/project-images';
import { userCanAccessProject } from '@/lib/queries/projects';
import { PROJECT_VIEW_ROLES } from '@/lib/role-groups';
import { decrypt } from '@/lib/session';
import { validateApiRole, validateHttpMethod } from '@/lib/services/api-auth';

export async function accessProjectImage(request: NextRequest, method: 'GET' | 'POST' | 'PUT', id: string) {
  const check = validateHttpMethod(request, [method]);
  if (!check.isValidMethod) return { response: check.response! };
  const role = await validateApiRole(request, PROJECT_VIEW_ROLES);
  if (!role.isAuthorized) return { response: role.response! };
  const projectId = parsePositiveInt32(id);
  if (projectId === null) return { response: NextResponse.json({ error: 'Proyecto no válido' }, { status: 400 }) };
  const cookie = (await cookies()).get('session')?.value;
  const session = cookie ? await decrypt(cookie) : null;
  if (!session?.id) return { response: NextResponse.json({ error: 'No autorizado' }, { status: 401 }) };
  if (!await userCanAccessProject(projectId, session.id, role.userRole)) {
    return { response: NextResponse.json({ error: 'No tienes acceso a este proyecto' }, { status: 403 }) };
  }
  return { projectId, userId: session.id, userRole: role.userRole };
}
