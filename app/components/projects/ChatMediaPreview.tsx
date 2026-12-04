import { Content } from '@radix-ui/react-dialog';
import { Plus, Trash2, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogDescription, DialogOverlay, DialogPortal, DialogTitle } from '@/components/ui/dialog';

export type DraftAttachment = { file: File; previewUrl: string; imageId?: number };

export function ChatMediaDialog({ open, onClose, restoreFocus, title, description, closeLabel, actions, children }: {
  open: boolean;
  onClose: () => void;
  restoreFocus: () => void;
  title: string;
  description: string;
  closeLabel: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return <Dialog open={open} onOpenChange={value => { if (!value) onClose(); }}>
    <DialogPortal>
      <DialogOverlay className="bg-black/70" />
      {/* Use the same Radix content as shadcn, with a Spanish 44px close control. */}
      <Content onOpenAutoFocus={event => {
        // On touchscreens, leave the keyboard closed so it doesn't cover the image.
        if (window.matchMedia?.('(pointer: coarse)').matches || !(event.currentTarget instanceof HTMLElement)) return;
        const caption = event.currentTarget.querySelector('textarea');
        if (caption) {
          event.preventDefault();
          caption.focus();
          caption.setSelectionRange(caption.value.length, caption.value.length);
        }
      }} onCloseAutoFocus={e => { e.preventDefault(); restoreFocus(); }}
        className="fixed left-1/2 top-1/2 z-50 flex h-dvh w-full max-w-[56rem] -translate-x-1/2 -translate-y-1/2 flex-col gap-2 overflow-y-auto bg-background px-3 pt-[max(.5rem,env(safe-area-inset-top))] pb-[max(.75rem,env(safe-area-inset-bottom))] outline-none sm:h-[min(calc(100dvh-2rem),48rem)] sm:w-[calc(100%-2rem)] sm:gap-3 sm:rounded-2xl sm:border sm:p-4">
        <header className="flex shrink-0 items-center gap-2">
          <DialogClose asChild>
            <Button type="button" variant="ghost" size="icon" className="size-11 rounded-full" aria-label={closeLabel} title={closeLabel}>
              <X aria-hidden="true" className="size-5" />
            </Button>
          </DialogClose>
          <DialogTitle className="min-w-0 flex-1 text-sm font-semibold sm:text-base">{title}</DialogTitle>
          <DialogDescription className="sr-only">{description}</DialogDescription>
          {actions}
        </header>
        {children}
      </Content>
    </DialogPortal>
  </Dialog>;
}

export function ChatMediaStage({ src, alt }: { src: string; alt: string }) {
  // Blob previews and private images are requested directly, never through an optimizer.
  /* eslint-disable @next/next/no-img-element */
  return <div className="flex min-h-24 flex-1 items-center justify-center overflow-hidden">
    <img src={src} alt={alt} className="block h-auto max-h-full w-auto max-w-full rounded-sm object-contain" />
  </div>;
  /* eslint-enable @next/next/no-img-element */
}

export function ChatMediaPreview({ open, active, images, pending, onSelect, onRemove, onPick, onClose, restoreFocus, children }: {
  open: boolean;
  active: DraftAttachment;
  images: DraftAttachment[];
  pending: boolean;
  onSelect: (url: string) => void;
  onRemove: (url: string) => void;
  onPick?: () => void;
  onClose: () => void;
  restoreFocus: () => void;
  children: ReactNode;
}) {
  return <ChatMediaDialog open={open} onClose={onClose} restoreFocus={restoreFocus}
    title="Vista previa de imágenes" description="Revisa los adjuntos antes de enviar. El pie de foto es opcional." closeLabel="Volver al chat"
    actions={<Button type="button" variant="ghost" size="icon" className="size-11 rounded-full" disabled={pending}
      aria-label={`Quitar ${active.file.name}`} title="Quitar imagen" onClick={() => onRemove(active.previewUrl)}>
      <Trash2 aria-hidden="true" className="size-5" />
    </Button>}>
    <ChatMediaStage src={active.previewUrl} alt={active.file.name} />
    <div className="shrink-0 space-y-2 px-1 pb-1">
      <div role="group" aria-label="Imágenes pendientes" className="flex flex-wrap justify-center gap-2 p-1">
        {images.map(({ previewUrl, file }) => <Button key={previewUrl} type="button" variant="outline" size="icon"
          className="size-11 overflow-hidden rounded-md p-0 aria-pressed:border-primary aria-pressed:ring-2 aria-pressed:ring-primary/60"
          aria-label={`Ver ${file.name}`} aria-pressed={previewUrl === active.previewUrl} title={file.name}
          onClick={() => onSelect(previewUrl)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={previewUrl} alt="" className="block size-full object-cover" />
        </Button>)}
        {onPick && <Button type="button" variant="outline" size="icon" className="size-11 border-dashed" disabled={pending}
          aria-label="Añadir más imágenes" title="Añadir más imágenes" onClick={onPick}>
          <Plus aria-hidden="true" className="size-5" />
        </Button>}
      </div>
      {children}
    </div>
  </ChatMediaDialog>;
}
