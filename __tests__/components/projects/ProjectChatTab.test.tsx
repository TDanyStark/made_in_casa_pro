import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { get, post } from '@/lib/services/apiService';
import { ProjectChatTab } from '@/components/projects/ProjectChatTab';
jest.mock('lucide-react', () => {
  const icon = () => <svg aria-hidden="true" />;
  return { RefreshCw: icon, Plus: icon, SendHorizontal: icon, ImageIcon: icon, X: icon, XIcon: icon, LoaderCircle: icon, Trash2: icon };
});
jest.mock('@/lib/services/apiService', () => ({
  ...jest.requireActual('@/lib/services/apiService'),
  get: jest.fn(),
  post: jest.fn(),
}));

const originalFetch = global.fetch;
const originalCreateObjectURL = URL.createObjectURL;
const originalRevokeObjectURL = URL.revokeObjectURL;
const createObjectURL = jest.fn((file: File) => `blob:${file.name}`);
const revokeObjectURL = jest.fn();
beforeAll(() => { Object.assign(URL, { createObjectURL, revokeObjectURL }); });
afterAll(() => { Object.assign(URL, { createObjectURL: originalCreateObjectURL, revokeObjectURL: originalRevokeObjectURL }); });
afterEach(() => { global.fetch = originalFetch; });

function stubChatTransport() {
  const fetch = jest.fn<Promise<Response>, Parameters<typeof global.fetch>>();
  global.fetch = fetch;
  jest.mocked(post).mockImplementation(jest.requireActual('@/lib/services/apiService').post);
  return fetch;
}

function response(status: number, data: unknown) {
  return { status, ok: status >= 200 && status < 300, json: async () => data } as Response;
}

const imageEndpoint = '/api/projects/1/images';
const chatEndpoint = '/api/projects/1/chat';

beforeEach(() => {
  createObjectURL.mockClear();
  revokeObjectURL.mockClear();
  jest.mocked(get).mockReset();
  jest.mocked(post).mockReset().mockResolvedValue({ ok: true, status: 200, data: { ok: true } });
});

it('shows authors and submits a reply with the selected mention', async () => {
  (get as jest.Mock).mockResolvedValue({ ok: true, data: { messages: [{ id: 3, author_name: 'Carmen', body: '¿Está listo?', created_at: '2026-01-01T12:00:00Z', reply_to: null }], people: [{ id: 7, name: 'Ana López', email: 'ana@example.org' }] } });
  const fetch = stubChatTransport()
    .mockResolvedValueOnce(response(200, { ok: true }))
    .mockResolvedValueOnce(response(201, { id: 4 }));
  mountAsViewer();
  const user = userEvent.setup();
  expect(await screen.findByText('Carmen')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Responder' }));
  await user.type(screen.getByRole('textbox'), 'Listo @ana');
  await user.click(screen.getByRole('button', { name: /Ana López/ }));
  await user.click(screen.getByRole('button', { name: 'Enviar' }));
  await waitFor(() => expect(screen.getByRole('textbox')).toHaveValue(''));
  expect(screen.queryByText('Mensaje enviado')).not.toBeInTheDocument();
  expect(fetch).toHaveBeenNthCalledWith(2, chatEndpoint, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ body: 'Listo @ana@example.org', replyTo: 3 }),
  });
  expect(fetch).toHaveBeenCalledTimes(2);
});

function openChat(bodies: string[]) {
  (get as jest.Mock).mockResolvedValue({ ok: true, data: {
    messages: bodies.map((body, i) => ({ id: i + 1, body, author_name: 'Carmen', created_at: '2026-01-01T12:00:00Z', reply_to: null })),
    people: [{ id: 7, name: 'Ana López', email: 'ana@example.org' }],
  } });
  return render(<QueryClientProvider client={new QueryClient()}><ProjectChatTab projectId={1} /></QueryClientProvider>);
}

it('keeps one caption and pending images when leaving and reopening the preview', async () => {
  const fetch = stubChatTransport();
  const { unmount } = openChat([]);
  const user = userEvent.setup();
  const draft = await screen.findByRole('textbox', { name: 'Mensaje' });
  const picker = screen.getByLabelText('Adjuntar imágenes');
  expect(picker).not.toBeVisible();
  const openPicker = jest.spyOn(picker, 'click');
  await user.click(screen.getByRole('button', { name: 'Adjuntar imágenes' }));
  expect(openPicker).toHaveBeenCalledTimes(1);
  await user.type(draft, 'Un avance');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

  const file = new File(['data'], 'avance.png', { type: 'image/png' });
  await user.upload(picker, file);
  const preview = await screen.findByRole('dialog', { name: 'Vista previa de imágenes' });
  const caption = within(preview).getByRole('textbox', { name: 'Pie de foto' });
  expect(caption).toHaveValue('Un avance');
  await waitFor(() => expect(caption).toHaveFocus());
  await user.keyboard(' listo');
  expect(within(preview).getByRole('img', { name: file.name })).toHaveAttribute('src', 'blob:avance.png');
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  const resumed = screen.getByRole('textbox', { name: 'Mensaje' });
  expect(resumed).toHaveValue('Un avance listo');
  await waitFor(() => expect(resumed).toHaveFocus());
  expect(fetch).not.toHaveBeenCalled();
  expect(revokeObjectURL).not.toHaveBeenCalled();

  await user.click(screen.getByRole('button', { name: 'Revisar y enviar imágenes' }));
  expect(await screen.findByRole('textbox', { name: 'Pie de foto' })).toHaveValue('Un avance listo');
  expect(createObjectURL).toHaveBeenCalledTimes(1);
  await user.click(screen.getByRole('button', { name: 'Volver al chat' }));
  expect(screen.getByRole('textbox', { name: 'Mensaje' })).toHaveValue('Un avance listo');
  await user.click(screen.getByRole('button', { name: 'Revisar y enviar imágenes' }));
  await user.click(screen.getByRole('button', { name: `Quitar ${file.name}` }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.getByRole('textbox', { name: 'Mensaje' })).toHaveValue('Un avance listo');
  expect(screen.getByRole('button', { name: 'Enviar' })).toBeEnabled();
  expect(fetch).not.toHaveBeenCalled();
  expect(revokeObjectURL).toHaveBeenNthCalledWith(1, 'blob:avance.png');

  await user.upload(picker, new File(['data'], 'otro.webp', { type: 'image/webp' }));
  unmount();
  expect(revokeObjectURL).toHaveBeenCalledTimes(2);
  expect(revokeObjectURL).toHaveBeenNthCalledWith(2, 'blob:otro.webp');
});

it('sends only the pending images from the picker and clipboard when the draft has no text', async () => {
  openChat([]);
  const user = userEvent.setup();
  const draft = await screen.findByRole('textbox', { name: 'Mensaje' });
  const picker = screen.getByLabelText('Adjuntar imágenes');
  const send = screen.getByRole('button', { name: 'Enviar' });
  const selected = new File(['data'], 'seleccionada.jpeg', { type: 'image/jpeg' });
  const removed = new File(['data'], 'quitar.webp', { type: 'image/webp' });
  const pasted = new File(['data'], 'portapapeles.png', { type: 'image/png' });
  const fetch = stubChatTransport()
    .mockResolvedValueOnce(response(201, { uploadToken: 'first' }))
    .mockResolvedValueOnce(response(201, { id: 11, url: `${imageEndpoint}/11` }))
    .mockResolvedValueOnce(response(201, { uploadToken: 'second' }))
    .mockResolvedValueOnce(response(201, { id: 12, url: `${imageEndpoint}/12` }))
    .mockResolvedValueOnce(response(201, { id: 4 }));

  expect(picker).toHaveAttribute('accept', 'image/png,image/jpeg,image/webp');
  expect(send).toBeDisabled();
  fireEvent.paste(draft, { clipboardData: { files: [selected] } });
  const preview = await screen.findByRole('dialog', { name: 'Vista previa de imágenes' });
  const openPicker = jest.spyOn(picker, 'click');
  await user.click(within(preview).getByRole('button', { name: 'Añadir más imágenes' }));
  expect(openPicker).toHaveBeenCalledTimes(1);
  // The modal blocks pointer events outside it; emulate the native picker's change event.
  fireEvent.change(picker, { target: { files: [removed] } });
  const thumbnail = within(preview).getByRole('button', { name: `Ver ${removed.name}` });
  expect(thumbnail).toHaveAttribute('aria-pressed', 'false');
  await user.click(thumbnail);
  expect(thumbnail).toHaveAttribute('aria-pressed', 'true');
  expect(within(preview).getByRole('img', { name: removed.name })).toHaveAttribute('src', `blob:${removed.name}`);
  await user.click(within(preview).getByRole('button', { name: `Quitar ${removed.name}` }));
  expect(within(preview).queryByRole('button', { name: `Ver ${removed.name}` })).not.toBeInTheDocument();
  expect(revokeObjectURL).toHaveBeenCalledWith(`blob:${removed.name}`);
  expect(within(preview).getByRole('img', { name: selected.name })).toHaveAttribute('src', `blob:${selected.name}`);
  const caption = within(preview).getByRole('textbox', { name: 'Pie de foto' });
  fireEvent.paste(caption, { clipboardData: { files: [pasted] } });
  expect(within(preview).getByRole('button', { name: `Ver ${selected.name}` })).toBeVisible();
  expect(within(preview).getByRole('button', { name: `Ver ${pasted.name}` })).toBeVisible();
  expect(caption).toHaveValue('');
  const sendImages = within(preview).getByRole('button', { name: 'Enviar' });
  expect(sendImages).toBeEnabled();
  expect(fetch).not.toHaveBeenCalled();

  await user.click(sendImages);
  await waitFor(() => expect(fetch).toHaveBeenNthCalledWith(1, imageEndpoint, {
    method: 'POST', mode: 'same-origin', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ purpose: 'chat', mimeType: selected.type, size: selected.size }),
  }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(screen.queryByRole('button', { name: 'Revisar y enviar imágenes' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Enviar' })).toBeDisabled();
  expect(revokeObjectURL.mock.calls.flat()).toEqual([`blob:${removed.name}`, `blob:${selected.name}`, `blob:${pasted.name}`]);
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(fetch).toHaveBeenCalledTimes(5);
  expect(fetch).toHaveBeenNthCalledWith(3, imageEndpoint, {
    method: 'POST', mode: 'same-origin', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ purpose: 'chat', mimeType: pasted.type, size: pasted.size }),
  });
  for (const [index, token, file] of [[2, 'first', selected], [4, 'second', pasted]] as const) {
    expect(fetch).toHaveBeenNthCalledWith(index, imageEndpoint, {
      method: 'PUT', mode: 'same-origin',
      headers: { 'Content-Type': file.type, 'Content-Range': 'bytes 0-3/4', 'X-Upload-Token': token },
      body: expect.any(Blob),
    });
    expect(fetch.mock.calls[index - 1][1]?.body).toMatchObject({ type: file.type, size: file.size });
  }
  expect(fetch).toHaveBeenNthCalledWith(5, chatEndpoint, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ body: '', replyTo: null, imageIds: [11, 12] }),
  });
});

it('rejects an unsupported file, a file over 10 MiB, and a fifth image without changing the draft', async () => {
  const fetch = stubChatTransport();
  openChat([]);
  const user = userEvent.setup();
  const draft = await screen.findByRole('textbox', { name: 'Mensaje' });
  const picker = screen.getByLabelText('Adjuntar imágenes');
  const limit = 10 * 1024 * 1024;
  const image = (name: string, size: number) => new File([new Uint8Array(size)], name, { type: 'image/png' });
  const pending = [image('límite.png', limit), ...[2, 3, 4].map(n => image(`foto-${n}.png`, 1))];

  await user.click(draft);
  await user.paste('Texto pegado');
  await user.upload(picker, pending[0]);
  const preview = within(await screen.findByRole('dialog', { name: 'Vista previa de imágenes' }));
  const caption = preview.getByRole('textbox', { name: 'Pie de foto' });
  fireEvent.change(picker, { target: { files: [new File(['data'], 'archivo.svg', { type: 'image/svg+xml' })] } });
  expect(preview.getByRole('alert')).toHaveTextContent('Adjunta una imagen PNG, JPEG o WebP válida');
  fireEvent.paste(caption, { clipboardData: { files: [image('grande.png', limit + 1)] } });
  expect(preview.getByRole('alert')).toHaveTextContent('Las imágenes no pueden superar 10 MiB cada una');
  fireEvent.change(picker, { target: { files: pending.slice(1) } });
  expect(preview.queryByRole('button', { name: 'Añadir más imágenes' })).not.toBeInTheDocument();
  expect(preview.queryByRole('alert')).not.toBeInTheDocument();
  fireEvent.paste(caption, { clipboardData: { files: [image('quinta.png', 1)] } });
  expect(preview.getByRole('alert')).toHaveTextContent('Adjunta hasta 4 imágenes por mensaje');

  expect(caption).toHaveValue('Texto pegado');
  expect(preview.getAllByRole('button', { name: /^Ver / })).toHaveLength(4);
  for (const file of pending) expect(preview.getByRole('button', { name: `Ver ${file.name}` })).toBeVisible();
  expect(createObjectURL).toHaveBeenCalledTimes(4);
  expect(fetch).not.toHaveBeenCalled();
});

it('renders saved images and keeps an image reply with its mention and attachment after a failed send', async () => {
  const original = { ...message(3, 7, new Date(), ''), images: [{ id: 11, url: '/api/projects/1/images/11' }] };
  const body = 'Listo @ana@example.org';
  const reply = { ...message(4, 9, new Date(), body), reply_to: 3, images: [{ id: 12, url: '/api/projects/1/images/12' }] };
  const people = [{ id: 7, name: 'Ana López', email: 'ana@example.org' }];
  jest.mocked(get)
    .mockResolvedValueOnce({ ok: true, status: 200, data: { messages: [original], people } })
    .mockResolvedValue({ ok: true, status: 200, data: { messages: [original, reply], people } });
  const fetch = stubChatTransport()
    .mockResolvedValueOnce(response(201, { uploadToken: 'reply' }))
    .mockResolvedValueOnce(response(201, reply.images[0]))
    .mockResolvedValueOnce(response(503, { error: 'No se pudo guardar el mensaje y sus avisos' }))
    .mockResolvedValueOnce(response(201, { id: reply.id }));
  render(<QueryClientProvider client={new QueryClient()}><ProjectChatTab projectId={1} /></QueryClientProvider>);
  const user = userEvent.setup();
  const draft = await screen.findByRole('textbox', { name: 'Mensaje' });
  expect(screen.getByRole('img', { name: 'Imagen adjunta 1' })).toHaveAttribute('src', original.images[0].url);
  const openImage = screen.getByRole('button', { name: 'Ampliar imagen adjunta 1' });
  openImage.focus();
  await user.keyboard('{Enter}');
  const viewer = within(await screen.findByRole('dialog', { name: 'Imagen adjunta 1' }));
  expect(viewer.getByRole('img', { name: 'Imagen adjunta 1' })).toHaveAttribute('src', original.images[0].url);
  await user.keyboard('{Escape}');
  await waitFor(() => expect(openImage).toHaveFocus());
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Responder' }));
  expect(draft).toHaveFocus();
  expect(screen.getByText('Respondiendo a Carmen: Imagen adjunta')).toBeVisible();
  const file = new File(['data'], 'respuesta.png', { type: 'image/png' });
  await user.upload(screen.getByLabelText('Adjuntar imágenes'), file);
  const caption = await screen.findByRole('textbox', { name: 'Pie de foto' });
  await user.type(caption, 'Listo @ana');
  await user.click(screen.getByRole('button', { name: /Ana López/ }));
  await user.click(screen.getByRole('button', { name: 'Enviar' }));

  expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo guardar el mensaje y sus avisos');
  expect(caption).toHaveValue(`${body} `);
  expect(screen.getByText('@ana@example.org', { selector: 'mark' })).toHaveClass('bg-violet-200');
  expect(screen.getByRole('img', { name: file.name })).toBeVisible();
  expect(screen.getByText('Respondiendo a Carmen: Imagen adjunta')).toBeVisible();
  expect(get).toHaveBeenCalledTimes(1);
  expect(fetch.mock.calls.map(([url, init]) => [url, init?.method])).toEqual([
    [imageEndpoint, 'POST'], [imageEndpoint, 'PUT'], [chatEndpoint, 'POST'],
  ]);

  await user.click(screen.getByRole('button', { name: 'Enviar' }));
  expect(await screen.findByText('En respuesta a Carmen: Imagen adjunta')).toBeVisible();
  expect(screen.getAllByRole('img', { name: 'Imagen adjunta 1' })[1]).toHaveAttribute('src', reply.images[0].url);
  const highlight = screen.getByText('@ana@example.org', { selector: 'mark' });
  expect(highlight.closest('article')).toHaveTextContent(body);
  expect(screen.getByRole('textbox', { name: 'Mensaje' })).toHaveValue('');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.queryByText('Respondiendo a Carmen: Imagen adjunta')).not.toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(fetch).toHaveBeenCalledTimes(4);
  for (const call of [3, 4]) {
    expect(fetch).toHaveBeenNthCalledWith(call, chatEndpoint, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ body, replyTo: 3, imageIds: [12] }),
    });
  }
});

it('does not send chat until all uploads finish, retrying only the failed attachment', async () => {
  let finish!: (result: Response) => void;
  const fetch = stubChatTransport()
    .mockResolvedValueOnce(response(201, { uploadToken: 'first' }))
    .mockResolvedValueOnce(response(201, { id: 11, url: `${imageEndpoint}/11` }))
    .mockResolvedValueOnce(response(201, { uploadToken: 'second' }))
    .mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
    .mockResolvedValueOnce(response(201, { uploadToken: 'retry' }))
    .mockResolvedValueOnce(response(201, { id: 12, url: `${imageEndpoint}/12` }))
    .mockResolvedValueOnce(response(201, { id: 4 }));
  openChat([]);
  const user = userEvent.setup();
  const draft = await screen.findByRole('textbox');
  await user.type(draft, 'Borrador');
  await user.upload(screen.getByLabelText('Adjuntar imágenes'), [
    new File(['first'], 'primera.png', { type: 'image/png' }),
    new File(['second'], 'segunda.webp', { type: 'image/webp' }),
  ]);
  await user.click(screen.getByRole('button', { name: 'Enviar' }));
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(4));
  expect(fetch.mock.calls.map(([url]) => url)).toEqual(Array(4).fill(imageEndpoint));
  expect(screen.getByRole('button', { name: 'Enviando…' })).toBeDisabled();
  await act(async () => finish(response(503, { error: 'Carga interrumpida' })));
  expect(await screen.findByRole('alert')).toHaveTextContent('Carga interrumpida');
  expect(screen.getByRole('textbox', { name: 'Pie de foto' })).toHaveValue('Borrador');
  expect(screen.getByRole('button', { name: 'Ver primera.png' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Ver segunda.webp' })).toBeVisible();
  expect(fetch).toHaveBeenCalledTimes(4);
  expect(get).toHaveBeenCalledTimes(1);

  await user.click(screen.getByRole('button', { name: 'Enviar' }));
  expect(await screen.findByRole('textbox', { name: 'Mensaje' })).toHaveValue('');
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(fetch).toHaveBeenCalledTimes(7);
  expect(fetch).toHaveBeenNthCalledWith(5, imageEndpoint, expect.objectContaining({
    method: 'POST', body: JSON.stringify({ purpose: 'chat', mimeType: 'image/webp', size: 6 }),
  }));
  expect(fetch).toHaveBeenNthCalledWith(6, imageEndpoint, expect.objectContaining({
    method: 'PUT', headers: { 'Content-Type': 'image/webp', 'Content-Range': 'bytes 0-5/6', 'X-Upload-Token': 'retry' },
  }));
  expect(fetch).toHaveBeenNthCalledWith(7, chatEndpoint, expect.objectContaining({
    method: 'POST', body: JSON.stringify({ body: 'Borrador', replyTo: null, imageIds: [11, 12] }),
  }));
});

it('highlights a selected mention inline while the draft remains editable', async () => {
  openChat([]);
  const user = userEvent.setup();
  const draft = await screen.findByRole('textbox', { name: 'Mensaje' }) as HTMLTextAreaElement;
  await user.type(draft, 'Primera línea\nPara @ana');
  expect(screen.queryByText('@ana', { selector: 'mark' })).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: /Ana López/ }));

  const value = 'Primera línea\nPara @ana@example.org ';
  expect(draft).toHaveValue(value);
  expect(draft).toHaveFocus();
  expect(draft.selectionStart).toBe(value.length);
  const highlight = screen.getByText('@ana@example.org', { selector: 'mark' });
  expect(highlight).toHaveClass('bg-violet-200');
  const mirror = highlight.closest('[aria-hidden="true"]');
  expect(mirror?.textContent).toBe(value);

  draft.setSelectionRange(0, 0);
  await user.keyboard('¡');
  expect(draft).toHaveValue(`¡${value}`);
  expect(draft.selectionStart).toBe(1);
  expect(mirror?.textContent).toBe(`¡${value}`);

  const mentionStart = draft.value.indexOf('@');
  draft.setSelectionRange(mentionStart, mentionStart + 1);
  await user.keyboard('{Backspace}');
  expect(draft).toHaveValue(`¡${value.replace('@ana', 'ana')}`);
  expect(draft.selectionStart).toBe(mentionStart);
  expect(screen.queryByText('@ana@example.org', { selector: 'mark' })).not.toBeInTheDocument();
  expect(post).not.toHaveBeenCalled();
});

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
