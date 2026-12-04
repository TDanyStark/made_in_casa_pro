"use client";

import { useSyncExternalStore } from "react";
import DOMPurify from "dompurify";
import { isProjectImageUrl } from "@/lib/project-image-files";

// Etiquetas que produce el editor tiptap y que se pueden mostrar sin riesgo.
const ALLOWED_TAGS = [
  "p", "h1", "h2", "h3", "h4", "h5", "h6",
  "ul", "ol", "li",
  "b", "strong", "i", "em", "u", "s",
  "a", "code", "pre", "blockquote", "br", "hr",
];
const ALLOWED_ATTR = ["href"];
// http(s), mailto, anclas (#...) y rutas relativas al sitio (/...). Se excluyen
// "//" y "/\" porque el navegador los trata como URL de otro dominio.
// DOMPurify quita los espacios/controles antes de probar la expresión.
const ALLOWED_URI_REGEXP = /^(?:https?:|mailto:|#|\/(?![/\\]))/i;

let hookInstalled = false;

function hardenLink(node: Element) {
  if (node.tagName === "A") {
    node.setAttribute("rel", "noopener noreferrer");
  }
}

function ensureLinkHook() {
  if (hookInstalled) return;
  DOMPurify.addHook("afterSanitizeAttributes", hardenLink);
  hookInstalled = true;
}

/**
 * Sanitiza HTML de usuario (notas tiptap) con una allowlist estricta.
 * Sin DOM disponible (servidor) devuelve "" para no emitir HTML sin sanitizar.
 */
export function sanitizeHtml(html: string | null | undefined, projectId?: number): string {
  if (!html || !DOMPurify.isSupported) return "";
  const config = { ALLOWED_TAGS, ALLOWED_ATTR, ALLOWED_URI_REGEXP };
  if (projectId === undefined) {
    ensureLinkHook();
    return DOMPurify.sanitize(html, config);
  }

  // El hook de imágenes solo debe aplicarse a esta llamada y a este proyecto.
  const purifier = DOMPurify(window);
  purifier.addHook("afterSanitizeAttributes", hardenLink);
  purifier.addHook("uponSanitizeAttribute", (node, data) => {
    if (node.tagName !== "IMG") return;
    // DOMPurify recorta attrValue; la URL original debe ser canónica sin normalizar.
    if (data.attrName === "src") {
      data.keepAttr = data.keepAttr && isProjectImageUrl(node.getAttribute("src"), projectId);
    } else if (data.attrName !== "alt") {
      data.keepAttr = false;
    }
  });
  const body = purifier.sanitize(html, {
    ...config,
    ADD_TAGS: ["img"],
    ADD_ATTR: (attr, tag) => tag === "img" && (attr === "src" || attr === "alt"),
    RETURN_DOM: true,
  });
  if (!(body instanceof Element)) return "";
  body.querySelectorAll("img:not([src])").forEach((img) => img.remove());
  return body.innerHTML;
}

const noopSubscribe = () => () => {};

interface SafeHtmlProps {
  html: string | null | undefined;
  className?: string;
  projectId?: number;
}

/** Renderiza HTML de usuario sanitizado. Usar siempre en lugar de dangerouslySetInnerHTML. */
export function SafeHtml({ html, className, projectId }: SafeHtmlProps) {
  // En SSR/hidratación se renderiza vacío y el contenido se sanitiza en el cliente.
  const isClient = useSyncExternalStore(noopSubscribe, () => true, () => false);
  return (
    <div
      className={className}
      dangerouslySetInnerHTML={{ __html: isClient ? sanitizeHtml(html, projectId) : "" }}
    />
  );
}
