/**
 * Errores de dominio identificables por código.
 *
 * La capa de queries no conoce HTTP. Lanza `DomainError` con un código y el
 * handler de la ruta lo traduce al status correcto (400 / 404 / 409) en vez de
 * caer en el `catch` genérico que devuelve 500.
 */

export type DomainErrorCode =
  /** El gerente indicado no existe */
  | "MANAGER_NOT_FOUND"
  /** El gerente no pertenece al cliente de la marca / proyecto */
  | "MANAGER_CLIENT_MISMATCH"
  /** El email ya lo usa otro gerente (managers.email es UNIQUE global) */
  | "EMAIL_IN_USE"
  /** El cliente destino del traslado es el mismo que el actual */
  | "SAME_CLIENT"
  | "CLIENT_NOT_FOUND"
  | "BRAND_NOT_FOUND"
  | "BRAND_HAS_PROJECTS"
  | "PROJECT_NOT_FOUND"
  | "INVALID_PROJECT_CC"
  | "PROJECT_DELETE_CONFLICT"
  | "PROJECT_BRAND_CHANGED"
  /** Una marca adicional del proyecto pertenece a otro cliente */
  | "BRAND_CLIENT_MISMATCH"
  /** La marca principal se envió también como marca adicional */
  | "ADDITIONAL_BRAND_IS_PRINCIPAL"
  /** El traslado dejaría marcas (o proyectos vía su marca) con el gerente que se va */
  | "BRANDS_WITHOUT_SUCCESSOR"
  /** El gerente de un proyecto nuevo no es el gerente de su marca principal */
  | "MANAGER_NOT_BRAND_MANAGER";

export class DomainError extends Error {
  readonly code: DomainErrorCode;

  constructor(code: DomainErrorCode, message: string) {
    super(message);
    this.name = "DomainError";
    this.code = code;
    // Necesario para que `instanceof` funcione al compilar a ES5/CommonJS.
    Object.setPrototypeOf(this, DomainError.prototype);
  }
}

export function isDomainError(error: unknown): error is DomainError {
  return error instanceof DomainError;
}

/** Status HTTP por defecto para cada código de dominio. */
export const DOMAIN_ERROR_STATUS: Record<DomainErrorCode, number> = {
  MANAGER_NOT_FOUND: 404,
  MANAGER_CLIENT_MISMATCH: 400,
  EMAIL_IN_USE: 409,
  SAME_CLIENT: 400,
  CLIENT_NOT_FOUND: 404,
  BRAND_NOT_FOUND: 404,
  BRAND_HAS_PROJECTS: 409,
  PROJECT_NOT_FOUND: 404,
  INVALID_PROJECT_CC: 400,
  PROJECT_DELETE_CONFLICT: 409,
  PROJECT_BRAND_CHANGED: 409,
  BRAND_CLIENT_MISMATCH: 400,
  ADDITIONAL_BRAND_IS_PRINCIPAL: 400,
  BRANDS_WITHOUT_SUCCESSOR: 400,
  MANAGER_NOT_BRAND_MANAGER: 400,
};
