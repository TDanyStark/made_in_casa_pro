import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ChatPage from '../../../app/(admin)/chat/page';
import { get, post } from '@/lib/services/apiService';

jest.mock('@/lib/services/apiService', () => ({ get: jest.fn(), post: jest.fn() }));
jest.mock('lucide-react', () => ({ Home: () => null, ChevronRight: () => null }));

const newest = {
  projectId: 117, projectTitle: 'Campaña de lanzamiento', authorName: 'Ana López',
  body: '¿Me confirmas si aprobamos la portada azul?', createdAt: '2026-01-02T10:42:00Z', unreadCount: 2,
};
const older = {
  projectId: 204, projectTitle: 'Catálogo de invierno', authorName: 'Camila Ruiz',
  body: 'Ya subí las fotografías.', createdAt: '2026-01-01T10:18:00Z', unreadCount: 1,
};
const read = { ...older, projectId: 316, projectTitle: 'Nueva tienda digital', unreadCount: 0 };

function mountInbox() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><ChatPage /></QueryClientProvider>);
}

beforeEach(() => { jest.resetAllMocks(); });

it('lists the newest project conversations first and switches from Sin leer to Todos without marking read', async () => {
  jest.mocked(get)
    .mockResolvedValueOnce({ ok: true, status: 200, data: { conversations: [newest, older] } })
    .mockResolvedValueOnce({ ok: true, status: 200, data: { conversations: [newest, older, read] } });
  mountInbox();
  const user = userEvent.setup();
  expect(screen.getByRole('heading', { name: 'Conversaciones' })).toBeVisible();
  const unread = screen.getByRole('button', { name: 'Sin leer' });
  const all = screen.getByRole('button', { name: 'Todos' });
  expect(unread).toHaveAttribute('aria-pressed', 'true');
  expect(all).toHaveAttribute('aria-pressed', 'false');
  expect(unread).toHaveAttribute('data-variant', 'secondary');
  expect(all).toHaveAttribute('data-variant', 'ghost');
  const table = await screen.findByRole('table');
  expect(within(table).getAllByRole('link').map(link => link.textContent)).toEqual([newest.projectTitle, older.projectTitle]);
  const row = within(table).getAllByRole('row')[1];
  const project = within(row).getByRole('link', { name: newest.projectTitle });
  expect(project).toHaveAttribute('href', '/projects/117?tab=chat');
  expect(within(row).getAllByRole('link')).toEqual([project]);
  // jsdom has no hit testing; the native link stretches its hit area to the positioned row.
  expect(row).toHaveClass('relative');
  expect(project).toHaveClass('after:absolute', 'after:inset-0');
  expect(within(row).getByText(newest.authorName)).toBeVisible();
  expect(within(row).getByText(newest.body)).toBeVisible();
  expect(within(row).getByText('2 sin leer')).toBeVisible();
  const formattedDate = new Intl.DateTimeFormat('es', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(newest.createdAt));
  expect(within(row).getByText(formattedDate)).toHaveAttribute('datetime', newest.createdAt);

  await user.click(unread);
  await user.tab();
  expect(all).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(await screen.findByRole('link', { name: read.projectTitle })).toHaveAttribute('href', '/projects/316?tab=chat');
  expect(screen.getByText('Al día')).toBeVisible();
  expect(all).toHaveAttribute('aria-pressed', 'true');
  expect(unread).toHaveAttribute('aria-pressed', 'false');
  expect(all).toHaveAttribute('data-variant', 'secondary');
  expect(unread).toHaveAttribute('data-variant', 'ghost');
  await user.tab();
  expect(screen.getByRole('link', { name: newest.projectTitle })).toHaveFocus();
  expect(get).toHaveBeenNthCalledWith(1, 'chat-inbox?view=unread');
  expect(get).toHaveBeenNthCalledWith(2, 'chat-inbox?view=all');
  expect(get).toHaveBeenCalledTimes(2);
  expect(post).not.toHaveBeenCalled();
});

it('distinguishes loading, failed requests and the empty unread and all views', async () => {
  jest.mocked(get)
    .mockResolvedValueOnce({ ok: false, status: 503 })
    .mockResolvedValue({ ok: true, status: 200, data: { conversations: [] } });
  mountInbox();
  const user = userEvent.setup();
  expect(screen.getByRole('status')).toHaveTextContent('Cargando conversaciones…');
  expect(await screen.findByRole('alert')).toHaveTextContent('No se pudieron cargar las conversaciones.');
  expect(screen.queryByRole('table')).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Reintentar' }));
  expect(await screen.findByRole('status')).toHaveTextContent('Estás al día. Selecciona «Todos» para volver a tus conversaciones.');
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Todos' }));
  expect(await screen.findByText('Todavía no hay conversaciones en tus proyectos.')).toBeVisible();
  expect(get).toHaveBeenNthCalledWith(2, 'chat-inbox?view=unread');
  expect(get).toHaveBeenNthCalledWith(3, 'chat-inbox?view=all');
  expect(post).not.toHaveBeenCalled();
});
