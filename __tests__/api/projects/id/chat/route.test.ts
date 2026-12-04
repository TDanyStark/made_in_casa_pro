/** @jest-environment node */
jest.mock('next/server', () => ({ ...jest.requireActual('next/server'), after: jest.fn() }));
jest.mock('@/lib/services/api-auth', () => ({ validateApiRole: async () => ({ isAuthorized: true, userRole: 4 }), validateHttpMethod: () => ({ isValidMethod: true }) }));
jest.mock('next/headers', () => ({ cookies: async () => ({ get: () => ({ value: 'token' }) }) }));
jest.mock('@/lib/session', () => ({ decrypt: async () => ({ id: 21 }) }));
jest.mock('@/lib/queries/projects', () => ({ userCanAccessProject: jest.fn(), getProjectById: async () => ({ id: 3, title: 'Campaña' }) }));
jest.mock('@/lib/db', () => ({ db: { execute: jest.fn(), transaction: jest.fn() } }));
jest.mock('@/lib/services/projectChatNotifications', () => ({ notifyProjectChat: jest.fn(), replayProjectChat: jest.fn() }));
import { notifyProjectChat } from '@/lib/services/projectChatNotifications';
import { after, NextRequest } from 'next/server';
import { GET, POST } from '@/api/projects/[id]/chat/route';
import { userCanAccessProject } from '@/lib/queries/projects';
import { db } from '@/lib/db';

const execute = db.execute as jest.Mock;
const ctx = { params: Promise.resolve({ id: '3' }) };
const url = 'http://localhost/api/projects/3/chat';
const post = (data: object) => POST(new NextRequest(url, { method: 'POST', body: JSON.stringify(data) }), ctx);
const tx = { execute, commit: jest.fn(), rollback: jest.fn() };
beforeEach(() => { jest.resetAllMocks(); (db.transaction as jest.Mock).mockResolvedValue(tx); (userCanAccessProject as jest.Mock).mockResolvedValue(true); });

it('requires canonical project access for both reading and posting', async () => {
  (userCanAccessProject as jest.Mock).mockResolvedValue(false);
  expect((await GET(new NextRequest(url), ctx))?.status).toBe(403);
  expect((await post({ body: 'Hola' }))?.status).toBe(403);
  expect(userCanAccessProject).toHaveBeenCalledWith(3, 21, 4);
  expect(execute).not.toHaveBeenCalled();
});
it('returns project history with author and eligible mention targets', async () => {
  const message = { id: 44, author_name: 'Ana', body: 'Actualización' };
  const oldMessage = { id: 43, author_name: 'Carmen', body: 'Hola' };
  const person = { id: 21, name: 'Ana', email: 'ana@example.org' };
  execute.mockImplementation(async ({ sql }) => ({ rows: sql.includes('FROM project_chat_messages')
    ? [{ ...oldMessage, image_ids: [] }, { ...message, image_ids: [5, 6] }] : [person] }));
  const res = await GET(new NextRequest(url), ctx);
  expect(res?.status).toBe(200);
  expect(await res?.json()).toEqual({ messages: [{ ...oldMessage, images: [] }, { ...message, images: [
    { id: 5, url: '/api/projects/3/images/5' }, { id: 6, url: '/api/projects/3/images/6' },
  ] }], people: [person] });
});
it('posts as the session user, not a client-supplied author', async () => {
  execute.mockResolvedValue({ rows: [{ id: 44, parent_author_id: null }] });
  const response = await post({ body: 'Hola', authorId: 999 });
  expect(response.status).toBe(201);
  expect(await response.json()).toEqual({ id: 44 });
  expect(execute).toHaveBeenCalledTimes(1);
  expect(execute).toHaveBeenCalledWith(expect.objectContaining({ args: [3, 21, 'Hola', null] }));
  expect(notifyProjectChat).toHaveBeenCalledWith({ projectId: 3, title: 'Campaña', authorId: 21, messageId: 44, body: 'Hola', parentAuthorId: null }, tx);
  expect(tx.commit).toHaveBeenCalledTimes(1);
});
it('does not acknowledge a saved reply when persisting its notification fails', async () => {
  execute.mockResolvedValue({ rows: [{ id: 44, parent_author_id: 7 }] });
  (notifyProjectChat as jest.Mock).mockRejectedValue(new Error('event write failed'));
  expect((await post({ body: 'Respuesta', replyTo: 43 }))?.status).toBe(503);
  expect(tx.rollback).toHaveBeenCalledTimes(1);
  expect(tx.commit).not.toHaveBeenCalled();
});
it('rejects a reply if the insert cannot find its parent in this project', async () => {
  execute.mockResolvedValue({ rows: [] });
  expect((await post({ body: 'Respuesta', replyTo: 99 }))?.status).toBe(400);
  expect(execute).toHaveBeenCalledWith(expect.objectContaining({ sql: expect.stringContaining('parent.project_id = $1'), args: [3, 21, 'Respuesta', 99] }));
});

it.each([
  [{ imageIds: [5] }, '', null],
  [{ body: '  Hola @Ana  ', replyTo: 43, imageIds: [5, 6] }, 'Hola @Ana', 7],
] as const)('saves JSON image attachments and existing notifications atomically (%#)', async (payload, body, parentAuthorId) => {
  execute.mockResolvedValueOnce({ rows: [{ id: 44, parent_author_id: parentAuthorId }] })
    .mockResolvedValueOnce({ rows: payload.imageIds.map(id => ({ id })) });
  const deliver = jest.fn();
  jest.mocked(notifyProjectChat).mockResolvedValue(deliver);
  const res = await post(payload);
  expect(res.status).toBe(201);
  expect(await res.json()).toEqual({ id: 44 });
  expect(execute).toHaveBeenNthCalledWith(1, expect.objectContaining({ args: [3, 21, body, 'replyTo' in payload ? payload.replyTo : null] }));
  expect(execute).toHaveBeenNthCalledWith(2, expect.objectContaining({
    sql: expect.stringMatching(/UPDATE project_images[\s\S]*project_id = \$1 AND user_id = \$2 AND purpose = 'chat'[\s\S]*chat_message_id IS NULL AND upload_token_hash IS NULL/),
    args: [3, 21, 44, payload.imageIds],
  }));
  expect(notifyProjectChat).toHaveBeenCalledWith({ projectId: 3, title: 'Campaña', authorId: 21, messageId: 44, body, parentAuthorId }, tx);
  expect(tx.commit).toHaveBeenCalledTimes(1);
  expect(jest.mocked(after).mock.invocationCallOrder[0]).toBeGreaterThan(tx.commit.mock.invocationCallOrder[0]);
  expect(tx.rollback).not.toHaveBeenCalled();
});

it.each([
  [{ body: '   ', imageIds: [] }, 'Escribe un mensaje de hasta 4000 caracteres y selecciona una respuesta válida'],
  [{ body: 'a'.repeat(4001), imageIds: [5] }, 'Escribe un mensaje de hasta 4000 caracteres o adjunta una imagen'],
  [{ replyTo: 2147483648, imageIds: [5] }, 'Escribe un mensaje de hasta 4000 caracteres y selecciona una respuesta válida'],
  [{ imageIds: [1, 2, 3, 4, 5] }, 'Adjunta hasta 4 imágenes por mensaje'],
  [{ body: 'Hola', imageIds: [5, 5] }, 'Selecciona imágenes distintas y válidas'],
  [{ body: 'Hola', imageIds: ['drive-file-5'] }, 'Selecciona imágenes distintas y válidas'],
  [{ body: 'Hola', imageIds: [2147483648] }, 'Selecciona imágenes distintas y válidas'],
] as const)('rejects invalid JSON chat before writes (%#)', async (payload, error) => {
  execute.mockResolvedValue({ rows: [{ id: 44, parent_author_id: 7 }] });
  const res = await post(payload);
  expect(res.status).toBe(400);
  expect(await res.json()).toEqual({ error });
  expect(db.transaction).not.toHaveBeenCalled();
  expect(execute).not.toHaveBeenCalled();
  expect(notifyProjectChat).not.toHaveBeenCalled();
  expect(after).not.toHaveBeenCalled();
});

it('bounds text-only JSON requests without a Content-Length header', async () => {
  const res = await post({ body: 'Hola', ignored: 'x'.repeat(64 * 1024) });
  expect(res.status).toBe(413);
  expect(await res.json()).toEqual({ error: 'La solicitud del chat es demasiado grande' });
  expect(db.transaction).not.toHaveBeenCalled();
  expect(execute).not.toHaveBeenCalled();
  expect(notifyProjectChat).not.toHaveBeenCalled();
  expect(after).not.toHaveBeenCalled();
});

it('does not claim attachments when the reply is outside the project', async () => {
  execute.mockResolvedValue({ rows: [] });
  const res = await post({ replyTo: 99, imageIds: [5] });
  expect(res.status).toBe(400);
  expect(await res.json()).toEqual({ error: 'No se puede responder a ese mensaje en este proyecto' });
  expect(execute).toHaveBeenCalledTimes(1);
  expect(tx.rollback).toHaveBeenCalledTimes(1);
  expect(tx.commit).not.toHaveBeenCalled();
  expect(notifyProjectChat).not.toHaveBeenCalled();
  expect(after).not.toHaveBeenCalled();
});

it('rejects a mixed claim if any image is not an eligible pending chat upload', async () => {
  execute.mockResolvedValueOnce({ rows: [{ id: 44, parent_author_id: null }] }).mockResolvedValueOnce({ rows: [{ id: 5 }] });
  const res = await post({ body: 'Hola', imageIds: [5, 6] });
  expect(res.status).toBe(400);
  expect(await res.json()).toEqual({ error: 'Una o más imágenes no están disponibles para este mensaje' });
  expect(tx.rollback).toHaveBeenCalledTimes(1);
  expect(tx.commit).not.toHaveBeenCalled();
  expect(notifyProjectChat).not.toHaveBeenCalled();
  expect(after).not.toHaveBeenCalled();
});

it.each(['attachment', 'notification'])('rolls back chat and claims when saving the %s fails', async failure => {
  execute.mockResolvedValueOnce({ rows: [{ id: 44, parent_author_id: 7 }] });
  if (failure === 'attachment') execute.mockRejectedValueOnce(new Error('image claim failed'));
  else {
    execute.mockResolvedValueOnce({ rows: [{ id: 5 }] });
    jest.mocked(notifyProjectChat).mockRejectedValue(new Error('event write failed'));
  }
  const res = await post({ replyTo: 43, imageIds: [5] });
  expect(res.status).toBe(503);
  expect(await res.json()).toEqual({ error: 'No se pudo guardar el mensaje y sus avisos' });
  expect(execute).toHaveBeenCalledTimes(2);
  expect(tx.rollback).toHaveBeenCalledTimes(1);
  expect(tx.commit).not.toHaveBeenCalled();
  expect(after).not.toHaveBeenCalled();
});
