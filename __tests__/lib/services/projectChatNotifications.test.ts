jest.mock('@/lib/queries/projectChat', () => ({ getChatPeople: jest.fn() }));
jest.mock('@/lib/queries/notificationEvents', () => ({ createNotificationEvent: jest.fn(async () => ({ id: 1 })) }));
jest.mock('@/lib/services/email/emailService', () => ({ sendEmail: jest.fn(async () => ({})) }));
import { notifyProjectChat as prepare } from '@/lib/services/projectChatNotifications';
import { sendEmail } from '@/lib/services/email/emailService';
import { getChatPeople } from '@/lib/queries/projectChat';
const tx = { execute: jest.fn() };
const notifyProjectChat = async (input: Parameters<typeof prepare>[0]) => (await prepare(input, tx))?.();
const notice = { projectId: 2, title: 'Campaña', authorId: 10, messageId: 42, body: '', parentAuthorId: null as number | null };
const ana = { id: 11, name: 'Ana López', email: 'ana@example.org' };
const luis = { id: 12, name: 'Luis', email: 'luis@example.org' };
beforeEach(() => { jest.clearAllMocks(); (getChatPeople as jest.Mock).mockResolvedValue([ana, luis, { id: 10, name: 'Yo', email: 'yo@example.org' }]); });
it('notifies by full name or email only within the project, once per recipient', async () => {
  await notifyProjectChat({ ...notice, body: 'Hola @Ana López, @ana@example.org y @luis@example.org. @Yo @otro@example.org' });
  expect(sendEmail).toHaveBeenCalledTimes(2);
  for (const p of [ana, luis]) expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({ recipientUserId: p.id, message: expect.objectContaining({ subject: expect.stringContaining('Campaña'), to: { name: p.name, email: p.email } }) }));
});
it('handles punctuation before a full name and queues mail after the response', async () => {
  const deliver = await prepare({ ...notice, body: '¿@Ana López, lo revisas?' }, tx);
  expect(deliver).toBeDefined();
  expect(sendEmail).not.toHaveBeenCalled();
  await deliver?.();
  expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({ recipientUserId: ana.id }));
});
it('notifies the parent author without a mention; does not notify former participants', async () => {
  await notifyProjectChat({ ...notice, body: 'Claro', parentAuthorId: 11 });
  await notifyProjectChat({ ...notice, body: 'Gracias', parentAuthorId: 99 });
  expect(sendEmail).toHaveBeenCalledTimes(1);
  expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({ recipientUserId: 11, message: expect.objectContaining({ subject: expect.stringContaining('respondieron') }) }));
});
it('resolves a unique email even when another participant uses it as a name', async () => {
  (getChatPeople as jest.Mock).mockResolvedValue([ana, { ...luis, name: ana.email }]);
  await notifyProjectChat({ ...notice, body: '@ana@example.org' });
  expect(sendEmail).toHaveBeenCalledTimes(1);
  expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({ recipientUserId: ana.id }));
});
it('does not match a name inside an address or an ambiguous name', async () => {
  (getChatPeople as jest.Mock).mockResolvedValue([ana, luis, { ...ana, id: 14, email: 'ana2@example.org' }]);
  await notifyProjectChat({ ...notice, body: 'contacto@Luis.org @Ana López @luis@example.org.mx' });
  expect(sendEmail).not.toHaveBeenCalled();
});
