const TZ = "Africa/Cairo";

/** YYYY-MM-DD in Cairo time, optionally shifted by days. */
export function cairoDate(offsetDays = 0): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(
    new Date(Date.now() + offsetDays * 86_400_000),
  );
}

const dayFormatter = new Intl.DateTimeFormat("ar-EG", {
  timeZone: TZ,
  weekday: "long",
  day: "numeric",
  month: "long",
});

const dateTimeFormatter = new Intl.DateTimeFormat("ar-EG", {
  timeZone: TZ,
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
});

/** "الأربعاء، ٩ ديسمبر" — accepts YYYY-MM-DD or ISO timestamp. */
export const formatDay = (value: string) =>
  dayFormatter.format(new Date(value.length === 10 ? `${value}T12:00:00Z` : value));

export const formatDateTime = (iso: string) => dateTimeFormatter.format(new Date(iso));

/** Current hour in Cairo (0–23). */
export function cairoHour(): number {
  return Number(
    new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", hourCycle: "h23" }).format(new Date()),
  );
}

/** Days since a fixed epoch — used to rotate default quotes daily. */
export function dayIndex(): number {
  return Math.floor(new Date(`${cairoDate()}T00:00:00Z`).getTime() / 86_400_000);
}

const shortDay = new Intl.DateTimeFormat("ar-EG", { timeZone: TZ, day: "numeric", month: "long", year: "numeric" });
export const formatFullDate = (value: string) => shortDay.format(new Date(`${value}T12:00:00Z`));

export function daysLeftText(days: number): string {
  if (days === 0) return "النهارده! 🎉";
  if (days === 1) return "بكرة";
  if (days === 2) return "بعد بكرة";
  const n = days.toLocaleString("ar-EG");
  if (days <= 10) return `فاضل ${n} أيام`;
  return `فاضل ${n} يوم`;
}
