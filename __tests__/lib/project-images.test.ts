/** @jest-environment node */
import sharp from 'sharp';
import { validateProjectImage } from '@/lib/project-images';

const invalidImage = { status: 400, message: 'Adjunta una imagen PNG, JPEG o WebP válida' };
const makeImage = (size = 16) => sharp({ create: { width: size, height: size, channels: 3, background: 'black' } });

it.each(['png', 'jpeg', 'webp'] as const)('accepts a decodable %s and preserves its bytes', async format => {
  const bytes = await makeImage().toFormat(format).toBuffer();
  const mimeType = `image/${format}`;
  await expect(validateProjectImage(bytes, mimeType)).resolves.toEqual({ mimeType, bytes });
});

it.each([
  ['image/png', Buffer.from('89504e470d0a1a0a', 'hex')],
  ['image/jpeg', Buffer.from('ffd8ffe0', 'hex')],
  ['image/webp', Buffer.concat([Buffer.from('RIFF'), Buffer.from([10, 0, 0, 0]), Buffer.from('WEBPVP8 '), Buffer.alloc(2)])],
  ['image/png', Buffer.alloc(0)],
  ['image/svg+xml', Buffer.from('<svg/>')],
] as const)('rejects incomplete or unsupported image data (%#)', async (type, bytes) => {
  await expect(validateProjectImage(bytes, type)).rejects.toMatchObject(invalidImage);
});

it('rejects a decoded format that does not match the claimed MIME type', async () => {
  const bytes = await makeImage().png().toBuffer();
  await expect(validateProjectImage(bytes, 'image/jpeg')).rejects.toMatchObject(invalidImage);
});

it('rejects truncated PNG pixel data even when the metadata is readable', async () => {
  const bytes = await makeImage().png().toBuffer();
  const truncated = bytes.subarray(0, bytes.indexOf('IDAT') + 6);
  await expect(sharp(truncated).metadata()).resolves.toMatchObject({ width: 16, height: 16 });
  await expect(validateProjectImage(truncated, 'image/png')).rejects.toMatchObject(invalidImage);
});

it.each([4096, 4097])('enforces the 16,777,216 pixel cap for a %i-square PNG', async dimension => {
  const bytes = await makeImage(dimension).png().toBuffer();
  const result = validateProjectImage(bytes, 'image/png');
  if (dimension === 4096) await expect(result).resolves.toEqual({ mimeType: 'image/png', bytes });
  else await expect(result).rejects.toMatchObject(invalidImage);
});
