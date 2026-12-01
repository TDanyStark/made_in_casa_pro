import { get } from '@/lib/services/apiService';

export const chatInboxKey = ['chat-inbox'] as const;
export type ChatInboxView = 'unread' | 'all';

type ChatInboxConversation = {
  projectId: number;
  projectTitle: string;
  authorName: string;
  body: string;
  createdAt: string;
  unreadCount: number;
};

export async function getChatInbox(view: ChatInboxView): Promise<ChatInboxConversation[]> {
  const res = await get<{ conversations: ChatInboxConversation[] }>(`chat-inbox?view=${view}`);
  if (!res.ok || !Array.isArray(res.data?.conversations)) {
    throw new Error('No se pudieron cargar las conversaciones.');
  }
  return res.data.conversations;
}

export async function getChatInboxCount(): Promise<number> {
  const res = await get<{ count: number }>('chat-inbox?view=count');
  if (!res.ok || typeof res.data?.count !== 'number') {
    throw new Error('No se pudo cargar el número de mensajes sin leer.');
  }
  return res.data.count;
}
