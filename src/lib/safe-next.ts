/**
 * Only allow same-site relative redirects. Rejects "//host", "/\host" (which
 * browsers treat as "//host"), and control characters that some parsers strip.
 */
export function safeNext(next: string | null | undefined, fallback = "/studio"): string {
  if (!next || next.length > 2000 || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(next)) return fallback;
  return next;
}
