/** Job states shared by the server and the browser. */
export const ACTIVE_STATUSES = ["submitting", "queued", "in_progress"] as const;
export const isActive = (s: string): boolean => (ACTIVE_STATUSES as readonly string[]).includes(s);
