export type FocusPriority = "high" | "medium" | "low";
export type FocusUrgency = "overdue" | "today" | "upcoming" | "someday";

const priorityRank: Record<FocusPriority, number> = { high: 0, medium: 1, low: 2 };
const urgencyRank: Record<FocusUrgency, number> = {
  overdue: 0,
  today: 1,
  upcoming: 2,
  someday: 3,
};

export function updateCarryOverDays(
  carriedOverDays: number,
  lastCountedOn: string,
  todayUtc: string,
): { carriedOverDays: number; lastCountedOn: string } {
  const previous = Date.parse(`${lastCountedOn}T00:00:00.000Z`);
  const current = Date.parse(`${todayUtc}T00:00:00.000Z`);
  const elapsedDays = Number.isFinite(previous) && Number.isFinite(current)
    ? Math.max(0, Math.floor((current - previous) / 86_400_000))
    : 0;

  return {
    carriedOverDays: Math.max(0, carriedOverDays) + elapsedDays,
    lastCountedOn: elapsedDays > 0 ? todayUtc : lastCountedOn,
  };
}

export function resetCarryOverDays(todayUtc: string): {
  carriedOverDays: number;
  lastCountedOn: string;
} {
  return { carriedOverDays: 0, lastCountedOn: todayUtc };
}

export function isStuckItem(carriedOverDays: number): boolean {
  return carriedOverDays >= 3;
}

export function selectFocusItem<T extends { priority: FocusPriority }>(
  items: readonly T[],
  getUrgency: (item: T) => FocusUrgency,
): T | null {
  return [...items]
    .filter((item) => {
      const urgency = getUrgency(item);
      return urgency === "overdue" || urgency === "today";
    })
    .sort(
      (a, b) =>
        priorityRank[a.priority] - priorityRank[b.priority] ||
        urgencyRank[getUrgency(a)] - urgencyRank[getUrgency(b)],
    )[0] ?? null;
}