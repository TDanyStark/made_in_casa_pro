import { isProjectImageUrl } from '@/lib/project-image-files';
import type { ProjectImage } from '@/lib/project-images';
import { fetchApi } from './apiService';

const CHUNK_BYTES = 2 * 1024 * 1024; // Eight 256 KiB units
const UPLOAD_ERROR = 'No se pudo adjuntar la imagen';

export async function uploadProjectImage(
  projectId: number, purpose: 'notes' | 'chat', file: File,
): Promise<ProjectImage> {
  const endpoint = `projects/${projectId}/images`;
  const { type: mimeType, size } = file;
  const started = await fetchApi<{ uploadToken: string }>(endpoint, {
    method: 'POST', mode: 'same-origin', body: { purpose, mimeType, size },
  });
  const token = started.data?.uploadToken;
  if (started.status !== 201 || typeof token !== 'string' || !token) {
    throw new Error(started.error ?? UPLOAD_ERROR);
  }

  for (let start = 0; start < size; start += CHUNK_BYTES) {
    const end = Math.min(start + CHUNK_BYTES, size);
    const received = await fetchApi<ProjectImage>(endpoint, {
      method: 'PUT', mode: 'same-origin', body: file.slice(start, end, mimeType),
      headers: {
        'Content-Range': `bytes ${start}-${end - 1}/${size}`,
        'X-Upload-Token': token,
        'Content-Type': mimeType,
      },
    });
    const final = end === size;
    if (received.status !== (final ? 201 : 202)) throw new Error(received.error ?? UPLOAD_ERROR);
    if (final) {
      const image = received.data;
      if (image && typeof image.id === 'number' && isProjectImageUrl(image.url, projectId) && image.url.endsWith(`/${image.id}`)) {
        return image;
      }
      break;
    }
  }
  throw new Error(UPLOAD_ERROR);
}
