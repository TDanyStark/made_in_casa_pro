import { after } from 'next/server';
import { getChatPeople, type ChatPerson } from '@/lib/queries/projectChat';
import { createNotificationEvent } from '@/lib/queries/notificationEvents';
import { appUrl, escapeHtml, paragraph, primaryButton } from '@/lib/email/templates/components';
import { sendEmail } from '@/lib/services/email/emailService';

// Match complete @names or @addresses, longest first. A duplicate display name
// is ambiguous: selecting the email in the composer resolves it to one person.
function mentionedPeople(body: string, people: ChatPerson[]) {
  const aliases = new Map<string, number | null>();
  for (const person of people) {
    for (const alias of [person.name, person.email]) {
      const key = alias.trim().toLowerCase();
      if (key) aliases.set(key, aliases.has(key) && aliases.get(key) !== person.id ? null : person.id);
    }
  }
  const ids = new Set<number>();
  if (!aliases.size) return ids;
  const alternatives = [...aliases.keys()].sort((a, b) => b.length - a.length)
    .map(alias => alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const pattern = new RegExp(`(?:^|[\\s¿¡,;:()«“])@(${alternatives})(?![\\p{L}\\p{N}_@+-]|\\.[\\p{L}\\p{N}])`, 'giu');
  for (const match of body.matchAll(pattern)) {
    const id = aliases.get(match[1].toLowerCase());
    if (id) ids.add(id);
  }
  return ids;
}

export async function notifyProjectChat(input: { projectId: number; title: string; authorId: number; messageId: number; body: string; parentAuthorId: number | null }) {
  if (!input.body.includes('@') && !input.parentAuthorId) return;
  const people = await getChatPeople(input.projectId);
  const mentioned = mentionedPeople(input.body, people);
  const recipients = people.filter(p => p.id !== input.authorId && (mentioned.has(p.id) || p.id === input.parentAuthorId));
  const deliveries = await Promise.allSettled(recipients.map(async person => {
    const reply = person.id === input.parentAuthorId;
    const event = await createNotificationEvent({ event_type: reply ? 'project.chat.reply' : 'project.chat.mention', project_id: input.projectId, actor_user_id: input.authorId, metadata: { message_id: input.messageId, recipient_user_id: person.id } });
    const subject = `${reply ? 'Te respondieron' : 'Te mencionaron'} en el chat de ${input.title.replace(/[\r\n]+/g, ' ')}`;
    const href = `${appUrl()}/projects/${input.projectId}?tab=chat`;
    // The event records the intended recipient before acknowledging the post.
    // Next runs transport after the response; SMTP latency cannot hide a saved ID.
    after(async () => { await sendEmail({ eventId: event.id, projectId: input.projectId, recipientUserId: person.id, senderUserId: input.authorId,
      message: { to: { name: person.name, email: person.email }, subject,
        text: `${subject}.\n${href}`, html: paragraph(escapeHtml(subject)) + primaryButton('Abrir chat', escapeHtml(href)) } }); });
  }));
  if (deliveries.some(result => result.status === 'rejected')) throw new Error('No se entregaron todos los avisos del chat');
}
