/** @jest-environment node */
jest.mock('jose', () => ({ createRemoteJWKSet: () => jest.fn(), jwtVerify: jest.fn() }));
jest.mock('@/lib/services/projectChatNotifications', () => ({ retryChatDeliveries: jest.fn() }));
import { NextRequest } from 'next/server';
import { jwtVerify } from 'jose';
import { retryChatDeliveries } from '@/lib/services/projectChatNotifications';
import { POST } from '@/api/internal/chat-notifications/route';
const run = (bearer?: string) => POST(new NextRequest('https://example.org/api/internal/chat-notifications', { method: 'POST', headers: bearer ? { Authorization: 'Bearer ' + bearer } : {} }));
beforeEach(() => jest.resetAllMocks());
it('does not run the queue for missing or untrusted credentials', async () => {
  (jwtVerify as jest.Mock).mockRejectedValue(Error('untrusted'));
  expect((await run()).status).toBe(401);
  expect((await run('invalid')).status).toBe(401);
  expect(retryChatDeliveries).not.toHaveBeenCalled();
});
it('only accepts the production workflow from the expected repository', async () => {
  const payload = { repository_id: '935737801', workflow_ref: 'TDanyStark/made_in_casa_pro/.github/workflows/chat-notifications.yml@refs/heads/main', event_name: 'schedule' };
  (jwtVerify as jest.Mock).mockResolvedValueOnce({ payload: { ...payload, repository_id: 'other' } }).mockResolvedValueOnce({ payload });
  (retryChatDeliveries as jest.Mock).mockResolvedValue({ failed: 0 });
  expect((await run('token')).status).toBe(403);
  expect((await run('token')).status).toBe(200);
  expect(retryChatDeliveries).toHaveBeenCalledTimes(1);
  expect(jwtVerify).toHaveBeenCalledWith('token', expect.anything(), expect.objectContaining({ audience: 'https://made-in-casa-pro.vercel.app/api/internal/chat-notifications', issuer: 'https://token.actions.githubusercontent.com' }));
});
