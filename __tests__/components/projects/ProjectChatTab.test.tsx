import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { get, post } from '@/lib/services/apiService';
import { ProjectChatTab } from '@/components/projects/ProjectChatTab';
jest.mock('lucide-react', () => ({ RefreshCw: () => <svg aria-hidden="true" /> }));
jest.mock('@/lib/services/apiService', () => ({ get: jest.fn(), post: jest.fn() }));
it('shows authors and submits a reply with the selected mention', async () => {
  (get as jest.Mock).mockResolvedValue({ ok: true, data: { messages: [{ id: 3, author_name: 'Carmen', body: '¿Está listo?', created_at: '2026-01-01T12:00:00Z', reply_to: null }], people: [{ id: 7, name: 'Ana López', email: 'ana@example.org' }] } });
  (post as jest.Mock).mockResolvedValue({ ok: true, data: { id: 4 } });
  render(<QueryClientProvider client={new QueryClient()}><ProjectChatTab projectId={1} /></QueryClientProvider>);
  const user = userEvent.setup();
  expect(await screen.findByText('Carmen')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Responder' }));
  await user.type(screen.getByRole('textbox'), 'Listo @ana');
  await user.click(screen.getByRole('button', { name: /Ana López/ }));
  await user.click(screen.getByRole('button', { name: 'Enviar' }));
  await waitFor(() => expect(screen.getByRole('textbox')).toHaveValue(''));
  expect(screen.queryByText('Mensaje enviado')).not.toBeInTheDocument();
  expect(post).toHaveBeenCalledWith('projects/1/chat', { body: 'Listo @ana@example.org', replyTo: 3 });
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
const history = (...messages: ReturnType<typeof message>[]) => ({ ok: true, data: { messages, people: [] } });
function mountAsViewer() {
  return render(<QueryClientProvider client={new QueryClient()}><ProjectChatTab projectId={1} currentUserId={9} /></QueryClientProvider>);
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
  } finally { jest.useRealTimers(); }
});
