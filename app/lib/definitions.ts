import { LucideProps } from 'lucide-react'
import { ForwardRefExoticComponent, RefAttributes } from 'react'
import { z } from 'zod'

export const SignupFormSchema = z.object({
  email: z.string().email({ message: 'Please enter a valid email.' }).trim(),
  password: z
    .string()
    .min(6, { message: 'Be at least 8 characters long' })
})

export type FormState =
  | {
      errors?: {
        email?: string[]
        password?: string[]
        general?: string
      }
      message?: string
      submittedData?: {
        email?: string
      }
    }
  | undefined

export type UserType = {
  id: number;
  name: string;
  email: string;
  password?: string;
  rol_id: UserRole; // 1: admin, 2: directivo, 3: comercial, 4: colaborador, 5: financiero
  is_internal?: boolean | null; // relevant for colaboradores externos
  pending_tasks_count?: number | null;
  must_change_password?: boolean;
  last_login?: string;
  is_active?: boolean;
  created_at?: string;
  monthly_salary?: number | null; // sueldo mensual (solo internos)
}

export type ColaboradorType = UserType & {
  rol_id: UserRole.COLABORADOR;
  area_id?: number;
  skills?: string[];
  is_internal: boolean;
}

export enum UserRole {
  ADMIN = 1,
  DIRECTIVO = 2,
  COMERCIAL = 3,
  COLABORADOR = 4,
  FINANCIERO = 5,
  NO_AUTHENTICADO = 0
}

export type LinksType = {
  name?: string;
  route: string;
  icon?: ForwardRefExoticComponent<Omit<LucideProps, "ref"> & RefAttributes<SVGSVGElement>>;
  roles: readonly UserRole[];
}

export type ClientType = {
  id: number;
  name: string;
  accept_business_units?: boolean;
  country?: CountryType;
}

export type CountryType = {
  id: number;
  name: string;
  flag: string;
}

export type ManagerType = {
  id?: number;
  client_id: number;
  name: string;
  email: string;
  phone?: string;
  biography?: string;
  client_info?: ClientType;
};

export type BrandType = {
  id?: number;
  name: string;
  manager_id: number;
  /**
   * Cliente dueño de la marca. Desde la migración 012 es una columna propia de
   * `brands`, ya no se deriva de `managers.client_id`: trasladar al gerente no
   * cambia el cliente de la marca.
   */
  client_id?: number;
  business_unit_id?: number;
  manager?: ManagerType;
  client_info?: ClientType;
};

// ─── Historiales de responsable ─────────────────────────────────────────────

export type BrandManagerHistoryEntry = {
  id: number;
  brandId: number;
  previousManagerId: number | null;
  previousManagerName: string | null;
  newManagerId: number;
  newManagerName: string | null;
  changedBy: number | null;
  changedByName: string | null;
  reason: string | null;
  changedAt: string;
};

export type ManagerClientHistoryEntry = {
  id: number;
  managerId: number;
  previousClientId: number | null;
  previousClientName: string | null;
  newClientId: number;
  newClientName: string | null;
  changedBy: number | null;
  changedByName: string | null;
  reason: string | null;
  changedAt: string;
};

// ─── Traslado de gerente entre clientes ─────────────────────────────────────

/** Marca que quedaría huérfana si el gerente se traslada. */
export type TransferPreviewBrand = {
  id: number;
  name: string;
};

/** Proyecto activo (no archivado) del gerente: pasará al nuevo gerente de su marca. */
export type TransferPreviewProject = {
  id: number;
  title: string;
  status: ProjectStatus;
  brand_id: number;
  brand_name: string | null;
};

export type TransferPreviewSuccessor = {
  id: number;
  name: string;
  email: string;
};

export type ManagerTransferPreview = {
  manager: ManagerType;
  /** Cliente al que pertenece hoy el gerente */
  current_client: ClientType | null;
  brands: TransferPreviewBrand[];
  projects: TransferPreviewProject[];
  /** Otros gerentes del cliente actual, candidatos a heredar sus marcas */
  available_managers: TransferPreviewSuccessor[];
};

export type BrandReassignment = {
  brand_id: number;
  new_manager_id: number;
};

export type ManagerTransferResult = {
  manager: ManagerType | null;
  previous_client_id: number;
  new_client_id: number;
  /** Marcas entregadas a un sucesor; se quedan en el cliente que el gerente deja. */
  reassigned_brands: number;
  /** Proyectos de las marcas reasignadas: siguen al nuevo gerente de su marca sin escribirse. */
  followed_projects: number;
};

export type BrandsAndManagersType = {
  id: number;
  brand_name: string;
  manager_id: number;
  manager_name?: string;
  /** Cliente propio de la marca (brands.client_id) */
  client_id?: number;
};

export type ManagersParams ={
  clientId?: string;
  page?: string;
  search?: string;
  endpoint: string; // Nuevo parámetro para el endpoint
}

export interface BusinessUnitType {
  id: number;
  name: string;
}

export type AreaType = {
  id?: number;
  name: string;
};

export type SkillType = {
  id: number;
  name: string;
  selected?: boolean;
};

export type UserSkillType = {
  user_id: number;
  skill_id: number;
  skill_name: string;
};

// response API using apiService.ts
export type ApiResponse<T> ={
  data?: T;
  error?: string;
  status: number;
  ok: boolean;
};

export type ApiResponseWithPagination<T> = {
  data: T;
  pageCount: number;
  currentPage: number;
  total: number;
}

export type ProductCategoryType = {
  id: number;
  name: string;
};

export type ProductType = {
  id: number;
  name: string;
  description: string | null;
  category_id: number | null;
  category_name: string | null;
  is_active: number;
  created_at: string;
};

export type TaskType = 'execution' | 'validation';
export type TaskFlag = 'new' | 'correction' | 'adjustment';

export type TemplateQuoter = {
  user_id: number;
  user_name: string;
};

export type ProductTaskTemplateType = {
  id: number;
  product_id: number;
  title: string;
  description: string | null;
  area_id: number | null;
  area_name: string | null;
  assigned_user_id: number | null;
  assigned_user_name: string | null;
  assigned_user_rol_id: number | null;
  order_index: number;
  task_type: TaskType;
  requires_quote: number; // 0 | 1
  assign_to_commercial: number; // 0 | 1
  created_at: string;
  /** Pre-configured external quoters (only present when requires_quote=1) */
  quoters?: TemplateQuoter[];
};

// ─── Projects module ────────────────────────────────────────────────────────

export type CampaignType = {
  id: number;
  name: string;
  client_id: number | null;
  client_name?: string;
  created_at: string;
};

export type ProjectStatus = 'active' | 'paused' | 'completed' | 'archived' | 'in_adjustments';

export type ProjectBrandRef = { id: number; name: string };

export type ProjectType = {
  id: number;
  title: string;
  /** Marca principal: define cliente, gerente, carpeta de Drive y correos */
  brand_id: number;
  brand_name: string;
  /** Marcas adicionales vinculadas (mismo cliente), ordenadas por nombre */
  additional_brands?: ProjectBrandRef[];
  /** Gerente actual: se lee siempre de la marca principal (`brands.manager_id`) */
  manager_id: number;
  manager_name: string;
  /** Gerente con el que se creó el proyecto: fijo (migración 025) */
  created_manager_id: number;
  created_manager_name: string | null;
  /** Cliente de la creación: fijo */
  client_id: number;
  client_name: string;
  /** Cliente actual: el de la marca principal (`brands.client_id`) */
  current_client_id: number | null;
  current_client_name: string | null;
  campaign_id: number | null;
  campaign_name: string | null;
  product_id: number | null;
  product_name: string | null;
  product_category_name: string | null;
  drive_folder_id: string | null;
  drive_folder_url: string | null;
  notes: string | null;
  ideal_delivery_at: string | null;
  oc: string | null;
  billing_closed_at: string | null;
  status: ProjectStatus;
  progress: number;
  created_by: number | null;
  created_by_name: string | null;
  created_at: string;
  updated_at: string;
  completed_at?: string;
  // aggregates (populated in list queries)
  co_manager_count?: number;
};

export type ProjectDetailType = ProjectType & {
  cc_user_ids?: number[];
  co_managers: Array<{ id: number; name: string; email: string }>;
  /** En cuánto se vendió; ausente cuando el rol no puede verlo. */
  sale_price?: number | null;
};

export type DrivePermissionRole = "reader" | "writer" | "owner" | string;

export type DrivePermissionType = "user" | "group" | "domain" | "anyone" | string;

export type ProjectDrivePermission = {
  id: string;
  type: DrivePermissionType;
  role: DrivePermissionRole;
  emailAddress: string | null;
  displayName: string | null;
  domain: string | null;
  inherited: boolean;
  isConnectedAccount: boolean;
  canDelete: boolean;
};

export type ProjectDriveFailureCode =
  | "NO_GOOGLE_ACCOUNT"
  | "POLICY_OR_RESTRICTION"
  | "TRANSIENT_OR_UNKNOWN";

export type ProjectDriveRecipientSource =
  | "leadership"
  | "creator"
  | "task_assignee";

export type ProjectDriveExpectedRecipient = {
  email: string;
  name: string | null;
  sources: ProjectDriveRecipientSource[];
  expectedRole: "writer";
  status: "has_access" | "insufficient_role" | "missing";
  actualRole: DrivePermissionRole | null;
  accessVia: "direct" | "domain" | "anyone" | null;
  failureCode: ProjectDriveFailureCode | null;
  lastAttemptAt: string | null;
  hasUnverifiableGroupAccess: boolean;
};

export type ProjectDrivePermissionsResponse = {
  canShare: boolean;
  permissions: ProjectDrivePermission[];
  expectedRecipients?: ProjectDriveExpectedRecipient[];
};

export type DriveSyncWarning = {
  code: "DRIVE_ACCESS_SYNC_FAILED";
  message: string;
};

export type ProjectAdjustmentType = {
  id: number;
  project_id: number;
  version_number: number;
  drive_folder_id: string | null;
  drive_folder_url: string | null;
  status: 'active' | 'completed';
  notes: string | null;
  created_at: string;
  completed_at?: string;
  task_count?: number;
  /** Real number of completed tasks of the version (never the stored, rounded progress). */
  completed_task_count?: number;
};

/**
 * A new adjustment may be created only when the latest version has at least one
 * task and every one of its tasks is completed. Stored project/version status
 * and progress are ignored; a missing or empty version is never eligible.
 * Counts may arrive as strings (PostgreSQL COUNT).
 */
export function canCreateAdjustmentAfter(
  latest: Pick<ProjectAdjustmentType, "task_count" | "completed_task_count"> | null | undefined
): boolean {
  if (!latest) return false;
  const total = Number(latest.task_count ?? 0);
  const completed = Number(latest.completed_task_count ?? 0);
  return total > 0 && completed === total;
}

// ─── Project costs (odd/tasks/project-costs.md) ──────────────────────────────

export type ProjectCostCategoryType = {
  id: number;
  name: string;
  created_by: number | null;
  created_at: string;
};

/** Associated cost of a project (not a task cost), always tied to one version. */
export type ProjectCostType = {
  id: number;
  project_id: number;
  adjustment_id: number;
  version_number: number;
  category_id: number;
  category_name: string;
  description: string | null;
  amount: number;
  /** YYYY-MM-DD */
  incurred_at: string;
  task_id: number | null;
  task_title: string | null;
  created_by: number | null;
  created_by_name: string | null;
  updated_by: number | null;
  created_at: string;
  updated_at: string;
};

export type ProjectCostsTotalType = {
  total: number;
  by_category: { category_id: number; category_name: string; total: number }[];
};

export const PROJECT_COST_VERSION_REQUIRED_MESSAGE =
  "Selecciona la versión del proyecto a la que pertenece el costo.";
export const PROJECT_COST_VERSION_FOREIGN_MESSAGE = "La versión indicada no pertenece al proyecto.";
export const PROJECT_COST_TASK_FOREIGN_MESSAGE = "La tarea indicada no pertenece a esa versión del proyecto.";
export const PROJECT_COST_CATEGORY_MISSING_MESSAGE = "La categoría indicada no existe.";

/** Raised when a cost cannot be tied to its version, category or task; API routes map it to 400. */
export class ProjectCostError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProjectCostError";
  }
}

/**
 * Version a cost belongs to (S5): the given one when it is a version of the project;
 * when none is given, the only version, or an error when the project has 2+.
 */
export function resolveCostAdjustmentId(
  versions: readonly { id: number }[],
  adjustmentId: number | null | undefined
): number {
  if (adjustmentId !== undefined && adjustmentId !== null) {
    if (!versions.some((v) => v.id === adjustmentId)) {
      throw new ProjectCostError(PROJECT_COST_VERSION_FOREIGN_MESSAGE);
    }
    return adjustmentId;
  }
  if (versions.length !== 1) throw new ProjectCostError(PROJECT_COST_VERSION_REQUIRED_MESSAGE);
  return versions[0].id;
}

export const TASK_VERSION_MISSING_MESSAGE =
  "El proyecto no tiene una versión. No se puede crear la tarea sin versión.";
export const TASK_VERSION_FOREIGN_MESSAGE = "La versión indicada no pertenece al proyecto.";

/** Raised when a task cannot be attached to a version of its project; API routes map it to 400. */
export class TaskVersionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TaskVersionError";
  }
}

export type ProjectTaskStatus = 'not_started' | 'waiting' | 'in_progress' | 'paused' | 'completed' | 'blocked';

/**
 * Input to create a project task. `adjustment_id` is optional here: when omitted
 * it is resolved to the project's base version (v1), so every stored task has one.
 */
export type CreateProjectTaskInput = {
  project_id: number;
  template_id?: number | null;
  title: string;
  description?: string | null;
  area_id?: number | null;
  assigned_user_id?: number | null;
  status?: ProjectTaskStatus;
  task_type?: TaskType;
  task_flag?: TaskFlag;
  requires_quote?: number;
  assign_to_commercial?: number;
  order_index: number;
  adjustment_id?: number | null;
};

export type ProjectTaskType = {
  id: number;
  project_id: number;
  template_id: number | null;
  title: string;
  description: string | null;
  area_id: number | null;
  area_name: string | null;
  assigned_user_id: number | null;
  assigned_user_name: string | null;
  assigned_user_rol_id: number | null;
  assigned_user_is_internal?: number | null; // 0 | 1 | null
  status: ProjectTaskStatus;
  task_type: TaskType;
  task_flag: TaskFlag;
  adjustment_id: number | null;
  requires_quote: number; // 0 | 1
  assign_to_commercial: number; // 0 | 1
  order_index: number;
  created_at: string;
  updated_at: string;
  assigned_at?: string;
  completed_at?: string;
  quoter_ids?: number[];
  // completion fields
  delivery_url: string | null;
  delivery_notes?: string | null;
  completion_cost: number | null;
  progress_percent: number;
  progress_minutes: number;
  // aggregates
  quote_count?: number;
  pending_quote_count?: number;
};

export type TaskTransitionType = {
  id: number;
  task_id: number;
  project_id: number;
  from_status: string | null;
  to_status: string;
  from_flag: string | null;
  to_flag: string | null;
  moved_by: number | null;
  moved_by_name: string | null;
  notes: string | null;
  transitioned_at: string;
};

export type TaskCommandCenterFilters = {
  page?: number;
  limit?: number;
  creatorUserId?: number;
  areaId?: number;
  assignedUserId?: number;
  statuses?: ProjectTaskStatus[];
  taskType?: TaskType;
  taskFlag?: TaskFlag;
  assignedFrom?: Date;
  assignedTo?: Date;
  completedFrom?: Date;
  completedTo?: Date;
};

export type MyTaskRowPaginated = {
  // Core task
  id: number;
  title: string;
  description: string | null;
  project_id: number;
  area_id: number | null;
  area_name: string | null;
  assigned_user_id: number | null;
  assigned_user_name: string | null;
  assigned_user_rol_id: number | null;
  assigned_user_is_internal?: number | null; // 0 | 1 | null
  status: ProjectTaskStatus;
  task_type: TaskType;
  task_flag: TaskFlag;
  adjustment_id: number | null;
  version_number: number;
  requires_quote: number;
  assign_to_commercial: number;
  order_index: number;
  assigned_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
  quoter_ids?: number[];
  quote_count?: number;
  pending_quote_count?: number;
  // completion fields
  delivery_url: string | null;
  delivery_notes?: string | null;
  completion_cost: number | null;
  progress_percent: number;
  progress_minutes: number;
  // Joined fields
  project_title: string;
  product_name: string | null;
  brand_id: number | null;
  brand_name: string | null;
  creator_user_id: number | null;
  creator_user_name: string | null;
};

/** A completed task of the same project, shown as history in the task work sheet. */
export type TaskWorkHistoryItem = {
  id: number;
  title: string;
  task_type: TaskType;
  status: ProjectTaskStatus;
  version_number: number;
  assigned_user_name: string | null;
  completed_at: string | null;
  delivery_url: string | null;
  /** HTML notes from the transition to `completed`. */
  delivery_notes: string | null;
};

/** Everything a collaborator needs to work on a task without leaving Mis Tareas. */
export type TaskWorkContext = {
  task_id: number;
  project_id: number;
  /** Version Drive folder when the task belongs to one, else the project folder. */
  drive_folder_url: string | null;
  project_notes: string | null;
  version_notes: string | null;
  version_number: number;
  previous_tasks: TaskWorkHistoryItem[];
};

export type MyTasksFilters = {
  page?: number;
  limit?: number;
  statuses?: ProjectTaskStatus[];
  brandId?: number;
  creatorUserId?: number;
  assignedFrom?: Date;
  assignedTo?: Date;
  q?: string;
};

export type TaskCommandCenterRow = {
  id: number;
  title: string;
  project_id: number;
  project_title: string;
  product_name: string | null;
  assigned_user_id: number | null;
  assigned_user_name: string | null;
  assigned_user_is_internal: boolean | null;
  task_flag: TaskFlag;
  task_type: TaskType;
  status: ProjectTaskStatus;
  requires_quote: number; // 0 | 1
  assigned_at: string | null;
  completed_at: string | null;
  version_number: number | null;
  // deliverable fields (populated for completed tasks)
  delivery_url: string | null;
  delivery_notes?: string | null;
  progress_minutes: number;
};

export type QuoteStatus = 'pending' | 'accepted' | 'rejected';

export type TaskQuoteType = {
  id: number;
  task_id: number;
  task_title?: string;
  project_id?: number;
  user_id: number;
  user_name: string;
  price: number | null;
  delivery_days: number | null;
  delivery_hours: number | null;
  delivery_minutes: number | null;
  notes: string | null;
  status: QuoteStatus;
  created_at: string;
  updated_at: string;
};

export const QuoteSubmissionSchema = z.object({
  price: z.coerce.number().positive(),
  delivery_days: z.coerce.number().int().nonnegative().optional().nullable(),
  delivery_hours: z.coerce.number().int().nonnegative().optional().nullable(),
  delivery_minutes: z.coerce.number().int().nonnegative().optional().nullable(),
  notes: z.string().optional().nullable(),
}).refine((data) => {
  const total = (data.delivery_days || 0) + (data.delivery_hours || 0) + (data.delivery_minutes || 0);
  return total > 0;
}, {
  message: "At least one time unit (days, hours, or minutes) must be provided and positive.",
  path: ["delivery_days"],
});

export type TaskQuoteInvitationType = {
  id: number;
  task_id: number;
  task_title?: string;
  project_id?: number;
  project_name?: string;
  user_id: number;
  user_name: string;
  invited_by: number | null;
  invited_by_name: string | null;
  invited_at: string;
  // joined from task_quotes
  quote_status?: QuoteStatus | null;
};

// ─── Notification System Types ───────────────────────────────────────────────

export type EmailConnectionStatus = "connected" | "invalid" | "disconnected";
export type EmailProvider = "gmail";

export type UserEmailConnectionType = {
  id: number;
  user_id: number;
  provider: EmailProvider;
  email: string;
  access_token: string | null;
  refresh_token: string | null;
  expires_at: string | null;
  scopes: string | null;
  status: EmailConnectionStatus;
  last_error: string | null;
  created_at: string;
  updated_at: string;
};

export type NotificationEventType = {
  id: number;
  event_type: string;
  project_id: number | null;
  task_id: number | null;
  adjustment_id: number | null;
  actor_user_id: number | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
};

export type DeliveryStatus = "pending" | "sent" | "failed" | "skipped";
export type DeliveryProvider = "gmail" | "smtp" | "resend";

export type NotificationDeliveryType = {
  id: number;
  event_id: number;
  recipient_user_id: number | null;
  recipient_email: string;
  sender_user_id: number | null;
  provider: DeliveryProvider;
  status: DeliveryStatus;
  error: string | null;
  gmail_thread_id: string | null;
  message_id: string | null;
  sent_at: string | null;
  created_at: string;
};

export type ThreadProvider = "gmail" | "smtp" | "resend";

export type ProjectEmailThreadType = {
  id: number;
  project_id: number;
  adjustment_id: number | null;
  thread_key: string;
  provider: ThreadProvider;
  gmail_thread_id: string | null;
  root_message_id: string | null;
  created_by_user_id: number | null;
  created_at: string;
  updated_at: string;
};
