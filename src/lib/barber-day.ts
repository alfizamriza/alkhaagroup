// Day boundaries in Asia/Jakarta (UTC+7, no DST) for timestamptz filters.

export function isIsoDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00+07:00`);
  return !Number.isNaN(d.getTime()) && new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(d) === value;
}

/** [from, to) ISO timestamps covering one Jakarta calendar day. */
export function jakartaDayRange(date: string) {
  const start = new Date(`${date}T00:00:00+07:00`);
  return { from: start.toISOString(), to: new Date(start.getTime() + 86_400_000).toISOString() };
}
