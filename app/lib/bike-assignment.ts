import { useCallback, useState } from "react";
import { z } from "zod";

import { fieldErrors } from "~/lib/validation";

/** `areas` are the service-area codes the rider covers; compared with `BikeOption.area`. */
export type RiderOption = { id: string; name: string; areas: string[] };

export type BikeOption = {
  id: string;
  registration: string;
  /** Service-area code the bike belongs to. */
  area?: string;
  lastRecordedMileage: number;
  /** Faults entered when the last rider on this bike logged off, if any. */
  lastShiftNote?: string | null;
  /** ISO time that last shift ended. */
  lastShiftNoteAt?: string | null;
  /** Where the last rider left the bike when they logged off. */
  keptAt?: "home" | "lockup" | null;
  /** Three Rings id of the rider keeping the bike at home; only they may use it. */
  keptAtHomeByRiderId?: string | null;
  keptAtHomeByRiderName?: string | null;
};

/** A bike picked for a rider with the mileage it starts from. */
export type BikeAssignment = {
  bikeId: string;
  bikeRegistration: string;
  startMileage: number;
  mileageVarianceReason?: string;
};

/**
 * Accepts a whole non-negative mileage, including grouped forms such as
 * "15,234" or "15 234". Rejects decimals, signs, empty, and unsafe integers.
 */
export function parseMileageInput(value: string): number | null {
  const cleaned = value.trim().replace(/[,\s]/g, "");
  if (cleaned === "") {
    return null;
  }

  if (!/^\d+$/.test(cleaned)) {
    return null;
  }

  const numeric = Number(cleaned);
  if (!Number.isSafeInteger(numeric)) {
    return null;
  }

  return numeric;
}

/** "15,234" for display next to “Last recorded”. */
export function formatMileageMiles(miles: number): string {
  return miles.toLocaleString("en-GB");
}

const mileageFieldSchema = z
  .string()
  .trim()
  .min(1, "Enter the start mileage")
  .superRefine((value, ctx) => {
    if (parseMileageInput(value) === null) {
      ctx.addIssue({
        code: "custom",
        message: "Enter a whole number of miles, for example 15234",
      });
    }
  });

export function isKeptAtHomeByAnotherRider(
  bike: BikeOption,
  rider: RiderOption | undefined,
): boolean {
  return (
    bike.keptAt === "home" &&
    !!bike.keptAtHomeByRiderId &&
    bike.keptAtHomeByRiderId !== rider?.id
  );
}

function inRiderAreas(bike: BikeOption, rider: RiderOption): boolean {
  return bike.area !== undefined && rider.areas.includes(bike.area);
}

/**
 * Bikes the rider may use: those in any area they cover, except bikes another
 * rider kept at home overnight. No rider, or no areas, means no bikes.
 */
export function bikesInRiderAreas(
  bikes: BikeOption[],
  rider: RiderOption | undefined,
): BikeOption[] {
  if (!rider) {
    return [];
  }

  return bikes.filter(
    (bike) =>
      inRiderAreas(bike, rider) && !isKeptAtHomeByAnotherRider(bike, rider),
  );
}

/** Bikes in the rider's areas hidden because another rider kept them at home. */
export function bikesKeptAtHomeByOthers(
  bikes: BikeOption[],
  rider: RiderOption | undefined,
): BikeOption[] {
  if (!rider) {
    return [];
  }

  return bikes.filter(
    (bike) =>
      inRiderAreas(bike, rider) && isKeptAtHomeByAnotherRider(bike, rider),
  );
}

export function keptAtHomeByOthersMessage(count: number): string | null {
  if (count === 0) {
    return null;
  }

  if (count === 1) {
    return "1 bike in this area is kept at home by another rider, so it is not listed. A controller can return it to lockup from the Bikes page.";
  }

  return `${count} bikes in this area are kept at home by other riders, so they are not listed. A controller can return them to lockup from the Bikes page.`;
}

export function noBikesMessage(rider: RiderOption | undefined): string {
  if (!rider) {
    return "Choose a rider first to see bikes in their area.";
  }

  if (rider.areas.length === 0) {
    return "This rider has no area role in Three Rings, so no bike can be assigned.";
  }

  return "No bikes are available in this rider's area.";
}

/** Requires a variance reason once the start mileage differs from `bike.lastRecordedMileage`. */
function createBikeAssignmentSchema(bikes: BikeOption[]) {
  return z
    .object({
      bikeId: z.string().min(1, "Select a bike"),
      startMileage: mileageFieldSchema,
      mileageVarianceReason: z.string(),
    })
    .superRefine((data, ctx) => {
      const bike = bikes.find((candidate) => candidate.id === data.bikeId);
      const startMileageValue = parseMileageInput(data.startMileage);
      if (
        bike &&
        startMileageValue !== null &&
        startMileageValue !== bike.lastRecordedMileage &&
        data.mileageVarianceReason.trim() === ""
      ) {
        ctx.addIssue({
          code: "custom",
          path: ["mileageVarianceReason"],
          message: "Enter a reason for the mileage difference",
        });
      }
    });
}

/**
 * The bike-picking state for logon: a bike from the rider's areas, its
 * prefilled start mileage and the variance reason.
 */
export function useBikeAssignment({
  bikes,
  rider,
}: {
  bikes: BikeOption[];
  rider: RiderOption | undefined;
}) {
  const [bikeId, setBikeId] = useState<string | null>(null);
  const [startMileage, setStartMileage] = useState("");
  const [varianceReason, setVarianceReason] = useState("");
  const [clearedBikeNotice, setClearedBikeNotice] = useState<string | null>(
    null,
  );

  const riderBikes = bikesInRiderAreas(bikes, rider);
  const keptAtHomeByOthersCount = bikesKeptAtHomeByOthers(bikes, rider).length;
  const selectedBike = riderBikes.find((bike) => bike.id === bikeId);
  const startMileageValue = parseMileageInput(startMileage);
  const hasVariance =
    !!selectedBike &&
    startMileageValue !== null &&
    startMileageValue !== selectedBike.lastRecordedMileage;

  const result = createBikeAssignmentSchema(riderBikes).safeParse({
    bikeId: selectedBike?.id ?? "",
    startMileage,
    mileageVarianceReason: varianceReason,
  });
  const errors = fieldErrors(result);
  const isValid = result.success;
  const parsedMileage =
    result.success && selectedBike
      ? parseMileageInput(result.data.startMileage)
      : null;
  const assignment: BikeAssignment | null =
    selectedBike && result.success && parsedMileage !== null
      ? {
          bikeId: selectedBike.id,
          bikeRegistration: selectedBike.registration,
          startMileage: parsedMileage,
          mileageVarianceReason: hasVariance
            ? result.data.mileageVarianceReason.trim()
            : undefined,
        }
      : null;

  const reset = useCallback(() => {
    setBikeId(null);
    setStartMileage("");
    setVarianceReason("");
    setClearedBikeNotice(null);
  }, []);

  /**
   * Choosing a different bike replaces the start mileage with that bike's last
   * recorded figure (and drops any variance reason written for the old bike);
   * clearing the bike empties it. Re-choosing the same bike keeps any edit.
   */
  function selectBike(nextBikeId: string | null) {
    if (nextBikeId === bikeId) {
      return;
    }

    const nextBike = bikes.find((bike) => bike.id === nextBikeId);
    setBikeId(nextBikeId);
    setStartMileage(nextBike ? String(nextBike.lastRecordedMileage) : "");
    setVarianceReason("");
    setClearedBikeNotice(null);
  }

  /** Drops the chosen bike unless it is in an area `nextRider` covers. */
  function keepBikeFor(nextRider: RiderOption | undefined) {
    if (!bikeId) {
      return;
    }

    const stillValid = bikesInRiderAreas(bikes, nextRider).some(
      (bike) => bike.id === bikeId,
    );
    if (stillValid) {
      return;
    }

    const previous = bikes.find((bike) => bike.id === bikeId);
    const previousRegistration = previous?.registration ?? "the bike";
    selectBike(null);
    setClearedBikeNotice(
      previous && isKeptAtHomeByAnotherRider(previous, nextRider)
        ? `${previousRegistration} is kept at home by ${previous.keptAtHomeByRiderName ?? "another rider"}, so it was cleared. Choose another bike.`
        : `${previousRegistration} is not in this rider’s area, so it was cleared. Choose another bike.`,
    );
  }

  return {
    bikeId,
    riderBikes,
    keptAtHomeByOthersCount,
    selectedBike,
    startMileage,
    varianceReason,
    hasVariance,
    errors,
    isValid,
    assignment,
    clearedBikeNotice,
    setStartMileage,
    setVarianceReason,
    selectBike,
    keepBikeFor,
    reset,
  };
}

export type BikeAssignmentState = ReturnType<typeof useBikeAssignment>;
