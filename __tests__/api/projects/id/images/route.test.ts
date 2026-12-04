/** @jest-environment node */
jest.mock('next/headers', () => ({ cookies: jest.fn() }));
jest.mock('@/lib/session', () => ({ decrypt: jest.fn() }));
jest.mock('@/lib/queries/userEmailConnections', () => ({ isGmailConnectionRequired: () => false }));
jest.mock('@/lib/queries/projects', () => ({ userCanAccessProject: jest.fn(), getProjectById: jest.fn() }));
jest.mock('@/lib/db', () => ({ db: { execute: jest.fn(), transaction: jest.fn() } }));
jest.mock('@/lib/services/googleDrive', () => ({ getProjectImageDrive: jest.fn() }));

import { cookies } from 'next/headers';
import { NextRequest } from 'next/server';
import sharp from 'sharp';
import * as images from '@/api/projects/[id]/images/route';
import { GET } from '@/api/projects/[id]/images/[imageId]/route';
import { db } from '@/lib/db';
import { UserRole } from '@/lib/definitions';
import { getProjectById, userCanAccessProject } from '@/lib/queries/projects';
import { decrypt } from '@/lib/session';
import { getProjectImageDrive } from '@/lib/services/googleDrive';
import { ProjectImageInputError } from '@/lib/project-images';

const base = 'http://localhost/api/projects/3/images';
const ctx = { params: Promise.resolve({ id: '3' }) };
let png: Uint8Array<ArrayBuffer>;
beforeAll(async () => {
  png = new Uint8Array(await sharp({ create: { width: 1, height: 1, channels: 3, background: 'black' } }).png().toBuffer());
});
const max = 10 * 1024 * 1024;
const chunkSize = 2 * 1024 * 1024;
const execute = jest.mocked(db.execute);
const tx = { execute: jest.fn(), commit: jest.fn(), rollback: jest.fn() };
const drive = { checkFolder: jest.fn(), start: jest.fn(), write: jest.fn(), download: jest.fn(), move: jest.fn(), discard: jest.fn() };
const sessionUrl = 'https://www.googleapis.com/upload/drive/v3/files/file-5?upload_id=server-only';
const stream = (bytes = png) => new Response(bytes).body!;
function login(rol_id = UserRole.COMERCIAL, id = 21) {
  jest.mocked(cookies).mockResolvedValue({ get: () => ({ value: 'session' }) } as unknown as Awaited<ReturnType<typeof cookies>>);
  jest.mocked(decrypt).mockResolvedValue({ id, rol_id } as NonNullable<Awaited<ReturnType<typeof decrypt>>>);
}
function post(payload: Record<string, unknown> = { purpose: 'notes', mimeType: 'image/png', size: png.length }) {
  return images.POST(new NextRequest(base, { method: 'POST', body: JSON.stringify(payload), headers: { 'Content-Type': 'application/json' } }), ctx);
}
function put(token: string, body: Uint8Array<ArrayBuffer> | ReadableStream<Uint8Array> = png, range = `bytes 0-${png.length - 1}/${png.length}`, project = '3', mime = 'image/png') {
  return images.PUT(new NextRequest(base, { method: 'PUT', body, ...{ duplex: 'half' }, headers: {
    'X-Upload-Token': token, 'Content-Type': mime, 'Content-Range': range, 'Content-Length': '1',
  } }), { params: Promise.resolve({ id: project }) });
}
function download(project = '3', imageId = '5') {
  return GET(new NextRequest(`http://localhost/api/projects/${project}/images/${imageId}`), { params: Promise.resolve({ id: project, imageId }) });
}
async function expectError(response: Response, status: number, error: string) {
  expect(response.status).toBe(status);
  expect(await response.json()).toEqual({ error });
}

let row: Record<string, unknown> | undefined;
async function begin(purpose = 'notes', size = png.length) {
  const response = await post({ purpose, size, mimeType: 'image/png' });
  expect(response.status).toBe(201);
  const payload = await response.json();
  expect(payload).toEqual({ uploadToken: expect.any(String) });
  return payload.uploadToken as string;
}
beforeEach(() => {
  jest.resetAllMocks();
  login();
  row = undefined;
  jest.mocked(userCanAccessProject).mockResolvedValue(true);
  jest.mocked(getProjectById).mockResolvedValue({ id: 3, drive_folder_id: 'assigned-folder' } as Awaited<ReturnType<typeof getProjectById>>);
  jest.mocked(getProjectImageDrive).mockResolvedValue(drive);
  drive.start.mockResolvedValue({ fileId: 'file-5', sessionUrl });
  drive.discard.mockResolvedValue(undefined);
  tx.commit.mockResolvedValue(undefined);
  tx.rollback.mockResolvedValue(undefined);
  drive.download.mockImplementation(async () => stream());
  execute.mockImplementation(async input => {
    if (typeof input === 'string') throw new Error('Expected a parameterized query');
    const { sql, args = [] } = input;
    if (sql.includes('INSERT INTO project_images')) {
      const [project_id, user_id, purpose, mime_type, size_bytes, drive_folder_id, drive_file_id, upload_token_hash, upload_session_url] = args;
      row = { id: 5, project_id, user_id, purpose, mime_type, size_bytes, drive_folder_id, drive_file_id, upload_token_hash, upload_session_url, next_byte: 0 };
      return { rows: [{ id: 5 }] };
    }
    if (sql.startsWith('DELETE FROM project_images') && row && args[0] === row.id && args[1] === row.upload_token_hash) {
      row = undefined;
      return { rows: [{ id: 5 }] };
    }
    return { rows: [] };
  });
  jest.mocked(db.transaction).mockResolvedValue(tx);
  tx.execute.mockImplementation(async ({ sql, args }) => {
    if (sql.includes('FOR UPDATE')) {
      return { rows: row && args[0] === row.project_id && args[1] === row.user_id && args[2] === row.upload_token_hash ? [row] : [] };
    }
    if (sql.endsWith('FOR SHARE')) return { rows: [{ drive_folder_id: 'assigned-folder' }] };
    if (sql.includes('UPDATE project_images')) return { rows: [{ id: 5 }] };
    if (sql.includes('DELETE FROM project_images')) return { rows: [{ id: 5 }] };
    throw new Error(`Unexpected statement: ${sql}`);
  });
});

it('starts a private notes upload at exactly 10 MiB without exposing Drive or storing bytes', async () => {
  const token = await begin('notes', max);
  expect(userCanAccessProject).toHaveBeenCalledWith(3, 21, UserRole.COMERCIAL);
  expect(drive.checkFolder).toHaveBeenCalledWith('assigned-folder');
  expect(drive.start).toHaveBeenCalledWith('image/png', max, 'assigned-folder');
  expect(row).toMatchObject({ project_id: 3, user_id: 21, purpose: 'notes', mime_type: 'image/png', size_bytes: max, drive_file_id: 'file-5', upload_session_url: sessionUrl });
  expect(row!.upload_token_hash).not.toBe(token);
  expect(token).not.toContain('file-5');
  expect(execute).toHaveBeenCalledTimes(1);
  expect((execute.mock.calls[0][0] as { args: unknown[] }).args.every(arg => typeof arg === 'string' || typeof arg === 'number')).toBe(true);
  expect(drive.move).not.toHaveBeenCalled();
});

it.each([chunkSize + 1, max])('finishes a %i-byte upload only after validation and returns an internal URL', async size => {
  const bytes = new Uint8Array(size);
  bytes.set(png);
  drive.download.mockResolvedValue(stream(bytes));
  const token = await begin('notes', bytes.length);
  let start = 0;
  for (; start + chunkSize < size; start += chunkSize) {
    const end = start + chunkSize;
    const partial = await put(token, bytes.slice(start, end), `bytes ${start}-${end - 1}/${size}`);
    expect(partial.status).toBe(202);
    expect(await partial.text()).toBe('');
    expect(drive.download).not.toHaveBeenCalled();
    expect(drive.move).not.toHaveBeenCalled();
    expect(tx.execute).toHaveBeenLastCalledWith(expect.objectContaining({ args: [5, end] }));
    row!.next_byte = end;
  }
  const final = await put(token, bytes.slice(start), `bytes ${start}-${size - 1}/${size}`);
  expect(final.status).toBe(201);
  expect(await final.json()).toEqual({ id: 5, url: '/api/projects/3/images/5' });
  expect(drive.download).toHaveBeenCalledWith('file-5');
  expect(drive.move).toHaveBeenCalledWith('file-5', 'assigned-folder', 'image/png');
  expect(tx.commit).toHaveBeenCalledTimes(Math.ceil(size / chunkSize));
  expect(drive.discard).not.toHaveBeenCalled();
});

it('requires a session and project access before reading or writing image data', async () => {
  const token = await begin();
  jest.mocked(cookies).mockResolvedValue({ get: () => undefined } as unknown as Awaited<ReturnType<typeof cookies>>);
  for (const res of [await post(), await put(token), await download()]) await expectError(res, 401, 'No autorizado');
  login();
  jest.mocked(userCanAccessProject).mockResolvedValue(false);
  for (const res of [await post(), await put(token), await download()]) await expectError(res, 403, 'No tienes acceso a este proyecto');
  expect(execute).toHaveBeenCalledTimes(1);
  expect(db.transaction).not.toHaveBeenCalled();
  expect(drive.write).not.toHaveBeenCalled();
  expect(drive.download).not.toHaveBeenCalled();
});

it('preserves collaborator reads and chat uploads, without granting notes uploads', async () => {
  const token = await begin();
  login(UserRole.COLABORADOR);
  for (const res of [await post(), await put(token)]) await expectError(res, 403, 'Acceso prohibido: No tienes permisos para esta operación');
  expect(drive.write).not.toHaveBeenCalled();
  await begin('chat');
  execute.mockResolvedValue({ rows: [{ mime_type: 'image/png', drive_file_id: 'file-5' }] });
  const res = await download();
  expect(res.status).toBe(200);
  expect(res.headers.get('Content-Type')).toBe('image/png');
  expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
  expect(res.headers.get('Cache-Control')).toBe('private, no-store');
  expect(res.headers.has('Content-Length')).toBe(false);
  expect(new Uint8Array(await res.arrayBuffer())).toEqual(png);
  expect(drive.download).toHaveBeenCalledWith('file-5');
});

it('does not download an image requested under another project or present a provider failure as an image', async () => {
  await expectError(await download('4'), 404, 'Imagen no encontrada');
  expect(execute).toHaveBeenCalledWith(expect.objectContaining({ sql: expect.stringContaining('project_id = $1 AND id = $2'), args: [4, 5, 21] }));
  expect(drive.download).not.toHaveBeenCalled();
  execute.mockResolvedValueOnce({ rows: [{ mime_type: 'image/png', drive_file_id: 'file-5' }] });
  drive.download.mockRejectedValueOnce(new Error('private provider details'));
  await expectError(await download(), 502, 'No se pudo descargar la imagen de Google Drive');
});

it('rejects IDs outside the positive PostgreSQL integer range before looking up image data', async () => {
  for (const [project, image, error] of [['2147483648', '5', 'Proyecto no válido'], ['3', '0', 'Imagen no válida'], ['3', '1e3', 'Imagen no válida']]) {
    await expectError(await download(project, image), 400, error);
  }
  expect(execute).not.toHaveBeenCalled();
});

it.each([
  [{ purpose: 'notes', mimeType: 'image/png', size: max + 1 }, 413, 'Las imágenes no pueden superar 10 MiB cada una'],
  [{ purpose: 'notes', mimeType: 'image/svg+xml', size: 12 }, 400, 'Declaración de imagen no válida'],
  [{ purpose: 'chat', mimeType: 'image/png', size: 0 }, 400, 'Declaración de imagen no válida'],
  [{ purpose: 'chat', mimeType: 'image/png', size: 12, fileId: 'forged' }, 400, 'Declaración de imagen no válida'],
] as const)('rejects invalid declarations without starting or storing uploads (%#)', async (payload, status, error) => {
  await expectError(await post(payload), status, error);
  expect(drive.start).not.toHaveBeenCalled();
  expect(execute).not.toHaveBeenCalled();
});

it('rejects unlinked, inaccessible, and publicly shared folders before staging', async () => {
  jest.mocked(getProjectById).mockResolvedValueOnce({ id: 3, drive_folder_id: null } as Awaited<ReturnType<typeof getProjectById>>);
  await expectError(await post(), 409, 'El proyecto no tiene una carpeta de Google Drive vinculada');
  expect(getProjectImageDrive).not.toHaveBeenCalled();
  for (const error of ['No se puede acceder a la carpeta de Google Drive del proyecto', 'La carpeta de Google Drive del proyecto está compartida públicamente']) {
    drive.checkFolder.mockRejectedValueOnce(new ProjectImageInputError(error, 409));
    await expectError(await post(), 409, error);
  }
  expect(drive.start).not.toHaveBeenCalled();
  expect(execute).not.toHaveBeenCalled();
});

it('binds the token to its original user and project and checks the current linked folder', async () => {
  const token = await begin();
  login(UserRole.COMERCIAL, 22);
  await expectError(await put(token), 404, 'Carga de imagen no encontrada');
  login();
  await expectError(await put(token, undefined, undefined, '4'), 404, 'Carga de imagen no encontrada');
  jest.mocked(getProjectById).mockResolvedValueOnce({ id: 3, drive_folder_id: 'another-folder' } as Awaited<ReturnType<typeof getProjectById>>);
  await expectError(await put(token), 409, 'La carpeta de Google Drive del proyecto cambió; inicia otra carga');
  expect(drive.write).not.toHaveBeenCalled();
  expect(drive.move).not.toHaveBeenCalled();
  expect(tx.commit).not.toHaveBeenCalled();
  expect(row).toBeUndefined();
  expect(drive.discard).toHaveBeenCalledTimes(1);
  expect(drive.discard).toHaveBeenCalledWith('file-5');
  expect(execute.mock.invocationCallOrder[1]).toBeGreaterThan(tx.rollback.mock.invocationCallOrder[2]);
  expect(jest.mocked(getProjectImageDrive).mock.invocationCallOrder[1]).toBeGreaterThan(execute.mock.invocationCallOrder[1]);
  await expectError(await put(token), 404, 'Carga de imagen no encontrada');
});

it('validates range order, MIME, alignment, total, and understated body length before sending to Drive', async () => {
  const token = await begin('notes', chunkSize + 1);
  for (const [range, mime] of [
    [`bytes 1-${chunkSize}/${chunkSize + 1}`, 'image/png'], [`bytes 0-${chunkSize}/${chunkSize + 1}`, 'image/png'],
    [`bytes 0-10/${chunkSize + 1}`, 'image/png'], [`bytes 0-${chunkSize - 1}/${chunkSize + 2}`, 'image/png'],
    [`bytes 0-${chunkSize - 1}/${chunkSize + 1}`, 'image/jpeg'], [`bytes 0-${chunkSize - 1}/${chunkSize + 1}`, 'image/png'],
  ]) await expectError(await put(token, png, range, '3', mime), 400, 'Fragmento de imagen no válido');
  const body = new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(new Uint8Array(chunkSize + 1)); controller.close(); } });
  await expectError(await put(token, body, `bytes 0-${chunkSize - 1}/${chunkSize + 1}`), 413, 'El fragmento supera el tamaño declarado');
  expect(drive.write).not.toHaveBeenCalled();
  expect(drive.discard).not.toHaveBeenCalled();
  expect(tx.commit).not.toHaveBeenCalled();
});

it.each(['invalid-image', 'oversized-drive-body', 'database'])('discards the staging file on %s failure without acknowledging an image', async failure => {
  const bytes = failure === 'invalid-image' ? png.slice(0, 8) : png;
  const token = await begin('notes', bytes.length);
  drive.download.mockResolvedValue(stream(failure === 'oversized-drive-body' ? new Uint8Array(bytes.length + 1) : bytes));
  if (failure === 'database') {
    tx.execute.mockResolvedValueOnce({ rows: [row] })
      .mockResolvedValueOnce({ rows: [{ drive_folder_id: 'assigned-folder' }] })
      .mockRejectedValueOnce(new Error('private database details'));
    execute.mockResolvedValueOnce({ rows: [{ id: 5 }] });
  }
  await expectError(await put(token, bytes, `bytes 0-${bytes.length - 1}/${bytes.length}`), failure === 'database' ? 503 : 400,
    failure === 'database' ? 'No se pudo guardar la imagen' : 'Adjunta una imagen PNG, JPEG o WebP válida');
  expect(drive.discard).toHaveBeenCalledWith('file-5');
  expect(tx.rollback).toHaveBeenCalled();
  expect(tx.commit).not.toHaveBeenCalled();
  if (failure === 'database') expect(drive.move).toHaveBeenCalledWith('file-5', 'assigned-folder', 'image/png');
  else expect(drive.move).not.toHaveBeenCalled();
});

it('never discards a published file when the final commit acknowledgment was lost', async () => {
  const token = await begin();
  tx.commit.mockImplementationOnce(async () => {
    row!.upload_token_hash = null;
    throw new Error('connection lost after commit');
  });
  await expectError(await put(token), 503, 'No se pudo guardar la imagen');
  expect(drive.move).toHaveBeenCalledWith('file-5', 'assigned-folder', 'image/png');
  expect(execute).toHaveBeenLastCalledWith(expect.objectContaining({ sql: expect.stringContaining('WHERE id = $1 AND upload_token_hash = $2') }));
  expect(drive.discard).not.toHaveBeenCalled();
});

it('cleans up a stage when Drive makes the session unusable during a fragment', async () => {
  const token = await begin();
  drive.write.mockRejectedValueOnce(new Error('expired secret upload URL'));
  await expectError(await put(token), 502, 'No se pudo procesar la carga en Google Drive; inicia otra carga');
  expect(drive.discard).toHaveBeenCalledWith('file-5');
  expect(drive.download).not.toHaveBeenCalled();
  expect(drive.move).not.toHaveBeenCalled();
  expect(tx.commit).not.toHaveBeenCalled();
});

it('discards only its own stage if registering the new session fails', async () => {
  execute.mockRejectedValueOnce(new Error('private database error'));
  await expectError(await post(), 503, 'No se pudo guardar la imagen');
  expect(drive.discard).toHaveBeenCalledWith('file-5');
  expect(drive.move).not.toHaveBeenCalled();
});
