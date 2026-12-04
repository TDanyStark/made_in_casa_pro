const PROJECT_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];
const MAX_PROJECT_IMAGE_BYTES = 10 * 1024 * 1024;
export const PROJECT_IMAGE_ACCEPT = PROJECT_IMAGE_TYPES.join(",");

// Client-side feedback only; the upload API also verifies the file signature.
export function validateImageFile(file: File): string | null {
  if (file.size > MAX_PROJECT_IMAGE_BYTES) return "Las imágenes no pueden superar 10 MiB cada una";
  if (!file.size || !PROJECT_IMAGE_TYPES.includes(file.type)) return "Adjunta una imagen PNG, JPEG o WebP válida";
  return null;
}

const PROJECT_IMAGE_PATH = /^\/api\/projects\/([1-9][0-9]{0,9})\/images\/([1-9][0-9]{0,9})$/;
const MAX_IMAGE_ROUTE_ID = 2_147_483_647;

// Match the API descriptor literally rather than resolving or normalizing URLs.
export function isProjectImageUrl(src: unknown, projectId: number): src is string {
  if (typeof src !== "string") return false;
  const match = PROJECT_IMAGE_PATH.exec(src);
  return !!match && match[0] === src && Number(match[1]) === projectId &&
    projectId <= MAX_IMAGE_ROUTE_ID && Number(match[2]) <= MAX_IMAGE_ROUTE_ID;
}
