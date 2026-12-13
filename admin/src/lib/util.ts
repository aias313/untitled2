import { randomBytes } from "node:crypto";

export function token(bytes = 18) {
  return randomBytes(bytes).toString("base64url");
}

/** Parse "1,234.50" or "$99" into integer cents. Empty -> 0. */
export function toCents(value: FormDataEntryValue | string | null | undefined): number {
  if (value == null) return 0;
  const n = Number(String(value).replace(/[^0-9.\-]/g, ""));
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

export function money(cents: number | null | undefined, currency = "CAD") {
  return new Intl.NumberFormat("en-CA", { style: "currency", currency }).format((cents ?? 0) / 100);
}

export function centsToInput(cents: number | null | undefined) {
  return ((cents ?? 0) / 100).toFixed(2);
}

export function today() {
  return localDate(new Date());
}

export function localDate(d: Date) {
  const tz = process.env.TZ_NAME ?? "America/Toronto";
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

export function addDays(date: string, days: number) {
  const d = new Date(date + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function fmtDate(date: string | null | undefined) {
  if (!date) return "—";
  const d = new Date(date.length === 10 ? date + "T12:00:00Z" : date);
  return d.toLocaleDateString("en-CA", { year: "numeric", month: "short", day: "numeric", timeZone: date.length === 10 ? "UTC" : undefined });
}

export function fmtDateTime(iso: string | null | undefined) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-CA", {
    timeZone: process.env.TZ_NAME ?? "America/Toronto",
    year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
  });
}

export function hours(minutes: number) {
  return String(Number((minutes / 60).toFixed(2)));
}

export function str(fd: FormData, key: string): string | null {
  const v = fd.get(key);
  if (v == null) return null;
  const s = String(v).trim();
  return s === "" ? null : s;
}

export function req(fd: FormData, key: string): string {
  const v = str(fd, key);
  if (!v) throw new Error(`${key} is required`);
  return v;
}

export function num(fd: FormData, key: string): number | null {
  const v = str(fd, key);
  if (v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function contactName(c: { firstName: string | null; lastName: string | null; email: string | null }) {
  const n = [c.firstName, c.lastName].filter(Boolean).join(" ");
  return n || c.email || "Unnamed";
}

export function appUrl() {
  return (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
}

export function escapeHtml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export const TZ = process.env.TZ_NAME ?? "America/Toronto";

/** "2026-12-13T09:30" typed in the business time zone -> UTC ISO string. */
export function zonedInputToIso(local: string, tz = TZ) {
  const asUtc = new Date(local + ":00Z");
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
      .formatToParts(asUtc).map((p) => [p.type, p.value]),
  );
  const seen = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
  return new Date(asUtc.getTime() - (seen - asUtc.getTime())).toISOString();
}

/** UTC ISO -> "YYYY-MM-DDTHH:mm" in the business time zone, for datetime-local inputs. */
export function isoToZonedInput(iso: string | null | undefined, tz = TZ) {
  if (!iso) return "";
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
      .formatToParts(new Date(iso)).map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
