import { describe, expect, it } from "vitest";

import {
  bikesInRiderAreas,
  formatMileageMiles,
  noBikesMessage,
  parseMileageInput,
} from "~/lib/bike-assignment";

describe("parseMileageInput", () => {
  it("accepts whole numbers including zero and grouped forms", () => {
    expect(parseMileageInput("0")).toBe(0);
    expect(parseMileageInput("15234")).toBe(15234);
    expect(parseMileageInput("15,234")).toBe(15234);
    expect(parseMileageInput("15 234")).toBe(15234);
    expect(parseMileageInput("  1,234  ")).toBe(1234);
  });

  it("rejects decimals, signs, empty and non-numeric values", () => {
    expect(parseMileageInput("")).toBeNull();
    expect(parseMileageInput("15.5")).toBeNull();
    expect(parseMileageInput("-1")).toBeNull();
    expect(parseMileageInput("12a")).toBeNull();
    expect(parseMileageInput("1.0")).toBeNull();
  });
});

describe("formatMileageMiles", () => {
  it("formats with grouping", () => {
    expect(formatMileageMiles(15234)).toBe("15,234");
  });
});

describe("bikesInRiderAreas", () => {
  const bikes = [
    { id: "1", registration: "A", area: "E", lastRecordedMileage: 1 },
    { id: "2", registration: "B", area: "C", lastRecordedMileage: 2 },
    { id: "3", registration: "C", lastRecordedMileage: 3 },
  ];

  it("returns no bikes without a rider or areas", () => {
    expect(bikesInRiderAreas(bikes, undefined)).toEqual([]);
    expect(bikesInRiderAreas(bikes, { id: "r", name: "R", areas: [] })).toEqual(
      [],
    );
  });

  it("keeps bikes in any of the rider's areas and drops unscoped bikes", () => {
    expect(
      bikesInRiderAreas(bikes, { id: "r", name: "R", areas: ["E", "C"] }).map(
        (bike) => bike.id,
      ),
    ).toEqual(["1", "2"]);
  });
});

describe("noBikesMessage", () => {
  it("explains how to continue without a bike when none are available", () => {
    expect(noBikesMessage(undefined)).toMatch(/Choose a rider first/);
    expect(noBikesMessage({ id: "r", name: "R", areas: [] })).toMatch(
      /without a bike/,
    );
    expect(noBikesMessage({ id: "r", name: "R", areas: ["E"] })).toMatch(
      /assign one later/,
    );
  });
});
