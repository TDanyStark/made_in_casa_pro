import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { db } from '@/lib/db';
import type { UserRole } from '@/lib/definitions';
import {
  boundedBody, boundedRequestBody, imageSizeError, invalidProjectImage, MAX_IMAGE_BYTES,
  ProjectImageInputError, rasterMimes, type ProjectImagePurpose,
  validateProjectImage,
} from '@/lib/project-images';
import {
  addProjectImage, advanceProjectImageUpload, lockProjectImageDestination, lockProjectImageUpload, removePendingProjectImage,
} from '@/lib/queries/projectImages';
import { getProjectById } from '@/lib/queries/projects';
import { PROJECT_EDIT_ROLES } from '@/lib/role-groups';
import { getProjectImageDrive } from '@/lib/services/googleDrive';

const declaration = z.object({
  purpose: z.enum(['notes', 'chat']), mimeType: z.enum(rasterMimes), size: z.number().int().positive(),
}).strict();
const digest = (token: string) => createHash('sha256').update(token).digest('hex');
const alignment = 256 * 1024;
const savingFailed = () => new ProjectImageInputError('No se pudo guardar la imagen', 503);

type Viewer = { projectId: number; userId: number; userRole: UserRole };
type ImageDrive = Awaited<ReturnType<typeof getProjectImageDrive>>;

function requirePurposeRole(viewer: Viewer, purpose: ProjectImagePurpose) {
  if (purpose === 'notes' && !PROJECT_EDIT_ROLES.includes(viewer.userRole)) {
    throw new ProjectImageInputError('Acceso prohibido: No tienes permisos para esta operación', 403);
  }
}

function requireLinkedFolder(project: { drive_folder_id: string | null } | null | undefined) {
  if (!project) throw new ProjectImageInputError('Proyecto no encontrado', 404);
  if (!project.drive_folder_id) throw new ProjectImageInputError('El proyecto no tiene una carpeta de Google Drive vinculada', 409);
  return project.drive_folder_id;
}

async function driveCall<T>(action: Promise<T>): Promise<T> {
  try {
    return await action;
  } catch (cause) {
    if (cause instanceof ProjectImageInputError) throw cause;
    throw new ProjectImageInputError('No se pudo procesar la carga en Google Drive; inicia otra carga', 502);
  }
}

async function discard(drive: ImageDrive | undefined, fileId: string) {
  try {
    await (drive ?? await getProjectImageDrive()).discard(fileId);
  } catch {
    console.warn('PROJECT_IMAGE_STAGE_CLEANUP_FAILED', { fileId });
  }
}

export async function startProjectImageUpload(request: Request, viewer: Viewer) {
  const payload = await boundedRequestBody(request, 1024, 'La declaración de imagen es demasiado grande').json()
    .catch((cause: unknown) => {
      if (cause instanceof ProjectImageInputError) throw cause;
      return null;
    });
  const input = declaration.safeParse(payload);
  if (!input.success) throw new ProjectImageInputError('Declaración de imagen no válida');
  const { purpose, mimeType, size } = input.data;
  requirePurposeRole(viewer, purpose);
  if (size > MAX_IMAGE_BYTES) throw new ProjectImageInputError(imageSizeError, 413);
  const folderId = requireLinkedFolder(await getProjectById(viewer.projectId));
  const drive = await driveCall(getProjectImageDrive());
  await driveCall(drive.checkFolder(folderId));
  const uploadToken = randomBytes(32).toString('base64url');
  const { fileId, sessionUrl } = await driveCall(drive.start(mimeType, size, folderId));
  try {
    await addProjectImage(viewer.projectId, viewer.userId, purpose, mimeType, size, folderId, fileId, digest(uploadToken), sessionUrl);
    return uploadToken;
  } catch {
    await discard(drive, fileId);
    throw savingFailed();
  }
}

export async function appendProjectImageUpload(request: Request, viewer: Viewer) {
  const token = request.headers.get('x-upload-token') ?? '';
  const missingUpload = () => new ProjectImageInputError('Carga de imagen no encontrada', 404);
  if (!/^[\w-]{43}$/.test(token)) throw missingUpload();
  const tokenHash = digest(token);
  const invalidChunk = () => new ProjectImageInputError('Fragmento de imagen no válido');
  const [, rawStart, rawEnd, rawTotal] = /^bytes (\d{1,8})-(\d{1,8})\/(\d{1,8})$/.exec(request.headers.get('content-range') ?? '') ?? [];
  const [start, end, total] = [Number(rawStart), Number(rawEnd), Number(rawTotal)];
  const length = end - start + 1;
  const final = end + 1 === total;
  if (!rawTotal || end >= total || length <= 0 || length > 8 * alignment || (!final && length % alignment !== 0)) throw invalidChunk();

  const tx = await db.transaction('write').catch(() => { throw savingFailed(); });
  let stage: { drive?: ImageDrive; id: number; fileId: string } | undefined;
  let committing = false;
  try {
    const upload = await lockProjectImageUpload(viewer.projectId, viewer.userId, tokenHash, tx);
    if (!upload) throw missingUpload();
    requirePurposeRole(viewer, upload.purpose);
    if (upload.next_byte !== start || upload.size_bytes !== total || request.headers.get('content-type') !== upload.mime_type) throw invalidChunk();
    const bytes = await boundedRequestBody(request, length, 'El fragmento supera el tamaño declarado').arrayBuffer();
    if (bytes.byteLength !== length) throw invalidChunk();

    // The upload row is locked; project and Drive settings reads must use the same checkout.
    const project = await getProjectById(viewer.projectId, tx);
    const { id, drive_file_id: fileId } = upload;
    const folderChanged = () => new ProjectImageInputError('La carpeta de Google Drive del proyecto cambió; inicia otra carga', 409);
    if (project && project.drive_folder_id !== upload.drive_folder_id) stage = { id, fileId };
    const folderId = requireLinkedFolder(project);
    if (upload.drive_folder_id !== folderId) throw folderChanged();
    const drive = await driveCall(getProjectImageDrive(tx));
    if (!final) await driveCall(drive.checkFolder(folderId));
    stage = { drive, id, fileId };
    await driveCall(drive.write(upload.upload_session_url, fileId, upload.mime_type, bytes, start, end, total));
    if (final) {
      const invalidImage = new ProjectImageInputError(invalidProjectImage);
      const stream = await driveCall(drive.download(fileId));
      const staged = Buffer.from(await driveCall(boundedBody(stream, total, invalidImage).arrayBuffer()));
      if (staged.byteLength !== total) throw invalidImage;
      await validateProjectImage(staged, upload.mime_type);
      const destination = requireLinkedFolder(await lockProjectImageDestination(viewer.projectId, tx));
      if (destination !== folderId) throw folderChanged();
      await driveCall(drive.checkFolder(folderId));
      await driveCall(drive.move(fileId, folderId, upload.mime_type));
    }
    await advanceProjectImageUpload(upload.id, end + 1, final, tx);
    committing = true;
    await tx.commit();
    return final ? upload.id : null;
  } catch (cause) {
    // Before COMMIT only this transaction can publish the file. After a lost
    // COMMIT result, never trash a file unless its still-pending row is removed.
    if (stage?.drive && !committing) await discard(stage.drive, stage.fileId);
    await tx.rollback().catch(() => console.warn('PROJECT_IMAGE_ROLLBACK_FAILED'));
    if (stage) {
      const { id, drive, fileId } = stage;
      const removed = await removePendingProjectImage(id, tokenHash).catch(() => {
        console.warn('PROJECT_IMAGE_SESSION_CLEANUP_FAILED', { id, fileId });
        return false;
      });
      // Early relink cleanup uses Drive only once the pending row is removed and the checkout released.
      if (removed && (committing || !drive)) await discard(drive, fileId);
    }
    if (cause instanceof ProjectImageInputError) throw cause;
    throw savingFailed();
  }
}
