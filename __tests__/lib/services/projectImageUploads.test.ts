/** @jest-environment node */
jest.mock('@/lib/db', () => ({ db: { execute: jest.fn(), transaction: jest.fn() } }));
jest.mock('googleapis', () => ({ google: { drive: jest.fn(), auth: { OAuth2: jest.fn() } } }));

import { Readable } from 'node:stream';
import { google } from 'googleapis';
import sharp from 'sharp';
import { db } from '@/lib/db';
import { UserRole } from '@/lib/definitions';
import { appendProjectImageUpload } from '@/lib/services/projectImageUploads';

const fileId = 'file-5';
const folderId = 'assigned-folder';
const sessionUrl = 'https://www.googleapis.com/upload/drive/v3/files/file-5?upload_id=drive-session';
const partialLength = 256 * 1024;
const viewer = { projectId: 3, userId: 21, userRole: UserRole.COMERCIAL };

afterEach(() => {
  jest.restoreAllMocks();
  jest.resetAllMocks();
});

it.each(['partial', 'final', 'relinked'] as const)('uses one database checkout for a %s fragment', async mode => {
  const png = await sharp({ create: { width: 1, height: 1, channels: 3, background: 'black' } }).png().toBuffer();
  const bytes = mode === 'partial' ? new Uint8Array(partialLength) : new Uint8Array(png);
  const total = bytes.length + Number(mode === 'partial');
  const upload = {
    id: 5, purpose: 'notes', mime_type: 'image/png', size_bytes: total, next_byte: 0,
    drive_folder_id: folderId, drive_file_id: fileId, upload_session_url: sessionUrl,
  };
  let linkedFolder = folderId;
  let projectShareLocked = false;
  let pendingRelink: (() => void) | undefined;
  const promotionOrder: string[] = [];
  const files = {
    get: jest.fn(async ({ alt, fields }) => {
      if (alt === 'media') {
        expect(projectShareLocked).toBe(false);
        if (mode === 'relinked') linkedFolder = 'new-project-folder';
        return { data: Readable.from([png]) };
      }
      if (fields === 'parents') return { data: { parents: ['staging-folder'] } };
      return { data: { mimeType: 'application/vnd.google-apps.folder', capabilities: { canAddChildren: true, canShare: true } } };
    }),
    update: jest.fn(async ({ addParents }) => {
      if (addParents) promotionOrder.push(`move while linked to ${linkedFolder}`);
      return { data: { id: fileId } };
    }),
  };
  const list = jest.fn(async () => {
    if (mode === 'final') {
      // Simulate an UPDATE of the non-key drive_folder_id column during the ACL check.
      const relink = () => {
        linkedFolder = 'new-project-folder';
        promotionOrder.push('relink');
      };
      if (projectShareLocked) pendingRelink = relink;
      else relink();
    }
    return { data: { permissions: [{ id: 'named', type: 'user', role: 'writer' }] } };
  });
  (google.auth.OAuth2 as unknown as jest.Mock).mockImplementation(() => ({
    setCredentials: jest.fn(), getAccessToken: jest.fn().mockResolvedValue({ token: 'mock-access' }),
  }));
  (google.drive as jest.Mock).mockReturnValue({ files, permissions: { list } });
  const write = jest.spyOn(global, 'fetch').mockResolvedValue(mode === 'partial'
    ? new Response(null, { status: 308, headers: { range: `bytes=0-${bytes.length - 1}` } })
    : Response.json({ id: fileId }));
  jest.spyOn(console, 'error').mockImplementation(() => undefined);

  let checkedOut = false;
  const secondCheckouts: string[] = [];
  jest.mocked(db.execute).mockImplementation(async query => {
    const sql = typeof query === 'string' ? query : query.sql;
    if (checkedOut) {
      const table = /\bFROM (\w+)/.exec(sql)?.[1] ?? sql;
      secondCheckouts.push(table);
      throw new Error(`Pool exhausted: another connection requested for ${table}`);
    }
    if (sql.startsWith('DELETE FROM project_images')) return { rows: [{ id: 5 }] };
    throw new Error(`Unexpected global query: ${sql}`);
  });
  const tx = {
    execute: jest.fn(async ({ sql, args }) => {
      expect(checkedOut).toBe(true);
      if (sql.includes('FOR UPDATE')) return { rows: [upload] };
      if (/^SELECT drive_folder_id FROM projects WHERE id = \$1 FOR SHARE$/.test(sql)) {
        expect(args).toEqual([viewer.projectId]);
        projectShareLocked = true;
        return { rows: [{ drive_folder_id: linkedFolder }] };
      }
      if (sql.includes('FROM projects p')) return { rows: [{ id: viewer.projectId, drive_folder_id: linkedFolder }] };
      if (sql.includes('FROM app_settings')) return { rows: [
        { key: 'google_oauth_client_id', value: 'mock-client' },
        { key: 'google_oauth_client_secret', value: 'mock-secret' },
        { key: 'google_oauth_refresh_token', value: 'mock-refresh' },
      ] };
      if (sql.startsWith('UPDATE project_images')) {
        expect(args).toEqual([5, bytes.length]);
        return { rows: [] };
      }
      throw new Error(`Unexpected transaction query: ${sql}`);
    }),
    commit: jest.fn(async () => {
      promotionOrder.push('commit');
      checkedOut = false;
      projectShareLocked = false;
      pendingRelink?.();
    }),
    rollback: jest.fn(async () => { checkedOut = false; projectShareLocked = false; pendingRelink?.(); }),
  };
  jest.mocked(db.transaction).mockImplementation(async () => {
    expect(checkedOut).toBe(false);
    checkedOut = true;
    return tx;
  });

  const request = new Request('http://localhost/api/projects/3/images', {
    method: 'PUT', body: bytes,
    headers: { 'X-Upload-Token': 'A'.repeat(43), 'Content-Type': 'image/png', 'Content-Range': `bytes 0-${bytes.length - 1}/${total}` },
  });
  const result = await appendProjectImageUpload(request, viewer).catch((error: unknown) => error);
  expect(secondCheckouts).toEqual([]);
  expect(db.transaction).toHaveBeenCalledTimes(1);
  expect(db.execute).toHaveBeenCalledTimes(Number(mode === 'relinked'));
  expect(write).toHaveBeenCalledTimes(1);
  expect(checkedOut).toBe(false);
  if (mode === 'relinked') {
    expect(result).toMatchObject({ status: 409, message: 'La carpeta de Google Drive del proyecto cambió; inicia otra carga' });
    expect(tx.rollback).toHaveBeenCalledTimes(1);
    expect(tx.commit).not.toHaveBeenCalled();
    expect(files.update).toHaveBeenCalledTimes(1);
    expect(files.update).toHaveBeenCalledWith(expect.objectContaining({ fileId, requestBody: { trashed: true } }));
    expect(list).not.toHaveBeenCalled();
  } else {
    expect(result).toBe(mode === 'partial' ? null : 5);
    expect(list).toHaveBeenCalledWith(expect.objectContaining({ fileId: folderId, supportsAllDrives: true }));
    expect(tx.commit).toHaveBeenCalledTimes(1);
    expect(tx.rollback).not.toHaveBeenCalled();
    if (mode === 'partial') {
      expect(files.update).not.toHaveBeenCalled();
      expect(tx.execute.mock.calls.some(([{ sql }]) => sql.endsWith('FOR SHARE'))).toBe(false);
    } else {
      expect(files.update).toHaveBeenCalledWith(expect.objectContaining({ fileId, addParents: folderId, removeParents: 'staging-folder' }));
      expect(promotionOrder).toEqual([`move while linked to ${folderId}`, 'commit', 'relink']);
      expect(linkedFolder).toBe('new-project-folder');
    }
  }
});
