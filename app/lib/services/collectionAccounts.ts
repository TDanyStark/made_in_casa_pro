import { queryOptions } from "@tanstack/react-query";
import type { AccountActor, AccountDetail, AccountFilters, AccountInbox, AccountSubmission, AccountTransition } from "@/lib/collection-accounts";
import type { ApiResponse } from "@/lib/definitions";
import { get, patch, post } from "./apiService";

const endpoint = "collection-accounts";
export const collectionInboxKey = ({ id, role }: AccountActor) => [endpoint, "inbox", id, role] as const;

export function collectionFilterQuery({ ownerId, status, page }: AccountFilters) {
  const params = new URLSearchParams();
  if (ownerId) params.set("ownerId", String(ownerId));
  if (status) params.set("status", status);
  if (page > 1) params.set("page", String(page));
  return params.size ? `?${params}` : "";
}

function responseData<T>(response: ApiResponse<T>): T {
  if (!response.ok || !response.data) throw new Error(response.error ?? "No se pudo completar la solicitud.");
  return response.data;
}

export function accountInboxOptions(actor: AccountActor, filters: AccountFilters = { page: 1 }) {
  const query = collectionFilterQuery(filters);
  return queryOptions({
    queryKey: [...collectionInboxKey(actor), query],
    staleTime: 0,
    queryFn: async () => responseData(await get<AccountInbox>(endpoint + query)),
  });
}

export function accountDetailOptions(actor: AccountActor, id: number) {
  return queryOptions({
    queryKey: [endpoint, "detail", actor.id, actor.role, id],
    staleTime: 0,
    queryFn: async () => responseData(await get<AccountDetail>(`${endpoint}/${id}`)),
  });
}

export async function submitAccount(submission: AccountSubmission) {
  return responseData(await post<{ id: number }>(endpoint, submission));
}

export async function transitionAccount(id: number, transition: AccountTransition) {
  return responseData(await patch<{ id: number }>(`${endpoint}/${id}`, transition));
}
