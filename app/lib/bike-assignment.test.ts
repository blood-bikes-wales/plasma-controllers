import { describe, expect, it } from "vitest";

import {
  bikesInRiderAreas,
  bikesKeptAtHomeByOthers,
  formatMileageMiles,
  isKeptAtHomeByAnotherRider,
  keptAtHomeByOthersMessage,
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

describe("bikes kept at home overnight", () => {
  const sarah = { id: "r1", name: "Sarah Jones", areas: ["E"] };
  const emma = { id: "r2", name: "Emma Williams", areas: ["E"] };
  const bikes = [
    {
      id: "home",
      registration: "A",
      area: "E",
      lastRecordedMileage: 1,
      keptAt: "home" as const,
      keptAtHomeByRiderId: "r1",
      keptAtHomeByRiderName: "Sarah Jones",
    },
    {
      id: "lockup",
      registration: "B",
      area: "E",
      lastRecordedMileage: 2,
      keptAt: "lockup" as const,
    },
    {
      id: "elsewhere",
      registration: "C",
      area: "C",
      lastRecordedMileage: 3,
      keptAt: "home" as const,
      keptAtHomeByRiderId: "r1",
      keptAtHomeByRiderName: "Sarah Jones",
    },
  ];

  it("only offers a bike kept at home to the rider who has it", () => {
    expect(bikesInRiderAreas(bikes, sarah).map((bike) => bike.id)).toEqual([
      "home",
      "lockup",
    ]);
    expect(bikesInRiderAreas(bikes, emma).map((bike) => bike.id)).toEqual([
      "lockup",
    ]);
  });

  it("knows which bike is kept at home by another rider", () => {
    expect(isKeptAtHomeByAnotherRider(bikes[0], emma)).toBe(true);
    expect(isKeptAtHomeByAnotherRider(bikes[0], sarah)).toBe(false);
    expect(isKeptAtHomeByAnotherRider(bikes[1], emma)).toBe(false);
  });

  it("counts hidden bikes only in the rider's areas", () => {
    expect(bikesKeptAtHomeByOthers(bikes, emma).map((bike) => bike.id)).toEqual(
      ["home"],
    );
    expect(bikesKeptAtHomeByOthers(bikes, sarah)).toEqual([]);
    expect(bikesKeptAtHomeByOthers(bikes, undefined)).toEqual([]);
  });

  it("explains why bikes are missing", () => {
    expect(keptAtHomeByOthersMessage(0)).toBeNull();
    expect(keptAtHomeByOthersMessage(1)).toMatch(
      /^1 bike in this area is kept at home by another rider/,
    );
    expect(keptAtHomeByOthersMessage(2)).toMatch(
      /^2 bikes in this area are kept at home by other riders/,
    );
  });
});

describe("noBikesMessage", () => {
  it("explains when no bike can be chosen", () => {
    expect(noBikesMessage(undefined)).toMatch(/Choose a rider first/);
    expect(noBikesMessage({ id: "r", name: "R", areas: [] })).toMatch(
      /no area role/,
    );
    expect(noBikesMessage({ id: "r", name: "R", areas: ["E"] })).toMatch(
      /No bikes are available/,
    );
  });
});
