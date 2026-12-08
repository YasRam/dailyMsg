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
