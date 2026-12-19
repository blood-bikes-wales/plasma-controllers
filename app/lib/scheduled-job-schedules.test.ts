import { describe, expect, it } from "vitest";

import {
  describeRecurrence,
  hasAnyRecurrence,
  normaliseWeekdaySlugs,
} from "./scheduled-job-schedules";

describe("scheduled-job-schedules recurrence helpers", () => {
  it("normalises day order and drops unknowns", () => {
    expect(
      normaliseWeekdaySlugs(["sunday", "monday", "moonday", "monday"]),
    ).toEqual(["monday", "sunday"]);
  });

  it("treats any weekday, bank holiday, or date as recurrence", () => {
    expect(
      hasAnyRecurrence({
        days: ["monday"],
        bankHolidays: false,
        onDate: null,
      }),
    ).toBe(true);
    expect(
      hasAnyRecurrence({
        days: [],
        bankHolidays: true,
        onDate: null,
      }),
    ).toBe(true);
    expect(
      hasAnyRecurrence({
        days: [],
        bankHolidays: false,
        onDate: "2027-01-01",
      }),
    ).toBe(true);
    expect(
      hasAnyRecurrence({
        days: [],
        bankHolidays: false,
        onDate: null,
      }),
    ).toBe(false);
  });

  it("summarises full weekdays and arbitrary day sets", () => {
    expect(
      describeRecurrence({
        days: ["monday", "tuesday", "wednesday", "thursday", "friday"],
        bankHolidays: false,
        onDate: null,
      }),
    ).toBe("Weekdays");

    expect(
      describeRecurrence({
        days: [
          "monday",
          "tuesday",
          "wednesday",
          "thursday",
          "friday",
          "saturday",
          "sunday",
        ],
        bankHolidays: false,
        onDate: null,
      }),
    ).toBe("Every day");

    expect(
      describeRecurrence({
        days: ["monday", "sunday"],
        bankHolidays: true,
        onDate: null,
      }),
    ).toBe("Mondays, Sundays, Bank holidays");
  });
});
