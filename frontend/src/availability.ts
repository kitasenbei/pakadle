// Availability is a set of real half-hours: floor(ms since the Unix epoch / 30 minutes). Grids show
// one week at a time in the viewer's own time zone, one cell per local hour.
const SLOT_MS = 30 * 60 * 1000
// How many weeks past this one a player can mark (the server keeps the same range).
export const WEEKS_AHEAD = 12

export function slotAt(date: Date): number {
  return Math.floor(date.getTime() / SLOT_MS)
}

// Monday 00:00 of the week holding this date, in the viewer's time zone.
export function startOfWeek(date: Date): Date {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7))
  return start
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days)
}

// Built from calendar fields, so a week with a daylight-saving change still lines up.
export function cellStart(weekStart: Date, day: number, hour: number): Date {
  return new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + day, hour)
}

function cellSlots(weekStart: Date, day: number, hour: number): [number, number] {
  const first = slotAt(cellStart(weekStart, day, hour))
  return [first, first + 1]
}

export function isCellFree(slots: ReadonlySet<number>, weekStart: Date, day: number, hour: number): boolean {
  const [a, b] = cellSlots(weekStart, day, hour)
  return slots.has(a) && slots.has(b)
}

export function setCell(
  slots: ReadonlySet<number>,
  weekStart: Date,
  day: number,
  hour: number,
  free: boolean,
): Set<number> {
  const next = new Set(slots)
  for (const slot of cellSlots(weekStart, day, hour)) {
    if (free) next.add(slot)
    else next.delete(slot)
  }
  return next
}

export function isCellPast(weekStart: Date, day: number, hour: number): boolean {
  return cellStart(weekStart, day, hour + 1).getTime() <= Date.now()
}

export function viewerTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone
}
