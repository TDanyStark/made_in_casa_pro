jest.mock('@/lib/db', () => ({ db: { execute: jest.fn() } }));
jest.mock('@/lib/queries/projectChat', () => ({ getChatPeople: jest.fn() }));
jest.mock('@/lib/services/email/emailService', () => ({ sendEmail: jest.fn(), resendExistingDelivery: jest.fn() }));
import { db } from '@/lib/db';
import { getChatPeople } from '@/lib/queries/projectChat';
import { sendEmail, resendExistingDelivery } from '@/lib/services/email/emailService';
import { retryChatDeliveries } from '@/lib/services/projectChatNotifications';
beforeEach(() => jest.clearAllMocks());
it('rechecks access between successive deliveries', async () => {
  const event = { project_id: 3, title: 'Uno', actor_user_id: 5, event_type: 'project.chat.reply' };
  const first = { id: 2, name: 'Ana', email: 'ana@example.org' };
  const second = { id: 3, name: 'Luis', email: 'luis@example.org' };
  let roster = [first, second];
  (db.execute as jest.Mock).mockResolvedValueOnce({rows: []}).mockResolvedValueOnce({rows: [
    { ...event, id: 1, recipient_id: 2, delivery_id: 9 }, { ...event, id: 2, recipient_id: 3, delivery_id: 10 },
  ]});
  (getChatPeople as jest.Mock).mockImplementation(async () => roster);
  (resendExistingDelivery as jest.Mock).mockImplementation(async () => { roster = [first]; });
  await retryChatDeliveries();
  expect(resendExistingDelivery).toHaveBeenCalledTimes(1);
  expect(resendExistingDelivery).toHaveBeenCalledWith(9, expect.anything(), { projectId: 3 });
});
it('dispatches unclaimed notices and retries recorded failures without a chat GET', async () => {
  const e = { id: 1, project_id: 3, title: 'Uno', recipient_id: 2, actor_user_id: 5, event_type: 'project.chat.reply' };
  (db.execute as jest.Mock).mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [e, { ...e, id: 2, delivery_id: 9 }, { ...e, id: 3, recipient_id: 101 }] });
  (getChatPeople as jest.Mock).mockResolvedValue([{ id: 2, name: 'Ana', email: 'ana@example.org' }]);
  await retryChatDeliveries();
  expect(sendEmail).toHaveBeenCalledTimes(1);
  expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({ eventId: 1, recipientUserId: 2 }));
  expect(resendExistingDelivery).toHaveBeenCalledTimes(1);
  expect(resendExistingDelivery).toHaveBeenCalledWith(9, expect.objectContaining({ to: { name: 'Ana', email: 'ana@example.org' } }), { projectId: 3 });
});
