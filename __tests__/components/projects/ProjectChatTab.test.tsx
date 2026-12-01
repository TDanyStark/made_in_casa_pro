import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { get, post } from '@/lib/services/apiService';
import { ProjectChatTab } from '@/components/projects/ProjectChatTab';
jest.mock('lucide-react', () => ({ RefreshCw: () => <svg aria-hidden="true" /> }));
jest.mock('@/lib/services/apiService', () => ({ get: jest.fn(), post: jest.fn() }));

beforeEach(() => {
  jest.mocked(get).mockReset();
  jest.mocked(post).mockReset().mockResolvedValue({ ok: true, status: 200, data: { ok: true } });
});

it('shows authors and submits a reply with the selected mention', async () => {
  (get as jest.Mock).mockResolvedValue({ ok: true, data: { messages: [{ id: 3, author_name: 'Carmen', body: '¿Está listo?', created_at: '2026-01-01T12:00:00Z', reply_to: null }], people: [{ id: 7, name: 'Ana López', email: 'ana@example.org' }] } });
  jest.mocked(post).mockResolvedValueOnce({ ok: true, status: 200, data: { ok: true } })
    .mockResolvedValueOnce({ ok: true, status: 201, data: { id: 4 } });
  mountAsViewer();
  const user = userEvent.setup();
  expect(await screen.findByText('Carmen')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Responder' }));
  await user.type(screen.getByRole('textbox'), 'Listo @ana');
  await user.click(screen.getByRole('button', { name: /Ana López/ }));
  await user.click(screen.getByRole('button', { name: 'Enviar' }));
  await waitFor(() => expect(screen.getByRole('textbox')).toHaveValue(''));
  expect(screen.queryByText('Mensaje enviado')).not.toBeInTheDocument();
  expect(post).toHaveBeenCalledWith('projects/1/chat', { body: 'Listo @ana@example.org', replyTo: 3 });
  expect(post).toHaveBeenCalledTimes(2);
});

function openChat(bodies: string[]) {
  (get as jest.Mock).mockResolvedValue({ ok: true, data: {
    messages: bodies.map((body, i) => ({ id: i + 1, body, author_name: 'Carmen', created_at: '2026-01-01T12:00:00Z', reply_to: null })),
    people: [{ id: 7, name: 'Ana López', email: 'ana@example.org' }],
  } });
  render(<QueryClientProvider client={new QueryClient()}><ProjectChatTab projectId={1} /></QueryClientProvider>);
}

it('folds only older messages and lets the reader expand and collapse them', async () => {
  openChat(Array.from({ length: 11 }, (_, i) => `Mensaje ${i + 1}`));
  await screen.findByText('Mensaje 11');
  expect(screen.getAllByRole('article')).toHaveLength(10);
  expect(screen.queryByText('Mensaje 1')).not.toBeInTheDocument();
  expect(screen.getByRole('region', { name: 'Chat del proyecto' })).toHaveClass('border');
  const toggle = screen.getByRole('button', { name: 'Ver 1 mensaje anterior' });
  const user = userEvent.setup();
  await user.click(toggle);
  expect(screen.getByText('Mensaje 1')).toBeVisible();
  expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await user.click(toggle);
  expect(screen.queryByText('Mensaje 1')).not.toBeInTheDocument();
});

it('shows ten messages without a disclosure and marks name and email mentions without changing the text', async () => {
  const body = 'Para @Ana López y @ana@example.org, copia a ana@example.org.';
  openChat([body, ...Array(9).fill('Listo')]);
  await screen.findAllByRole('article');
  expect(screen.queryByRole('button', { name: /anterio/i })).not.toBeInTheDocument();
  const name = screen.getByText('@Ana López', { selector: 'mark' });
  expect(screen.getByText('@ana@example.org', { selector: 'mark' })).toBeVisible();
  expect(name.parentElement?.textContent).toBe(body);
});

const message = (id: number, author: number, at: Date, body: string) => ({ id, author_id: author, author_name: 'Carmen', created_at: at.toISOString(), body, reply_to: null });
const history = (...messages: ReturnType<typeof message>[]) => ({ ok: true, status: 200, data: { messages, people: [] } });
function mountAsViewer(client = new QueryClient()) {
  return render(<QueryClientProvider client={client}><ProjectChatTab projectId={1} currentUserId={9} /></QueryClientProvider>);
}

it('separates local days once and aligns by author ID, not display name', async () => {
  const today = new Date(), yesterday = new Date(); yesterday.setDate(today.getDate() - 1);
  (get as jest.Mock).mockResolvedValue(history(message(1, 7, yesterday, 'Antes'), message(2, 9, today, 'Mío'), message(3, 7, today, 'Otro')));
  mountAsViewer();
  expect(await screen.findByRole('heading', { name: 'Hoy' })).toBeVisible();
  expect(screen.getByRole('heading', { name: yesterday.toLocaleDateString('es', { day: 'numeric', month: 'long', year: 'numeric' }) })).toBeVisible();
  expect(screen.getByText('Tú').closest('article')).toHaveTextContent('Mío');
  expect(screen.getByText('Mío').closest('article')).toHaveClass('self-end');
  expect(screen.getByText('Otro').closest('article')).toHaveClass('self-start');
});

it('reloads on demand without losing the draft', async () => {
  (get as jest.Mock).mockResolvedValueOnce(history()).mockResolvedValue(history(message(1, 7, new Date(), 'Nuevo')));
  mountAsViewer();
  const user = userEvent.setup();
  await user.type(await screen.findByRole('textbox'), 'Borrador');
  const reload = screen.getByRole('button', { name: 'Recargar chat' });
  expect(reload.querySelector('svg')).not.toBeNull();
  expect(reload).toHaveTextContent(/^$/);
  await user.click(reload);
  expect(await screen.findByText('Nuevo')).toBeVisible();
  expect(screen.getByRole('textbox')).toHaveValue('Borrador');
});

it('polls after 30 seconds, but not earlier or after closing', async () => {
  jest.useFakeTimers();
  try {
    (get as jest.Mock).mockReset().mockResolvedValue(history());
    const { unmount } = mountAsViewer();
    await waitFor(() => expect(screen.getByRole('textbox')).toBeVisible());
    await act(async () => { await jest.advanceTimersByTimeAsync(29000); });
    expect(get).toHaveBeenCalledTimes(1);
    await act(async () => { await jest.advanceTimersByTimeAsync(1000); });
    expect(get).toHaveBeenCalledTimes(2);
    unmount();
    await act(async () => { await jest.advanceTimersByTimeAsync(30000); });
    expect(get).toHaveBeenCalledTimes(2);
    expect(post).not.toHaveBeenCalled();
  } finally { jest.useRealTimers(); }
});

function QueryObserver({ keyParts, load }: { keyParts: string[]; load: () => Promise<number> }) {
  const { data } = useQuery({ queryKey: keyParts, queryFn: load, staleTime: Infinity });
  return <div>{keyParts.join('/')}: {data}</div>;
}

it('acknowledges exact loaded IDs, including a later arrival below the latest ID, and refreshes inbox views on success', async () => {
  const client = new QueryClient();
  const load = jest.fn().mockResolvedValue(1);
  const otherLoad = jest.fn().mockResolvedValue(1);
  const at = new Date();
  const earlier = message(4, 7, at, 'Antes');
  const own = message(5, 9, at, 'Mío');
  const latest = message(7, 7, at, 'Último');
  const initial = history(earlier, own, latest);
  (get as jest.Mock).mockResolvedValueOnce(initial).mockResolvedValueOnce(initial)
    .mockResolvedValue(history(earlier, own, message(6, 7, at, 'Llegó después'), latest));
  let confirm!: () => void;
  (post as jest.Mock).mockImplementationOnce(() => new Promise(resolve => {
    confirm = () => resolve({ ok: true, status: 200, data: { ok: true } });
  }));

  render(<QueryClientProvider client={client}>
    <ProjectChatTab projectId={1} currentUserId={9} />
    <QueryObserver keyParts={['chat-inbox', 'count']} load={load} />
    <QueryObserver keyParts={['chat-inbox', 'unread']} load={load} />
    <QueryObserver keyParts={['chat-inbox', 'all']} load={load} />
    <QueryObserver keyParts={['another-key']} load={otherLoad} />
  </QueryClientProvider>);
  expect(post).not.toHaveBeenCalled();
  expect(await screen.findByText('Último')).toBeVisible();
  await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
  expect(load).toHaveBeenCalledTimes(3);
  const reload = screen.getByRole('button', { name: 'Recargar chat' });
  await userEvent.click(reload);
  expect(get).toHaveBeenCalledTimes(2);
  await waitFor(() => expect(reload).toBeEnabled());
  expect(post).toHaveBeenCalledTimes(1);
  load.mockResolvedValue(0);
  await act(async () => confirm());
  expect(await screen.findByText('chat-inbox/count: 0')).toBeVisible();
  await waitFor(() => expect(load).toHaveBeenCalledTimes(6));
  expect(otherLoad).toHaveBeenCalledTimes(1);
  expect(post).toHaveBeenCalledTimes(1);

  await userEvent.click(reload);
  expect(await screen.findByText('Llegó después')).toBeVisible();
  await waitFor(() => expect(post).toHaveBeenCalledTimes(2));
  expect(post).toHaveBeenNthCalledWith(1, 'projects/1/chat/read', { messageIds: [4, 7] });
  expect(post).toHaveBeenNthCalledWith(2, 'projects/1/chat/read', { messageIds: [6] });
});

it('retries only failed loaded IDs after an explicit successful reload and refreshes the inbox on success', async () => {
  const client = new QueryClient();
  const load = jest.fn().mockResolvedValueOnce(2).mockResolvedValueOnce(1).mockResolvedValue(0);
  const at = new Date();
  const own = message(2, 9, at, 'Mío');
  const confirmed = message(3, 7, at, 'Confirmado');
  const failed = message(4, 7, at, 'Pendiente');
  const refreshed = history(own, confirmed, failed);
  let finishReload!: () => void;
  jest.mocked(get).mockResolvedValueOnce(history(own, confirmed)).mockResolvedValueOnce(refreshed)
    .mockImplementationOnce(() => new Promise(resolve => { finishReload = () => resolve(refreshed); }));
  jest.mocked(post).mockResolvedValueOnce({ ok: true, status: 200, data: { ok: true } })
    .mockResolvedValueOnce({ ok: false, status: 503 });

  render(<QueryClientProvider client={client}>
    <ProjectChatTab projectId={1} currentUserId={9} />
    <QueryObserver keyParts={['chat-inbox', 'count']} load={load} />
  </QueryClientProvider>);
  expect(await screen.findByText('chat-inbox/count: 1')).toBeVisible();
  expect(post).toHaveBeenNthCalledWith(1, 'projects/1/chat/read', { messageIds: [3] });
  const reload = screen.getByRole('button', { name: 'Recargar chat' });
  const user = userEvent.setup();
  await user.click(reload);
  expect(await screen.findByText('Pendiente')).toBeVisible();
  await waitFor(() => expect(post).toHaveBeenNthCalledWith(2, 'projects/1/chat/read', { messageIds: [4] }));
  expect(await screen.findByRole('alert')).toHaveTextContent('No se pudieron marcar los mensajes como leídos. Usa «Recargar chat» para reintentar.');
  expect(screen.getByText('chat-inbox/count: 1')).toBeVisible();
  expect(load).toHaveBeenCalledTimes(2);

  await user.click(reload);
  expect(get).toHaveBeenNthCalledWith(3, 'projects/1/chat');
  expect(post).toHaveBeenCalledTimes(2);
  await act(async () => finishReload());
  await waitFor(() => expect(post).toHaveBeenNthCalledWith(3, 'projects/1/chat/read', { messageIds: [4] }));
  expect(await screen.findByText('chat-inbox/count: 0')).toBeVisible();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(load).toHaveBeenCalledTimes(3);
  expect(post).toHaveBeenCalledTimes(3);
});

it('does not acknowledge a prefetched chat or one loaded in a hidden document until it becomes visible', async () => {
  const visibility = jest.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
  const payload = history(message(5, 7, new Date(), 'En caché'));
  (get as jest.Mock).mockResolvedValue(payload);
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  await client.prefetchQuery({ queryKey: ['project-chat', 1], queryFn: async () => payload.data });
  expect(post).not.toHaveBeenCalled();

  mountAsViewer(client);
  expect(await screen.findByText('En caché')).toBeVisible();
  await waitFor(() => expect(screen.getByRole('button', { name: 'Recargar chat' })).toBeEnabled());
  expect(post).not.toHaveBeenCalled();

  visibility.mockReturnValue('visible');
  await act(async () => document.dispatchEvent(new Event('visibilitychange')));
  await waitFor(() => expect(post).toHaveBeenCalledWith('projects/1/chat/read', { messageIds: [5] }));
  expect(post).toHaveBeenCalledTimes(1);
});

it('does not acknowledge cached history when the authorized load is denied', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(['project-chat', 1], history(message(5, 7, new Date(), 'En caché')).data);
  jest.mocked(get).mockResolvedValue({ ok: false, status: 403 });
  mountAsViewer(client);

  expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo actualizar el chat.');
  expect(post).not.toHaveBeenCalled();
});

it('does not acknowledge without a signed-in viewer', async () => {
  openChat(['No autorizado']);
  expect(await screen.findByText('No autorizado')).toBeVisible();
  expect(post).not.toHaveBeenCalled();
});

it('does not retry a rejected acknowledgement on polling, but acknowledges newer loaded messages', async () => {
  jest.useFakeTimers();
  try {
    const client = new QueryClient();
    const load = jest.fn().mockResolvedValue(1);
    const first = message(3, 7, new Date(), 'Primero');
    (get as jest.Mock).mockResolvedValue(history(first));
    jest.mocked(post).mockResolvedValueOnce({ ok: false, status: 503 });
    render(<QueryClientProvider client={client}>
      <ProjectChatTab projectId={1} currentUserId={9} />
      <QueryObserver keyParts={['chat-inbox', 'count']} load={load} />
    </QueryClientProvider>);

    await waitFor(() => expect(post).toHaveBeenCalledWith('projects/1/chat/read', { messageIds: [3] }));
    await act(async () => { await jest.advanceTimersByTimeAsync(30_000); });
    expect(get).toHaveBeenCalledTimes(2);
    expect(post).toHaveBeenCalledTimes(1);
    expect(load).toHaveBeenCalledTimes(1);
    (get as jest.Mock).mockResolvedValue(history(first, message(4, 7, new Date(), 'Nuevo')));
    await act(async () => { await jest.advanceTimersByTimeAsync(30_000); });
    await waitFor(() => expect(post).toHaveBeenNthCalledWith(2, 'projects/1/chat/read', { messageIds: [4] }));
    expect(post).toHaveBeenCalledTimes(2);
  } finally { jest.useRealTimers(); }
});
