import { Breadcrumbs } from '@/components/navigation/Breadcrumbs';
import { ChatInbox } from '@/components/projects/ChatInbox';

export default function ChatPage() {
  return (
    <section className="mx-auto w-full max-w-6xl pb-12">
      <Breadcrumbs manualBreadcrumbs={[{ href: '/chat', label: 'Chat' }]} containerClasses="mb-6 border-b pb-3 text-sm" />
      <header className="mb-6 space-y-1">
        <h1 className="text-2xl font-bold">Conversaciones</h1>
        <p className="text-sm text-muted-foreground">Encuentra los proyectos con actividad nueva sin repetir conversaciones.</p>
      </header>
      <ChatInbox />
    </section>
  );
}
