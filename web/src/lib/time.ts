// Clock reads, kept out of components. Server pages render once per request,
// so "now" means the time of the request.

/** True while a time is still ahead (pauses, cooling down). */
export function isFuture(iso: string | null | undefined): boolean {
  return !!iso && new Date(iso).getTime() > Date.now();
}

/** End of a closed trade's chart: some hours after the exit, never in the future. Unix seconds. */
export function chartEndAfter(iso: string, hours = 24): number {
  return Math.floor(Math.min(Date.now(), new Date(iso).getTime() + hours * 3600e3) / 1000);
}

/** Hours since a time (0 if missing or in the future). */
export function hoursSince(iso: string | null | undefined): number {
  return iso ? Math.max(0, (Date.now() - new Date(iso).getTime()) / 3600e3) : 0;
}

/** The time of this request (ms). Server pages pass it down, so the browser shows the same moment. */
export function nowMs(): number {
  return Date.now();
}
