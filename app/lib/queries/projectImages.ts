import { db } from '@/lib/db';
import type { DbTransaction } from '@/lib/db/types';
import type { ProjectImagePurpose, RasterMime } from '@/lib/project-images';

type Upload = {
  id: number;
  purpose: ProjectImagePurpose;
  mime_type: RasterMime;
  size_bytes: number;
  next_byte: number;
  drive_folder_id: string;
  drive_file_id: string;
  upload_session_url: string;
};

export async function addProjectImage(
  projectId: number, userId: number, purpose: ProjectImagePurpose, mimeType: RasterMime, size: number,
  folderId: string, fileId: string, tokenHash: string, sessionUrl: string,
) {
  await db.execute({
    sql: `INSERT INTO project_images (project_id, user_id, purpose, mime_type, size_bytes, drive_folder_id,
            drive_file_id, upload_token_hash, upload_session_url) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    args: [projectId, userId, purpose, mimeType, size, folderId, fileId, tokenHash, sessionUrl],
  });
}

export async function lockProjectImageUpload(projectId: number, userId: number, tokenHash: string, tx: DbTransaction) {
  const { rows } = await tx.execute({
    sql: `SELECT id, purpose, mime_type, size_bytes, next_byte, drive_folder_id, drive_file_id, upload_session_url
          FROM project_images WHERE project_id = $1 AND user_id = $2 AND upload_token_hash = $3 FOR UPDATE`,
    args: [projectId, userId, tokenHash],
  });
  return rows[0] as Upload | undefined;
}

export async function lockProjectImageDestination(projectId: number, tx: DbTransaction) {
  const { rows } = await tx.execute({
    // FOR SHARE also blocks updates to the non-key drive_folder_id column.
    sql: 'SELECT drive_folder_id FROM projects WHERE id = $1 FOR SHARE',
    args: [projectId],
  });
  return rows[0] as { drive_folder_id: string | null } | undefined;
}

export async function advanceProjectImageUpload(id: number, nextByte: number, final: boolean, tx: DbTransaction) {
  await tx.execute({
    sql: final
      ? 'UPDATE project_images SET next_byte = $2, upload_token_hash = NULL, upload_session_url = NULL WHERE id = $1'
      : 'UPDATE project_images SET next_byte = $2 WHERE id = $1',
    args: [id, nextByte],
  });
}

export async function removePendingProjectImage(id: number, tokenHash: string) {
  const { rows } = await db.execute({
    sql: 'DELETE FROM project_images WHERE id = $1 AND upload_token_hash = $2 RETURNING id',
    args: [id, tokenHash],
  });
  return rows.length > 0;
}

export async function getProjectImage(projectId: number, imageId: number, userId: number) {
  const { rows } = await db.execute({
    sql: `SELECT mime_type, drive_file_id FROM project_images WHERE project_id = $1 AND id = $2
          AND upload_token_hash IS NULL AND (purpose = 'notes' OR chat_message_id IS NOT NULL OR user_id = $3)`,
    args: [projectId, imageId, userId],
  });
  return rows[0] as { mime_type: RasterMime; drive_file_id: string } | undefined;
}
