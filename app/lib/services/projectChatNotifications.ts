import { db } from '@/lib/db';
import type { DbTransaction } from '@/lib/db/types';
import { getChatPeople, type ChatPerson } from '@/lib/queries/projectChat';
import { createNotificationEvent } from '@/lib/queries/notificationEvents';
import { appUrl, escapeHtml, paragraph, primaryButton } from '@/lib/email/templates/components';
import { MAX_RETRY_COUNT } from '@/lib/queries/notificationDeliveries';
import { resendExistingDelivery, sendEmail } from '@/lib/services/email/emailService';

// Match complete @names or @addresses, longest first. A duplicate display name
// is ambiguous: selecting the email in the composer resolves it to one person.
function mentionedPeople(body: string, people: ChatPerson[]) {
  const aliases = new Map<string, number | null>();
  for (const person of people) {
    const key = person.name.trim().toLowerCase();
    if (key) aliases.set(key, aliases.has(key) ? null : person.id);
  }
  for (const person of people) aliases.set(person.email.trim().toLowerCase(), person.id);
  const ids = new Set<number>();
  if (!aliases.size) return ids;
  const alternatives = [...aliases.keys()].sort((a, b) => b.length - a.length)
    .map(alias => alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  // Consume an entire address, even an unknown one, before considering name aliases.
  const address = String.raw`[^\s@(),;:"<>]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+`;
  const pattern = new RegExp(`(?:^|[\\s¿¡,;:()«“"\'])@(${address}|${alternatives})(?![\\p{L}\\p{N}_@+-]|\\.[\\p{L}\\p{N}])`, 'giu');
  for (const match of body.matchAll(pattern)) {
    const id = aliases.get(match[1].toLowerCase());
    if (id) ids.add(id);
  }
  return ids;
}

export async function notifyProjectChat(input: { projectId: number; title: string; authorId: number; messageId: number; body: string; parentAuthorId: number | null }, tx: Pick<DbTransaction, 'execute'>) {
  if (!input.body.includes('@') && !input.parentAuthorId) return;
  const people = await getChatPeople(input.projectId, tx);
  const mentioned = mentionedPeople(input.body, people);
  const recipients = people.filter(p => p.id !== input.authorId && (mentioned.has(p.id) || p.id === input.parentAuthorId));
  const sends: Array<() => ReturnType<typeof sendEmail>> = [];
  for (const person of recipients) {
    const reply = person.id === input.parentAuthorId;
    const event = await createNotificationEvent({ event_type: reply ? 'project.chat.reply' : 'project.chat.mention', project_id: input.projectId, actor_user_id: input.authorId, metadata: { message_id: input.messageId, recipient_user_id: person.id } }, tx);
    sends.push(() => sendChatNotice(event.id, input.projectId, input.title, input.authorId, person, reply));
  }
  return async () => { await Promise.allSettled(sends.map(send => send())); };
}

function sendChatNotice(eventId: number, projectId: number, title: string, senderUserId: number | null, person: ChatPerson, reply: boolean, deliveryId?: number) {
  const subject = `${reply ? 'Te respondieron' : 'Te mencionaron'} en el chat de ${title.replace(/[\r\n]+/g, ' ')}`;
  const href = `${appUrl()}/projects/${projectId}?tab=chat`;
  const message = { to: { name: person.name, email: person.email }, subject,
    text: `${subject}.\n${href}`, html: paragraph(escapeHtml(subject)) + primaryButton('Abrir chat', escapeHtml(href)) };
  return deliveryId ? resendExistingDelivery(deliveryId, message, { projectId }) :
    sendEmail({ eventId, projectId, senderUserId, recipientUserId: person.id, message });
}

// The existing chat poll also consumes committed events missed by a terminated
// POST process. sendEmail claims each event/recipient before transport.
export async function replayProjectChat(projectId: number, title: string, people: ChatPerson[]) {
  const { rows } = await db.execute({
    sql: `SELECT e.id, e.event_type, e.actor_user_id, (e.metadata->>'recipient_user_id')::integer AS recipient_id
          FROM notification_events e WHERE e.project_id = $1
          AND e.event_type IN ('project.chat.reply', 'project.chat.mention')
          AND NOT EXISTS (SELECT 1 FROM notification_deliveries d WHERE d.event_id = e.id)
          ORDER BY e.id`,
    args: [projectId],
  });
  const eligible = new Map(people.map(p => [p.id, p]));
  await Promise.allSettled(rows.map(async row => {
    const person = eligible.get(Number(row.recipient_id));
    if (person) await sendChatNotice(Number(row.id), projectId, title, row.actor_user_id == null ? null : Number(row.actor_user_id), person, row.event_type === 'project.chat.reply');
  }));
}

/** Scheduled recovery. Provider acceptance without an acknowledgement is ambiguous:
 * bounded retries favour delivery and may repeat an email in that narrow window.
 */
export async function retryChatDeliveries() {
  await db.execute({
    sql: `UPDATE notification_deliveries d SET status = 'failed', retry_count = retry_count + 1,
              error = 'Intento interrumpido sin confirmación', last_attempt_at = now()
          FROM notification_events e WHERE d.event_id = e.id
            AND e.event_type IN ('project.chat.mention','project.chat.reply')
            AND d.status = 'pending' AND coalesce(d.last_attempt_at,d.created_at) < now() - interval '30 minutes'`,
  });
  const { rows } = await db.execute({
    sql: `SELECT e.id, e.project_id, p.title, e.actor_user_id, e.event_type,
            (e.metadata->>'recipient_user_id')::integer AS recipient_id, d.id AS delivery_id
          FROM notification_events e JOIN projects p ON p.id = e.project_id
          LEFT JOIN notification_deliveries d ON d.event_id = e.id
          WHERE e.event_type IN ('project.chat.mention','project.chat.reply')
            AND (d.id IS NULL OR (d.status = 'failed' AND d.retry_count < $1))
          ORDER BY e.id`,
    args: [MAX_RETRY_COUNT],
  });
  let failed = 0;
  for (const row of rows) {
    const project = Number(row.project_id);
    const person = (await getChatPeople(project)).find(p => p.id === Number(row.recipient_id));
    if (!person) continue;
    try {
      await sendChatNotice(Number(row.id), project, String(row.title), row.actor_user_id == null ? null : Number(row.actor_user_id),
        person, row.event_type === 'project.chat.reply', row.delivery_id == null ? undefined : Number(row.delivery_id));
    } catch { failed++; }
  }
  return { failed };
}
