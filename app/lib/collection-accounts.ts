import { UserRole } from "@/lib/definitions";
import { LEADERSHIP_ROLES } from "@/lib/role-groups";

export const COLLECTION_ROUTE = "/collection-accounts";
export const collectionRoles = [...LEADERSHIP_ROLES, UserRole.COLABORADOR] as const;
export const reviewRoles = [UserRole.ADMIN, UserRole.FINANCIERO] as const;
export const accountStatuses = ["review", "approved", "paid", "cancelled"] as const;
export type AccountStatus = (typeof accountStatuses)[number];
export const statusLabels: Record<AccountStatus, string> = { review: "En revisión", approved: "Aprobada", paid: "Pagada", cancelled: "Anulada" };
export const accountNumber = (id: number) => `CC-${String(id).padStart(4, "0")}`;

export type AccountPerson = { id: number; name: string };
export type AccountTask = { id: number; title: string; project: string; amount: number };
export type AccountSummary = { id: number; concept: string; owner: AccountPerson; recipient: AccountPerson; status: AccountStatus; sentAt: string; total: number; taskCount: number };
export type AccountEvent = { status: AccountStatus; actor: AccountPerson; at: string; reason: string | null; taskId: number | null };
export type AccountDetail = AccountSummary & { tasks: AccountTask[]; events: AccountEvent[] };
export type AccountInbox = {
  data: AccountSummary[]; pageCount: number; currentPage: number; total: number;
  paidTotal: number; paidCount: number; collaborators: AccountPerson[];
  availableTasks: AccountTask[]; recipients: AccountPerson[];
  notices: { accountId: number; sender: string; sentAt: string }[];
};
export type AccountActor = { id: number; role: UserRole };
export type AccountFilters = { ownerId?: number; status?: AccountStatus; page: number };
export type AccountSubmission = { concept: string; taskIds: number[]; recipientId: number };
export type AccountTransition = { action: "approve" | "pay" } | { action: "cancel"; reason: string; taskId?: number };
