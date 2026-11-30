'use client';

import { useRef, useState } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { get, post } from '@/lib/services/apiService';
import type { ChatMessage, ProjectChat } from '@/lib/queries/projectChat';

export function ProjectChatTab({ projectId }: { projectId: number }) {
  const endpoint = `projects/${projectId}/chat`;
  const [body, setBody] = useState('');
  const [parent, setParent] = useState<ChatMessage | null>(null);
  const [notice, setNotice] = useState('');
  const input = useRef<HTMLTextAreaElement>(null);
  const chat = useQuery({ queryKey: ['project-chat', projectId], refetchInterval: 5000, queryFn: async () => {
    const res = await get<ProjectChat>(endpoint);
    if (!res.ok || !res.data) throw new Error(res.error || 'No se pudo cargar el chat');
    return res.data;
  } });
  const send = useMutation({ mutationFn: async () => {
    const res = await post<{ warning?: string }>(endpoint, { body: body.trim(), replyTo: parent?.id ?? null });
    if (!res.ok) throw new Error(res.error || 'No se pudo enviar el mensaje');
    return res.data?.warning;
  }, onSuccess: async warning => {
    setBody(''); setParent(null); setNotice(warning ?? 'Mensaje enviado');
    await chat.refetch();
  } });

  if (!chat.data) return <p role="status">{chat.error?.message || 'Cargando conversación…'}</p>;
  const { messages, people } = chat.data;
  const byId = new Map(messages.map(message => [message.id, message]));
  const fragment = body.match(/(?:^|\s)@([^\s]*)$/)?.[1];
  const matches = fragment === undefined ? [] : people.filter(p =>
    `${p.name} ${p.email}`.toLowerCase().includes(fragment.toLowerCase())).slice(0, 8);

  return <section aria-label="Chat del proyecto" className="flex flex-col gap-4">
    <h2 className="text-lg font-semibold">Chat del proyecto</h2>
    <div className="flex max-h-[55vh] flex-col gap-3 overflow-y-auto" aria-label="Historial de mensajes">
      {!messages.length && <p className="text-muted-foreground">Todavía no hay mensajes. Escribe la primera actualización.</p>}
      {messages.map(message => {
        const original = message.reply_to ? byId.get(message.reply_to) : null;
        return <article key={message.id} className="group rounded-md border p-3" tabIndex={0}>
          <div className="flex flex-wrap items-center gap-2">
            <strong>{message.author_name}</strong>
            <time className="text-xs text-muted-foreground" dateTime={message.created_at}>{new Date(message.created_at).toLocaleString('es')}</time>
            <Button type="button" size="sm" variant="ghost" disabled={send.isPending}
              className="ml-auto [@media(hover:hover)]:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"
              onClick={() => { setParent(message); input.current?.focus(); }}>Responder</Button>
          </div>
          {original && <blockquote className="truncate border-l-2 pl-2 text-sm text-muted-foreground">En respuesta a {original.author_name}: {original.body}</blockquote>}
          <p className="whitespace-pre-wrap break-words">{message.body}</p>
        </article>;
      })}
    </div>
    <form className="flex flex-col gap-2" onSubmit={e => { e.preventDefault(); if (body.trim() && !send.isPending) { setNotice(''); send.mutate(); } }}>
      {parent && <div className="flex items-center gap-2 text-sm"><span className="truncate">Respondiendo a {parent.author_name}: {parent.body}</span>
        <Button type="button" variant="ghost" size="sm" disabled={send.isPending} onClick={() => setParent(null)}>Cancelar respuesta</Button></div>}
      <label htmlFor="project-chat-body">Mensaje</label>
      <Textarea ref={input} id="project-chat-body" value={body} maxLength={4000} disabled={send.isPending}
        placeholder="Escribe una actualización. Usa @ para mencionar a alguien." onChange={e => setBody(e.target.value)} />
      {matches.length > 0 && <ul aria-label="Personas que puedes mencionar" className="rounded-md border">
        {matches.map(p => <li key={p.id}><Button type="button" variant="ghost" disabled={send.isPending} onClick={() => {
          setBody(body.slice(0, body.length - (fragment?.length ?? 0)) + p.email + ' '); input.current?.focus();
        }}>{p.name} · {p.email}</Button></li>)}
      </ul>}
      <Button type="submit" className="self-end" disabled={send.isPending || !body.trim()}>{send.isPending ? 'Enviando…' : 'Enviar'}</Button>
      {send.error && <p role="alert">{send.error.message}</p>}
      <p role="status">{notice}</p>
    </form>
  </section>;
}
