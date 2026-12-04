import { NextResponse, type NextRequest } from 'next/server';
import { ProjectImageInputError, projectImageDescriptor } from '@/lib/project-images';
import { accessProjectImage } from '@/lib/services/projectImages';
import { appendProjectImageUpload, startProjectImageUpload } from '@/lib/services/projectImageUploads';

type Params = { params: Promise<{ id: string }> };

async function upload(request: NextRequest, { params }: Params, method: 'POST' | 'PUT') {
  const access = await accessProjectImage(request, method, (await params).id);
  if (access.response) return access.response;
  try {
    const headers = { 'Cache-Control': 'private, no-store' };
    if (method === 'POST') {
      const uploadToken = await startProjectImageUpload(request, access);
      return NextResponse.json({ uploadToken }, { status: 201, headers });
    }
    const id = await appendProjectImageUpload(request, access);
    return id === null
      ? new NextResponse(null, { status: 202, headers })
      : NextResponse.json(projectImageDescriptor(access.projectId, id), { status: 201, headers });
  } catch (cause) {
    if (cause instanceof ProjectImageInputError) {
      return NextResponse.json({ error: cause.message }, { status: cause.status });
    }
    throw cause;
  }
}

export const POST = (request: NextRequest, ctx: Params) => upload(request, ctx, 'POST');
export const PUT = (request: NextRequest, ctx: Params) => upload(request, ctx, 'PUT');
