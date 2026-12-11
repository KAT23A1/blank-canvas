import { describe, expect, it } from "bun:test";
import {
  isStuckItem,
  resetCarryOverDays,
  selectFocusItem,
  updateCarryOverDays,
} from "../src/lib/stuck-items.logic";

describe("carried-over items", () => {
  it("becomes stuck at three days, not before", () => {
    expect(isStuckItem(2)).toBe(false);
    expect(isStuckItem(3)).toBe(true);
  });

  it("catches up each missed UTC calendar day once", () => {
    expect(updateCarryOverDays(1, "2026-12-06", "2026-12-08")).toEqual({
      carriedOverDays: 3,
      lastCountedOn: "2026-12-08",
    });
    expect(updateCarryOverDays(3, "2026-12-08", "2026-12-08")).toEqual({
      carriedOverDays: 3,
      lastCountedOn: "2026-12-08",
    });
  });

  it("starts a fresh carry-over count after an item is marked done or reopened", () => {
    expect(resetCarryOverDays("2026-12-10")).toEqual({
      carriedOverDays: 0,
      lastCountedOn: "2026-12-10",
    });
  });
});

describe("Today focus selection", () => {
  it("chooses the highest-priority overdue or due-today item and ignores later items", () => {
    const items = [
      { id: "later-high", priority: "high" as const, urgency: "upcoming" as const },
      { id: "today-low", priority: "low" as const, urgency: "today" as const },
      { id: "overdue-medium", priority: "medium" as const, urgency: "overdue" as const },
      { id: "today-high", priority: "high" as const, urgency: "today" as const },
    ];

    expect(selectFocusItem(items, (item) => item.urgency)?.id).toBe("today-high");
    expect(
      selectFocusItem(
        [
          { id: "today-high", priority: "high" as const, urgency: "today" as const },
          { id: "overdue-high", priority: "high" as const, urgency: "overdue" as const },
        ],
        (item) => item.urgency,
      )?.id,
    ).toBe("overdue-high");
  });
});