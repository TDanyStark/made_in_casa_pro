import { notFound } from "next/navigation";
import { CollectionAccountDetail } from "@/components/collection-accounts/CollectionAccountDetail";
import { collectionPageActor } from "@/lib/services/collection-page-guard";

export default async function AccountDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await collectionPageActor();
  const { id } = await params;
  if (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))) notFound();
  return <CollectionAccountDetail role={actor.role} userId={actor.id} id={Number(id)} />;
}
