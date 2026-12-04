import { useId, useRef, type ReactNode, type RefObject } from 'react';
import { LoaderCircle, Plus, SendHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import type { ChatPerson } from '@/lib/queries/projectChat';

const DRAFT_LAYOUT = 'whitespace-pre-wrap [overflow-wrap:break-word] [scrollbar-gutter:stable] px-3.5 py-[9px] text-base leading-6 md:text-sm md:leading-6';

export function renderMentions(body: string, mention: RegExp, className: string) {
  return body.split(mention).map((part, i) => i % 2 === 0 ? part :
    <mark key={i} className={className}>{part}</mark>);
}

export function ChatComposer({ input, body, onChange, mention, people, caption, pending, canSend, onSubmit,
  sendLabel = 'Enviar', onPick, onPasteFiles, children }: {
  input: RefObject<HTMLTextAreaElement | null>;
  body: string;
  onChange: (body: string) => void;
  mention: RegExp;
  people: ChatPerson[];
  caption: boolean;
  pending: boolean;
  canSend: boolean;
  onSubmit: () => void;
  sendLabel?: string;
  onPick?: () => void;
  onPasteFiles: (files: FileList) => void;
  children?: ReactNode;
}) {
  const fieldId = useId();
  const highlight = useRef<HTMLDivElement>(null);
  const fragment = body.match(/(?:^|\s)@([^\s]*)$/)?.[1];
  const matches = fragment === undefined ? [] : people.filter(p =>
    `${p.name} ${p.email}`.toLowerCase().includes(fragment.toLowerCase())).slice(0, 8);

  return <form className="flex min-w-0 flex-col gap-2" onSubmit={e => { e.preventDefault(); onSubmit(); }}>
    {children}
    {matches.length > 0 && <ul aria-label="Personas que puedes mencionar" className="max-h-36 overflow-y-auto rounded-xl border bg-background p-1">
      {matches.map(p => <li key={p.id}>
        <Button type="button" variant="ghost" className="h-11 w-full justify-start px-2" disabled={pending} onClick={() => {
          onChange(body.slice(0, body.length - (fragment?.length ?? 0)) + p.email + ' ');
          input.current?.focus();
        }}><span className="truncate">{p.name} · {p.email}</span></Button>
      </li>)}
    </ul>}
    <div className="flex min-w-0 items-end gap-2">
      {onPick && <Button type="button" variant="ghost" size="icon" className="size-11 rounded-full bg-muted text-foreground"
        onClick={onPick} disabled={pending} title="Adjuntar imágenes">
        <Plus aria-hidden="true" className="size-5" /><span className="sr-only">Adjuntar imágenes</span>
      </Button>}
      <div className="relative min-w-0 flex-1 rounded-[1.375rem] bg-muted/50">
        <label htmlFor={fieldId} className="sr-only">{caption ? 'Pie de foto' : 'Mensaje'}</label>
        {/* The mirror paints mention backgrounds without replacing native text, caret or selection. */}
        <div ref={highlight} aria-hidden="true"
          className={`pointer-events-none absolute inset-0 select-none overflow-hidden rounded-[inherit] border border-transparent text-transparent forced-colors:hidden ${DRAFT_LAYOUT}`}>
          {renderMentions(body, mention, 'box-decoration-clone rounded-sm bg-violet-200 text-transparent dark:bg-violet-400/40')}
          {body.endsWith('\n') ? '\u200b' : null}
        </div>
        <Textarea ref={input} id={fieldId} rows={1}
          className={`relative block max-h-28 min-h-11 resize-none overflow-y-auto rounded-[inherit] shadow-none dark:bg-transparent ${DRAFT_LAYOUT}`}
          value={body} maxLength={4000} disabled={pending} placeholder={caption ? 'Añade un pie de foto…' : 'Escribe un mensaje…'}
          onChange={e => onChange(e.target.value)} onPaste={e => {
            const files = e.clipboardData.files;
            if (!files.length) return;
            e.preventDefault();
            onPasteFiles(files);
          }} onScroll={e => { if (highlight.current) highlight.current.scrollTop = e.currentTarget.scrollTop; }} />
      </div>
      <Button type="submit" size="icon" className="size-11 rounded-full bg-emerald-400 text-emerald-950 hover:bg-emerald-300 disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100" disabled={!canSend} aria-busy={pending}
        aria-label={pending ? 'Enviando…' : sendLabel} title={pending ? 'Enviando…' : sendLabel}>
        {pending ? <LoaderCircle aria-hidden="true" className="size-5 motion-safe:animate-spin" /> : <SendHorizontal aria-hidden="true" className="size-5" />}
      </Button>
    </div>
  </form>;
}
