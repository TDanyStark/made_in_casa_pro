/** @jest-environment node */
jest.mock('next/server', () => ({ ...jest.requireActual('next/server'), after: jest.fn() }));
jest.mock('@/lib/services/api-auth', () => ({ validateApiRole: async () => ({ isAuthorized: true, userRole: 4 }), validateHttpMethod: () => ({ isValidMethod: true }) }));
jest.mock('next/headers', () => ({ cookies: async () => ({ get: () => ({ value: 'token' }) }) }));
jest.mock('@/lib/session', () => ({ decrypt: async () => ({ id: 21 }) }));
jest.mock('@/lib/queries/projects', () => ({ userCanAccessProject: jest.fn(), getProjectById: async () => ({ id: 3, title: 'Campaña' }) }));
jest.mock('@/lib/db', () => ({ db: { execute: jest.fn(), transaction: jest.fn() } }));
jest.mock('@/lib/services/projectChatNotifications', () => ({ notifyProjectChat: jest.fn() }));
import { notifyProjectChat } from '@/lib/services/projectChatNotifications';
import { NextRequest } from 'next/server';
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
  const person = { id: 21, name: 'Ana', email: 'ana@example.org' };
  execute.mockImplementation(async ({ sql }) => ({ rows: sql.includes('FROM project_chat_messages') ? [message] : [person] }));
  const res = await GET(new NextRequest(url), ctx);
  expect(res?.status).toBe(200);
  expect(await res?.json()).toEqual({ messages: [message], people: [person] });
});
it('posts as the session user, not a client-supplied author', async () => {
  execute.mockResolvedValue({ rows: [{ id: 44, parent_author_id: null }] });
  expect((await post({ body: 'Hola', authorId: 999 }))?.status).toBe(201);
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
