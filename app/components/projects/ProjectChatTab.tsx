'use client';

import { Fragment, useCallback, useEffect, useId, useRef, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ImageIcon, RefreshCw, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ChatComposer, renderMentions } from './ChatComposer';
import { ChatMediaDialog, ChatMediaPreview, ChatMediaStage, type DraftAttachment } from './ChatMediaPreview';
import { get, post } from '@/lib/services/apiService';
import { uploadProjectImage } from '@/lib/services/uploadProjectImage';
import { PROJECT_IMAGE_ACCEPT, validateImageFile } from '@/lib/project-image-files';
import { chatInboxKey } from '@/lib/services/chatInbox';
import type { ChatMessage, ProjectChat } from '@/lib/queries/projectChat';

const RECENT_MESSAGES = 10;
const MAX_CHAT_IMAGES = 4;

const dayFormat = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'long', year: 'numeric' });
const timeFormat = new Intl.DateTimeFormat('es', { hour: '2-digit', minute: '2-digit' });

function replyPreview(message: ChatMessage) {
  return message.body || ((message.images?.length ?? 0) > 1 ? 'Imágenes adjuntas' : 'Imagen adjunta');
}

export function ProjectChatTab({ projectId, currentUserId }: { projectId: number; currentUserId?: number }) {
  const endpoint = `projects/${projectId}/chat`;
  const [body, setBody] = useState('');
  const [attachments, setAttachments] = useState<DraftAttachment[]>([]);
  const [attachmentError, setAttachmentError] = useState('');
  const [parent, setParent] = useState<ChatMessage | null>(null);
  const [notice, setNotice] = useState('');
  const [showOlder, setShowOlder] = useState(false);
  const [readFailed, setReadFailed] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [selectedUrl, setSelectedUrl] = useState<string>();
  const [viewer, setViewer] = useState<{ src: string; label: string } | null>(null);
  const historyId = useId();
  const history = useRef<HTMLDivElement>(null);
  const followLatest = useRef(true);
  const input = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const viewerTrigger = useRef<HTMLButtonElement>(null);
  const previewUrls = useRef(new Set<string>());
  const readAttempts = useRef(new Map<number, 'pending' | 'confirmed' | 'failed'>());
  const queryClient = useQueryClient();

  useEffect(() => {
    const urls = previewUrls.current;
    return () => {
      for (const url of urls) URL.revokeObjectURL(url);
      urls.clear();
    };
  }, []);

  function releasePreview(url: string) {
    if (previewUrls.current.delete(url)) URL.revokeObjectURL(url);
  }

  function openPicker() {
    picker.current?.click();
  }
  const chat = useQuery({ queryKey: ['project-chat', projectId], refetchOnMount: 'always', refetchInterval: 30_000, refetchIntervalInBackground: false, queryFn: async () => {
    const res = await get<ProjectChat>(endpoint);
    if (!res.ok || !res.data) throw new Error(res.error || 'No se pudo cargar el chat');
    return res.data;
  } });
  const send = useMutation({ mutationFn: async ({ body, replyTo, pending }: {
    body: string; replyTo: number | null; pending: DraftAttachment[];
  }) => {
    const imageIds: number[] = [];
    for (const attachment of pending) {
      let imageId = attachment.imageId;
      if (imageId === undefined) {
        const image = await uploadProjectImage(projectId, 'chat', attachment.file);
        imageId = image.id;
        // Keep each completed upload even if a later upload or the send fails.
        setAttachments(items => items.map(item => item === attachment ? { ...item, imageId: image.id } : item));
      }
      imageIds.push(imageId);
    }
    const res = await post<{ warning?: string }>(endpoint, imageIds.length ? { body, replyTo, imageIds } : { body, replyTo });
    if (!res.ok) throw new Error(res.error || 'No se pudo enviar el mensaje');
    return res.data?.warning;
  }, onSuccess: async (warning, { pending }) => {
    followLatest.current = true;
    for (const attachment of pending) releasePreview(attachment.previewUrl);
    setBody(''); setParent(null); setAttachments([]); setNotice(warning ?? '');
    setPreviewOpen(false);
    setSelectedUrl(undefined);
    await chat.refetch();
  } });
  const text = body.trim();
  const canSend = !send.isPending && (text.length > 0 || attachments.length > 0);
  const activeAttachment = attachments.find(item => item.previewUrl === selectedUrl) ?? attachments[0];

  function submitDraft() {
    if (!canSend) return;
    if (attachments.length && !previewOpen) {
      setPreviewOpen(true);
      return;
    }
    setNotice('');
    setAttachmentError('');
    send.mutate({ body: text, replyTo: parent?.id ?? null, pending: attachments });
  }

  function addImages(files: FileList) {
    if (send.isPending || !files.length) return;
    if (attachments.length + files.length > MAX_CHAT_IMAGES) {
      setAttachmentError(`Adjunta hasta ${MAX_CHAT_IMAGES} imágenes por mensaje`);
      return;
    }
    const selected = Array.from(files);
    for (const file of selected) {
      const error = validateImageFile(file);
      if (error) {
        setAttachmentError(error);
        return;
      }
    }
    const added = selected.map(file => {
      const previewUrl = URL.createObjectURL(file);
      previewUrls.current.add(previewUrl);
      return { file, previewUrl };
    });
    setAttachments([...attachments, ...added]);
    setPreviewOpen(true);
    setAttachmentError('');
  }

  function removeImage(url: string) {
    releasePreview(url);
    setAttachments(items => items.filter(item => item.previewUrl !== url));
    setSelectedUrl(undefined);
    setAttachmentError('');
    if (attachments.length === 1) setPreviewOpen(false);
  }

  const latest = chat.data?.messages.at(-1)?.id;
  const scrollToLatest = useCallback(() => {
    const el = history.current;
    if (el && followLatest.current) el.scrollTop = el.scrollHeight;
  }, []);
  useEffect(() => { scrollToLatest(); }, [latest, scrollToLatest]);

  const acknowledge = useCallback(async (messages: ChatMessage[], retryIds?: ReadonlySet<number>) => {
    const panel = history.current;
    if (currentUserId == null || !panel?.isConnected || panel.closest('[hidden]') || document.visibilityState !== 'visible') return;

    const attempts = readAttempts.current;
    const messageIds: number[] = [];
    for (const message of messages) {
      const status = attempts.get(message.id);
      const eligible = retryIds ? status === 'failed' && retryIds.has(message.id) : status === undefined;
      if (message.author_id === currentUserId || !eligible) continue;
      attempts.set(message.id, 'pending');
      messageIds.push(message.id);
    }
    if (!messageIds.length) return;

    const res = await post<{ ok: true }>(`${endpoint}/read`, { messageIds });
    const confirmed = res.ok && res.data?.ok === true;
    for (const id of messageIds) attempts.set(id, confirmed ? 'confirmed' : 'failed');
    if (!confirmed) {
      setReadFailed(true);
      return;
    }
    if (retryIds) setReadFailed([...attempts.values()].includes('failed'));
    await queryClient.invalidateQueries({ queryKey: chatInboxKey });
  }, [currentUserId, endpoint, queryClient]);

  // Cached or prefetched history is not proof that this open chat passed the access check.
  const loadedMessages = chat.isFetchedAfterMount && chat.isSuccess ? chat.data.messages : undefined;
  useEffect(() => {
    if (!loadedMessages?.length) return;

    const markVisibleChat = () => void acknowledge(loadedMessages);
    markVisibleChat();
    document.addEventListener('visibilitychange', markVisibleChat);
    return () => document.removeEventListener('visibilitychange', markVisibleChat);
  }, [acknowledge, loadedMessages]);

  async function reloadChat() {
    // Only retry failures that existed when the user clicked.
    const retryIds = new Set<number>();
    for (const [id, status] of readAttempts.current) {
      if (status === 'failed') retryIds.add(id);
    }
    const refreshed = await chat.refetch();
    if (refreshed.isSuccess && retryIds.size) {
      await acknowledge(refreshed.data.messages, retryIds);
    }
  }

  const reloadButton = <Button type="button" variant="outline" size="icon" aria-label="Recargar chat" title="Recargar chat"
    onClick={() => void reloadChat()} disabled={chat.isFetching} aria-busy={chat.isFetching}>
    <RefreshCw aria-hidden="true" className={chat.isFetching ? 'motion-safe:animate-spin' : undefined} />
  </Button>;
  if (!chat.data) return <div><p role="status">{chat.error?.message || 'Cargando conversación…'}</p>{chat.isError && reloadButton}</div>;
  const today = new Date().toDateString();
  const { messages, people } = chat.data;
  const olderCount = Math.max(0, messages.length - RECENT_MESSAGES);
  const visibleMessages = showOlder ? messages : messages.slice(olderCount);
  const names = people.map(p => p.name.trim()).filter(Boolean).sort((a, b) => b.length - a.length)
    .map(name => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const email = String.raw`[^\s@(),;:"<>]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+`;
  const mention = new RegExp(String.raw`(?<![^\s¿¡,;:()«“"'])(@(?:${[email, ...names].join('|')}))(?![\p{L}\p{N}_@+-]|\.[\p{L}\p{N}])`, 'iu');
  const byId = new Map(messages.map(message => [message.id, message]));
  const composer = <ChatComposer input={input} body={body} onChange={setBody} mention={mention} people={people}
    caption={previewOpen} pending={send.isPending} canSend={canSend} onSubmit={submitDraft}
    onPick={previewOpen ? undefined : openPicker} onPasteFiles={addImages}
    sendLabel={!previewOpen && attachments.length > 0 ? 'Revisar y enviar imágenes' : 'Enviar'}>
    {parent && <div className="flex min-w-0 items-center gap-2 rounded-xl bg-muted/60 pl-3 text-sm">
      <span className="min-w-0 flex-1 truncate">Respondiendo a {parent.author_name}: {replyPreview(parent)}</span>
      <Button type="button" variant="ghost" size="icon" className="size-11 rounded-full" disabled={send.isPending}
        aria-label="Cancelar respuesta" title="Cancelar respuesta" onClick={() => { setParent(null); input.current?.focus(); }}>
        <X aria-hidden="true" />
      </Button>
    </div>}
    {!previewOpen && attachments.length > 0 && <p className="flex items-center gap-1.5 px-2 text-xs font-medium text-muted-foreground">
      <ImageIcon className="size-4" aria-hidden="true" />
      {attachments.length === 1 ? '1 imagen pendiente' : `${attachments.length} imágenes pendientes`}
    </p>}
    {attachmentError && <p role="alert" className="text-sm text-destructive">{attachmentError}</p>}
    {send.error && <p role="alert" className="text-sm text-destructive">{send.error.message}</p>}
    {notice && <p role="status" className="text-sm text-muted-foreground">{notice}</p>}
  </ChatComposer>;

  return <section aria-label="Chat del proyecto" className="mx-auto flex w-full min-w-0 max-w-[800px] flex-col gap-4 rounded-lg border border-border p-3 sm:p-5">
    <header className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold">Chat del proyecto</h2>{reloadButton}</header>
    {chat.isRefetchError && <p role="alert">No se pudo actualizar el chat. Se muestra el último historial cargado.</p>}
    {readFailed && <p role="alert">No se pudieron marcar los mensajes como leídos. Usa «Recargar chat» para reintentar.</p>}
    {olderCount > 0 && <Button type="button" variant="outline" size="sm" className="self-start" aria-controls={historyId} aria-expanded={showOlder}
      onClick={() => { setShowOlder(!showOlder); if (history.current) history.current.scrollTop = 0; }}>
      {showOlder ? 'Ocultar anteriores' : `Ver ${olderCount} ${olderCount === 1 ? 'mensaje anterior' : 'mensajes anteriores'}`}
    </Button>}
    <div id={historyId} ref={history} onScroll={({ currentTarget: el }) => { followLatest.current = el.scrollHeight - el.scrollTop - el.clientHeight < 16; }} className="flex h-[min(420px,55dvh)] flex-col gap-3 overflow-y-auto" aria-label="Historial de mensajes">
      {!messages.length && <p className="text-muted-foreground">Todavía no hay mensajes. Escribe la primera actualización.</p>}
      {visibleMessages.map((message, i) => {
        const at = new Date(message.created_at);
        const day = at.toDateString();
        const firstOfDay = !i || day !== new Date(visibleMessages[i - 1].created_at).toDateString();
        const own = currentUserId != null && message.author_id === currentUserId;
        const original = message.reply_to ? byId.get(message.reply_to) : null;
        return <Fragment key={message.id}>
          {firstOfDay && <h3 className="flex items-center gap-3 text-xs font-semibold text-muted-foreground before:flex-1 before:border-t after:flex-1 after:border-t">{day === today ? 'Hoy' : dayFormat.format(at)}</h3>}
          <article className={`group min-w-0 rounded-md border p-3 ${message.images?.length ? 'max-w-[min(86%,26rem)]' : 'max-w-[86%]'} ${own ? 'self-end rounded-br-sm bg-muted' : 'self-start rounded-bl-sm'}`} tabIndex={0}>
          <div className="flex flex-wrap items-center gap-2">
            <strong>{own ? 'Tú' : message.author_name}</strong>
            <time className="text-xs text-muted-foreground" dateTime={message.created_at}>{timeFormat.format(at)}</time>
            <Button type="button" size="sm" variant="ghost" disabled={send.isPending}
              className="ml-auto h-11 [@media(hover:hover)]:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"
              onClick={() => { setParent(message); input.current?.focus(); }}>Responder</Button>
          </div>
          {original && <blockquote className="truncate border-l-2 pl-2 text-sm text-muted-foreground">En respuesta a {original.author_name}: {replyPreview(original)}</blockquote>}
          {message.body && <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{renderMentions(message.body, mention,
            'box-decoration-clone rounded-full border border-violet-400 bg-violet-50 px-1.5 font-medium text-violet-900 dark:border-violet-400 dark:bg-violet-200 dark:text-violet-950')}</p>}
          {message.images?.length ? <div className="mt-2 flex flex-wrap items-start gap-2">
            {message.images.map((image, index) => {
              const label = `Imagen adjunta ${index + 1}`;
              return <Button key={image.id} type="button" variant="ghost"
                className="h-auto min-h-11 min-w-11 max-w-full cursor-zoom-in overflow-hidden rounded-xl p-0"
                aria-label={`Ampliar imagen adjunta ${index + 1}`} aria-haspopup="dialog"
                onClick={e => { viewerTrigger.current = e.currentTarget; setViewer({ src: image.url, label }); }}>
                {/* Request the private image directly with the viewer's session cookie. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={image.url} alt={label} loading="lazy" onLoad={scrollToLatest}
                  className="block h-auto max-h-72 w-auto max-w-full rounded-xl object-contain" />
              </Button>;
            })}
          </div> : null}
        </article></Fragment>;
      })}
    </div>
    <input ref={picker} type="file" hidden aria-label="Adjuntar imágenes" accept={PROJECT_IMAGE_ACCEPT} multiple
      disabled={send.isPending} onChange={e => {
        const { files } = e.currentTarget;
        if (files) addImages(files);
        e.currentTarget.value = '';
      }} />
    {!previewOpen && composer}
    {activeAttachment && <ChatMediaPreview open={previewOpen} active={activeAttachment} images={attachments}
      pending={send.isPending} onSelect={setSelectedUrl} onRemove={removeImage}
      onPick={attachments.length < MAX_CHAT_IMAGES ? openPicker : undefined}
      onClose={() => setPreviewOpen(false)} restoreFocus={() => input.current?.focus()}>
      {previewOpen && composer}
    </ChatMediaPreview>}
    <ChatMediaDialog open={viewer !== null} onClose={() => setViewer(null)} restoreFocus={() => viewerTrigger.current?.focus()}
      title={viewer?.label ?? ''} description="Vista ampliada de la imagen del mensaje." closeLabel="Cerrar imagen">
      {viewer && <ChatMediaStage src={viewer.src} alt={viewer.label} />}
    </ChatMediaDialog>
  </section>;
}
