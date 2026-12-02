import { UserRole } from "./definitions";

export const ADMIN_ONLY_ROLES: readonly UserRole[] = [UserRole.ADMIN];

export const DELETION_ROLES: readonly UserRole[] = [UserRole.ADMIN, UserRole.DIRECTIVO];

export const DIRECTIVO_SCOPE_ROLES: readonly UserRole[] = [
  UserRole.DIRECTIVO,
  UserRole.FINANCIERO,
];

export const LEADERSHIP_ROLES: readonly UserRole[] = [
  ...ADMIN_ONLY_ROLES,
  ...DIRECTIVO_SCOPE_ROLES,
];

export const AUTHENTICATED_ROLES: readonly UserRole[] = [
  UserRole.ADMIN,
  UserRole.DIRECTIVO,
  UserRole.COMERCIAL,
  UserRole.COLABORADOR,
  UserRole.FINANCIERO,
];

export const OPERATIONS_ROLES: readonly UserRole[] = [
  UserRole.ADMIN,
  ...DIRECTIVO_SCOPE_ROLES,
  UserRole.COMERCIAL,
];

export const PROJECT_EDIT_ROLES: readonly UserRole[] = OPERATIONS_ROLES;

// Roles que crean proyectos (financiero no). El orden es el del filtro
// "Creado por" de /projects: comerciales, directivos, admins.
export const PROJECT_CREATOR_ROLES: readonly UserRole[] = [
  UserRole.COMERCIAL,
  UserRole.DIRECTIVO,
  UserRole.ADMIN,
];

/** Only project CC settings: finance is not a directive for this permission. */
export function canEditProjectCc(role: UserRole, userId: number | null | undefined, ownerId: number | null | undefined) {
  if (!userId) return false;
  return role === UserRole.ADMIN || role === UserRole.DIRECTIVO ||
    (role === UserRole.COMERCIAL && userId === ownerId);
}

export const PROJECT_VIEW_ROLES: readonly UserRole[] = [
  ...PROJECT_EDIT_ROLES,
  UserRole.COLABORADOR,
];

// Ven las métricas del proyecto (horas y dinero invertidos): solo dirección.
export const PROJECT_FINANCIALS_VIEW_ROLES: readonly UserRole[] = LEADERSHIP_ROLES;

// Ven el precio de venta del proyecto (el comercial, solo si lo creó).
export const PROJECT_SALE_PRICE_VIEW_ROLES: readonly UserRole[] = OPERATIONS_ROLES;

// Anotan en cuánto se vendió el proyecto (el comercial, solo si lo creó).
export const PROJECT_SALE_PRICE_EDIT_ROLES: readonly UserRole[] = [
  UserRole.ADMIN,
  UserRole.DIRECTIVO,
  UserRole.COMERCIAL,
];

// Corrigen el costo de una tarea externa completada (financiero solo lo ve).
export const TASK_COST_EDIT_ROLES: readonly UserRole[] = [
  UserRole.ADMIN,
  UserRole.DIRECTIVO,
];

export const CREATOR_FILTER_ROLES: readonly UserRole[] = OPERATIONS_ROLES;

// Ven, agregan, editan y borran los costos asociados del proyecto y sus
// categorías (el comercial, solo en proyectos que creó). Nunca colaborador.
export const PROJECT_COSTS_ROLES: readonly UserRole[] = OPERATIONS_ROLES;


// Roles que pueden ver quién creó cada proyecto en la lista de proyectos.
export const PROJECT_CREATOR_VIEW_ROLES: readonly UserRole[] = [
  UserRole.ADMIN,
  UserRole.DIRECTIVO,
];

// Activan a mano una tarea en espera (botón "Activar").
export const TASK_ACTIVATE_ROLES: readonly UserRole[] = [
  UserRole.ADMIN,
  UserRole.DIRECTIVO,
  UserRole.COMERCIAL,
];

export const TASK_OVERRIDE_ROLES: readonly UserRole[] = [
  ...LEADERSHIP_ROLES,
  UserRole.COMERCIAL,
];

export function hasAnyRole(userRole: UserRole, allowedRoles: readonly UserRole[]) {
  return allowedRoles.includes(userRole);
}

export function isDirectivoScopeRole(userRole: UserRole) {
  return DIRECTIVO_SCOPE_ROLES.includes(userRole);
}
