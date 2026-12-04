import { NextResponse, type NextRequest } from 'next/server';
import { parsePositiveInt32 } from '@/lib/project-images';
import { getProjectImage } from '@/lib/queries/projectImages';
import { accessProjectImage } from '@/lib/services/projectImages';
import { getProjectImageDrive } from '@/lib/services/googleDrive';

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string; imageId: string }> }) {
  const { id, imageId } = await params;
  const access = await accessProjectImage(request, 'GET', id);
  if (access.response) return access.response;
  const imageNumber = parsePositiveInt32(imageId);
  if (imageNumber === null) {
    return NextResponse.json({ error: 'Imagen no válida' }, { status: 400 });
  }
  const image = await getProjectImage(access.projectId, imageNumber, access.userId);
  if (!image) return NextResponse.json({ error: 'Imagen no encontrada' }, { status: 404 });
  try {
    const stream = await (await getProjectImageDrive()).download(image.drive_file_id);
    return new NextResponse(stream, { headers: {
      'Content-Type': image.mime_type,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store',
    } });
  } catch {
    return NextResponse.json({ error: 'No se pudo descargar la imagen de Google Drive' }, { status: 502 });
  }
}
