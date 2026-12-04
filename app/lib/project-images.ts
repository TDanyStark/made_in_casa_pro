export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_IMAGE_PIXELS = 4096 * 4096;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
export const imageSizeError = 'Las imágenes no pueden superar 10 MiB cada una';
export const invalidProjectImage = 'Adjunta una imagen PNG, JPEG o WebP válida';
export const rasterMimes = ['image/png', 'image/jpeg', 'image/webp'] as const;
export type RasterMime = typeof rasterMimes[number];
export type ProjectImagePurpose = 'notes' | 'chat';
export type ProjectImage = { id: number; url: string };

export class ProjectImageInputError extends Error {
  constructor(message: string, readonly status: 400 | 403 | 404 | 409 | 413 | 502 | 503 = 400) {
    super(message);
  }
}

export function projectImageDescriptor(projectId: number, id: number): ProjectImage {
  return { id, url: `/api/projects/${projectId}/images/${id}` };
}

export function parsePositiveInt32(value: string) {
  return /^[1-9]\d*$/.test(value) && Number(value) <= 2_147_483_647 ? Number(value) : null;
}

export function boundedBody(body: ReadableStream<Uint8Array> | null, limit: number, overflow: ProjectImageInputError) {
  let received = 0;
  return new Response(body?.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      received += chunk.byteLength;
      if (received > limit) throw overflow;
      controller.enqueue(chunk);
    },
  })));
}

export function boundedRequestBody(request: Request, limit: number, message: string) {
  const overflow = new ProjectImageInputError(message, 413);
  if (Number(request.headers.get('content-length')) > limit) throw overflow;
  return boundedBody(request.body, limit, overflow);
}

function rasterMime(header: Buffer): RasterMime | undefined {
  if (header.subarray(0, 8).equals(PNG_SIGNATURE)) return 'image/png';
  if (header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff) return 'image/jpeg';
  if (header.toString('latin1', 0, 4) === 'RIFF' && header.toString('latin1', 8, 12) === 'WEBP' &&
      ['VP8 ', 'VP8L', 'VP8X'].includes(header.toString('latin1', 12, 16))) return 'image/webp';
}

export async function validateProjectImage(bytes: Buffer, claimedMimeType: string) {
  if (bytes.byteLength > MAX_IMAGE_BYTES) throw new ProjectImageInputError(imageSizeError, 413);
  const mimeType = rasterMime(bytes);
  if (mimeType && claimedMimeType === mimeType) {
    const { default: sharp } = await import('sharp');
    try {
      // Read the raster, not just its metadata, without returning a pixel buffer.
      await sharp(bytes, {
        failOn: 'warning',
        limitInputPixels: MAX_IMAGE_PIXELS,
        animated: mimeType === 'image/webp',
      }).stats();
      return { mimeType, bytes };
    } catch {
      // Report corrupt and oversized rasters as invalid images, not decoder errors.
    }
  }
  throw new ProjectImageInputError(invalidProjectImage);
}
