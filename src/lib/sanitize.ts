const FORBIDDEN_TAGS =
  /<\s*\/?\s*(script|iframe|object|embed|form|input|button|textarea|select|meta|link|base|svg|math)[^>]*>/gi;
const EVENT_HANDLERS = /\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi;
const JS_PROTOCOLS = /\b(href|src|xlink:href|action)\s*=\s*(["'])\s*(javascript|vbscript|data:text\/html)[^"']*\2/gi;
const STYLE_DANGER = /(expression\s*\(|javascript:|@import|behavior\s*:|url\s*\(\s*["']?\s*javascript:)/gi;

/**
 * Strictly sanitizes organizer-authored custom HTML blocks to prevent cross-tenant XSS.
 * Strips script/iframe/form/svg tags, inline event handlers, and dangerous URI protocols.
 */
export function sanitizeCustomHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(FORBIDDEN_TAGS, "")
    .replace(EVENT_HANDLERS, "")
    .replace(JS_PROTOCOLS, '$1="#"')
    .trim();
}

/**
 * Sanitizes organizer-authored custom CSS and scopes selectors safely.
 */
export function sanitizeCustomCss(css: string, scopeClass: string): string {
  const cleaned = css
    .replace(STYLE_DANGER, "")
    .replace(/<\/?style[^>]*>/gi, "")
    .trim();

  if (!cleaned) return "";

  // Scope top-level rules to the custom block wrapper so organizer CSS cannot break page chrome
  return cleaned.replace(/(^|\})\s*([^{}@]+)\{/g, (_match, brace: string, selector: string) => {
    const scoped = selector
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => `.${scopeClass} ${s}`)
      .join(", ");
    return `${brace}\n${scoped} {`;
  });
}
