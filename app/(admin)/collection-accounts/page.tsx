import { CollectionAccounts } from "@/components/collection-accounts/CollectionAccounts";
import { collectionPageActor } from "@/lib/services/collection-page-guard";

export default async function CollectionAccountsPage() {
  const actor = await collectionPageActor();
  return <CollectionAccounts role={actor.role} userId={actor.id} />;
}
