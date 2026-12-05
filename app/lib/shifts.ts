import { apiFetch } from "~/lib/api-client";

export type Bike = {
  id: string;
  registration: string;
  area?: string;
  status?: "active" | "retired";
  lastRecordedMileage: number;
  /** Faults entered when the last rider on this bike logged off, if any. */
  lastShiftNote?: string | null;
  /** ISO time that last shift ended. */
  lastShiftNoteAt?: string | null;
};

/**
 * A rider offered at logon. `areas` holds the service-area codes the rider
 * covers (from their Three Rings `Rider - <area>` roles), matching `Bike.area`.
 */
export type RiderOption = { id: string; name: string; areas: string[] };

export type ActiveShift = {
  id: string;
  riderId: string;
  riderName: string;
  /** Null while the rider is on duty without a bike. */
  bikeId: string | null;
  bikeRegistration: string | null;
  startMileage: number | null;
  startedAt: string;
  mileageVarianceReason?: string | null;
  /** Three Rings shift type (e.g. Milk, Sepsis); null when unrostered or unknown. */
  shiftType?: string | null;
  /** Start of the current or next upcoming Three Rings roster window (snapshot at logon). */
  rosterStartsAt?: string | null;
  /** End of that roster window, when Three Rings sent a duration / end time. */
  rosterEndsAt?: string | null;
};

/** Send `bikeId` and `startMileage` together, or neither to log on without a bike. */
export type LogonShiftPayload = {
  riderId: string;
  bikeId?: string;
  startMileage?: number;
  mileageVarianceReason?: string;
};

export type AssignShiftBikePayload = {
  bikeId: string;
  startMileage: number;
  mileageVarianceReason?: string;
};

/** Where the bike was left when the rider logged off. */
export type BikeKeptAt = "lockup" | "home";

export type LogoffShiftPayload = {
  /** Omitted, with `bikeKeptAt`, when the shift never had a bike. */
  endMileage?: number;
  faults?: string;
  bikeKeptAt?: BikeKeptAt;
  /** Only sent when the mileage change reaches `SILLY_MILEAGE_THRESHOLD`. */
  mileageExplanation?: string;
};

/**
 * A change in mileage over one shift (end - start) at or above this needs an
 * explanation at logoff. Keep in sync with `OperationalShiftService::SILLY_MILEAGE_THRESHOLD`
 * in plasma-api.
 */
export const SILLY_MILEAGE_THRESHOLD = 500;

export function isSillyMileageChange(
  startMileage: number,
  endMileage: number,
): boolean {
  return endMileage - startMileage >= SILLY_MILEAGE_THRESHOLD;
}

type DataList<T> = { data: T[] };

export async function fetchActiveShifts(): Promise<ActiveShift[]> {
  const body = await apiFetch<DataList<ActiveShift>>("/shifts/active");
  return body.data;
}

export async function fetchBikes(): Promise<Bike[]> {
  const body = await apiFetch<DataList<Bike>>("/bikes");
  return body.data;
}

export async function fetchVolunteers(): Promise<RiderOption[]> {
  const body = await apiFetch<DataList<RiderOption>>("/volunteers");
  return body.data;
}

export async function logonShift(
  payload: LogonShiftPayload,
): Promise<ActiveShift> {
  return apiFetch<ActiveShift>("/shifts/logon", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function assignShiftBike(
  shiftId: string,
  payload: AssignShiftBikePayload,
): Promise<ActiveShift> {
  return apiFetch<ActiveShift>(`/shifts/${shiftId}/bike`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function logoffShift(
  shiftId: string,
  payload: LogoffShiftPayload,
): Promise<ActiveShift> {
  return apiFetch<ActiveShift>(`/shifts/${shiftId}/logoff`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/** Format an ISO timestamp the way the shifts UI shows "Since …". */
export function formatShiftStartedAt(startedAt: string): string {
  const date = new Date(startedAt);
  if (Number.isNaN(date.getTime())) {
    return startedAt;
  }

  const time = date.toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
  });
  const today = new Date();
  const sameDay =
    date.getFullYear() === today.getFullYear() &&
    date.getMonth() === today.getMonth() &&
    date.getDate() === today.getDate();

  if (sameDay) {
    return `Today, ${time}`;
  }

  const day = date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
  });
  return `${day}, ${time}`;
}

/**
 * Three Rings roster window snapped at logon. Returns null when neither bound
 * is usable. End-only is never shown without a start.
 */
export function formatRosterWindow(
  startsAt: string | null | undefined,
  endsAt: string | null | undefined,
): string | null {
  if (!startsAt) {
    return null;
  }

  const start = formatShiftStartedAt(startsAt);
  if (!endsAt) {
    return start;
  }

  const endDate = new Date(endsAt);
  if (Number.isNaN(endDate.getTime())) {
    return start;
  }

  return `${start} – ${formatShiftStartedAt(endsAt)}`;
}

export function errorMessage(error: unknown, fallback: string): string {
  if (
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof error.message === "string" &&
    error.message.length > 0
  ) {
    return error.message;
  }

  return fallback;
}

/** Local list filter for active shifts (does not change the on-duty total). */
export type BikeAssignmentFilter = "all" | "unassigned" | "assigned";

export function shiftHasBike(shift: ActiveShift): boolean {
  return shift.bikeId !== null && shift.bikeRegistration !== null;
}

export function matchesShiftSearch(query: string, shift: ActiveShift): boolean {
  const normalized = query.trim().toLowerCase();
  if (!normalized) {
    return true;
  }

  return shift.riderName.toLowerCase().includes(normalized);
}

export function matchesBikeAssignmentFilter(
  filter: BikeAssignmentFilter,
  shift: ActiveShift,
): boolean {
  if (filter === "all") {
    return true;
  }

  if (filter === "unassigned") {
    return !shiftHasBike(shift);
  }

  return shiftHasBike(shift);
}

export function filterActiveShifts(
  shifts: readonly ActiveShift[],
  query: string,
  bikeFilter: BikeAssignmentFilter,
): ActiveShift[] {
  return shifts.filter(
    (shift) =>
      matchesShiftSearch(query, shift) &&
      matchesBikeAssignmentFilter(bikeFilter, shift),
  );
}

export function unassignedShiftCount(shifts: readonly ActiveShift[]): number {
  return shifts.filter((shift) => !shiftHasBike(shift)).length;
}
