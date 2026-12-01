'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { chatInboxKey, getChatInbox, type ChatInboxView } from '@/lib/services/chatInbox';

const filters = [
  { view: 'unread', label: 'Sin leer' },
  { view: 'all', label: 'Todos' },
] as const;
const dateFormat = new Intl.DateTimeFormat('es', { dateStyle: 'medium', timeStyle: 'short' });

export function ChatInbox() {
  const [view, setView] = useState<ChatInboxView>('unread');
  const inbox = useQuery({
    queryKey: [...chatInboxKey, view],
    queryFn: () => getChatInbox(view),
  });

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label="Filtrar conversaciones" className="flex flex-wrap gap-1">
          {filters.map(filter => (
            <Button
              key={filter.view}
              type="button"
              size="sm"
              variant={view === filter.view ? 'secondary' : 'ghost'}
              aria-pressed={view === filter.view}
              onClick={() => setView(filter.view)}
            >
              {filter.label}
            </Button>
          ))}
        </div>
        <p className="text-sm text-muted-foreground">Más recientes primero</p>
      </div>

      <div className="rounded-lg border bg-card text-card-foreground">
        {inbox.isPending ? (
          <p role="status" className="p-6 text-sm text-muted-foreground">Cargando conversaciones…</p>
        ) : inbox.isError ? (
          <div className="flex flex-wrap items-center gap-3 p-6">
            <p role="alert" className="text-sm text-destructive">{inbox.error.message}</p>
            <Button type="button" size="sm" variant="outline" onClick={() => void inbox.refetch()} disabled={inbox.isFetching}>
              Reintentar
            </Button>
          </div>
        ) : inbox.data.length === 0 ? (
          <p role="status" className="p-6 text-sm text-muted-foreground">
            {view === 'unread'
              ? 'Estás al día. Selecciona «Todos» para volver a tus conversaciones.'
              : 'Todavía no hay conversaciones en tus proyectos.'}
          </p>
        ) : (
          <Table aria-label="Conversaciones por proyecto" role="table" className="block lg:table">
            <TableHeader role="rowgroup" className="sr-only lg:not-sr-only lg:table-header-group">
              <TableRow role="row">
                <TableHead scope="col" role="columnheader" className="w-[29%] px-4">Proyecto</TableHead>
                <TableHead scope="col" role="columnheader" className="px-4">Último mensaje</TableHead>
                <TableHead scope="col" role="columnheader" className="px-4">Actividad</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody role="rowgroup" className="block lg:table-row-group">
              {inbox.data.map(conversation => (
                <TableRow key={conversation.projectId} role="row" className="relative block py-2 lg:table-row">
                  <TableCell role="cell" className="block whitespace-normal px-4 py-1 align-top [overflow-wrap:anywhere] lg:table-cell lg:py-4">
                    <Link
                      href={`/projects/${conversation.projectId}?tab=chat`}
                      prefetch={false}
                      className="rounded-sm font-semibold underline-offset-4 after:absolute after:inset-0 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                    >
                      {conversation.projectTitle}
                    </Link>
                  </TableCell>
                  <TableCell role="cell" className="block whitespace-normal px-4 py-1 align-top [overflow-wrap:anywhere] lg:table-cell lg:py-4">
                    <p className="text-xs text-muted-foreground">{conversation.authorName}</p>
                    <p className="line-clamp-2">{conversation.body}</p>
                  </TableCell>
                  <TableCell role="cell" className="block px-4 py-1 align-top lg:table-cell lg:py-4">
                    <div className="flex flex-wrap items-center gap-2 lg:flex-col lg:items-start">
                      <time dateTime={conversation.createdAt} className="text-xs text-muted-foreground">
                        {dateFormat.format(new Date(conversation.createdAt))}
                      </time>
                      <Badge variant={conversation.unreadCount > 0 ? 'secondary' : 'outline'} className="rounded-full tabular-nums">
                        {conversation.unreadCount > 0 ? `${conversation.unreadCount} sin leer` : 'Al día'}
                      </Badge>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>
    </>
  );
}
