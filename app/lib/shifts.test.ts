import { afterEach, describe, expect, it, vi } from "vitest";

import {
  type ActiveShift,
  filterActiveShifts,
  formatRosterWindow,
  formatShiftStartedAt,
  unassignedShiftCount,
} from "~/lib/shifts";

afterEach(() => {
  vi.useRealTimers();
});

const shifts: ActiveShift[] = [
  {
    id: "a",
    riderId: "1",
    riderName: "Mike Davies",
    bikeId: "b1",
    bikeRegistration: "CF34 DEF",
    startMileage: 100,
    startedAt: "2026-08-28T08:15:00.000Z",
  },
  {
    id: "b",
    riderId: "2",
    riderName: "Sarah Jones",
    bikeId: null,
    bikeRegistration: null,
    startMileage: null,
    startedAt: "2026-08-28T09:00:00.000Z",
  },
];

describe("formatShiftStartedAt", () => {
  it("labels a timestamp from today as Today", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-08-28T12:00:00"));

    expect(formatShiftStartedAt("2026-08-28T08:15:00.000Z")).toMatch(
      /^Today, \d{2}:\d{2}$/,
    );
  });

  it("returns the original string when the timestamp is invalid", () => {
    expect(formatShiftStartedAt("not-a-date")).toBe("not-a-date");
  });
});

describe("formatRosterWindow", () => {
  it("joins start and end with an en dash", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-25T02:00:00Z"));

    expect(
      formatRosterWindow(
        "2026-07-24T19:00:00.000Z",
        "2026-07-25T07:00:00.000Z",
      ),
    ).toMatch(/–/);
  });

  it("returns null without a start", () => {
    expect(formatRosterWindow(null, "2026-07-25T07:00:00.000Z")).toBeNull();
    expect(formatRosterWindow(undefined, undefined)).toBeNull();
  });

  it("returns only the start when there is no end", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-24T12:00:00Z"));

    expect(formatRosterWindow("2026-07-24T19:00:00.000Z", null)).toMatch(
      /^Today, \d{2}:\d{2}$/,
    );
  });
});

describe("filterActiveShifts", () => {
  it("filters by rider name without changing the source list", () => {
    const filtered = filterActiveShifts(shifts, "sarah", "all");
    expect(filtered.map((shift) => shift.riderName)).toEqual(["Sarah Jones"]);
    expect(shifts).toHaveLength(2);
  });

  it("filters by bike assignment", () => {
    expect(
      filterActiveShifts(shifts, "", "unassigned").map((shift) => shift.id),
    ).toEqual(["b"]);
    expect(
      filterActiveShifts(shifts, "", "assigned").map((shift) => shift.id),
    ).toEqual(["a"]);
  });
});

describe("unassignedShiftCount", () => {
  it("counts shifts without a bike", () => {
    expect(unassignedShiftCount(shifts)).toBe(1);
  });
});
