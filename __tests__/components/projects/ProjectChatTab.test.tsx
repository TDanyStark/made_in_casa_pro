import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { get, post } from '@/lib/services/apiService';
import { ProjectChatTab } from '@/components/projects/ProjectChatTab';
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
  expect(post).toHaveBeenCalledWith('projects/1/chat', { body: 'Listo @ana@example.org', replyTo: 3 });
});
