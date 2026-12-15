import { Bike, Clock, Search, UserPlus } from "lucide-react";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";

import { AssignBikeDrawer } from "~/components/assign-bike-drawer";
import { LogoffShiftDrawer } from "~/components/logoff-shift-drawer";
import {
  LogonShiftDrawer,
  type LogonShiftInput,
} from "~/components/logon-shift-drawer";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { useAuth } from "~/lib/auth";
import { type BikeAssignment, formatMileageMiles } from "~/lib/bike-assignment";
import { Role } from "~/lib/roles";
import {
  fetchServiceAreas,
  formatRiderAreas,
  type ServiceAreaOption,
} from "~/lib/service-areas";
import {
  type ActiveShift,
  assignShiftBike,
  type BikeAssignmentFilter,
  type Bike as BikeRecord,
  errorMessage,
  fetchActiveShifts,
  fetchBikes,
  fetchVolunteers,
  filterActiveShifts,
  formatRosterWindow,
  formatShiftStartedAt,
  type LogoffShiftPayload,
  logoffShift,
  logonShift,
  type RiderOption,
  shiftHasBike,
  unassignedShiftCount,
} from "~/lib/shifts";

import type { Route } from "./+types/shifts";

const MANAGE_ROLES = new Set<Role>([Role.Admin, Role.Controller]);

export function meta(_args: Route.MetaArgs) {
  return [{ title: "Shifts — Plasma Controller" }];
}

function ActiveShiftCard({
  shift,
  rider,
  serviceAreas,
  canManage,
  onLogoff,
  onAssignBike,
}: {
  shift: ActiveShift;
  rider?: RiderOption;
  serviceAreas: ServiceAreaOption[];
  canManage: boolean;
  onLogoff: () => void;
  onAssignBike: () => void;
}) {
  const shiftType = shift.shiftType?.trim();
  const rosterWindow = formatRosterWindow(
    shift.rosterStartsAt,
    shift.rosterEndsAt,
  );
  const hasBike = shiftHasBike(shift);
  const areaLabel = rider ? formatRiderAreas(rider.areas, serviceAreas) : null;

  return (
    <Card className="h-full rounded-bb-card border-0 bg-bb-white py-5 shadow-none ring-1 ring-bb-gray-200 dark:bg-card dark:ring-bb-gray-700">
      <CardContent className="flex h-full flex-col space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <p className="text-lg font-bold text-bb-gray-900 dark:text-bb-gray-100">
              {shift.riderName}
            </p>
            {areaLabel ? (
              <p className="text-base text-bb-gray-600 dark:text-bb-gray-300">
                {areaLabel}
              </p>
            ) : null}
          </div>
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
            {shiftType ? (
              <Badge variant="outline">
                <span className="sr-only">Shift type: </span>
                {shiftType}
              </Badge>
            ) : null}
            <Badge className="border-bb-status-active-border bg-bb-status-active-bg text-bb-status-active-text dark:bg-bb-navy-light/30 dark:text-blue-200">
              On duty
            </Badge>
          </div>
        </div>

        {hasBike ? (
          <div className="space-y-2 rounded-xl bg-bb-gray-50 px-4 py-4 dark:bg-bb-gray-900/40">
            <div className="flex items-center gap-2 text-base font-semibold text-bb-gray-700 dark:text-bb-gray-200">
              <Bike className="size-5 shrink-0" aria-hidden="true" />
              Assigned bike
            </div>
            <p className="font-mono text-lg font-bold text-bb-gray-900 dark:text-bb-gray-100">
              {shift.bikeRegistration}
            </p>
            {shift.startMileage !== null ? (
              <p className="text-base text-bb-gray-600 dark:text-bb-gray-300">
                Start mileage{" "}
                <span className="font-semibold text-bb-gray-900 dark:text-bb-gray-100">
                  {formatMileageMiles(shift.startMileage)} miles
                </span>
              </p>
            ) : null}
            {shift.mileageVarianceReason ? (
              <p className="text-base text-bb-warning">
                Mileage variance: {shift.mileageVarianceReason}
              </p>
            ) : null}
          </div>
        ) : (
          <div className="space-y-1 rounded-xl bg-bb-gray-50 px-4 py-4 dark:bg-bb-gray-900/40">
            <div className="flex items-center gap-2 text-base font-semibold text-bb-gray-700 dark:text-bb-gray-200">
              <Bike className="size-5 shrink-0" aria-hidden="true" />
              Bike not assigned
            </div>
            <p className="text-base text-bb-gray-600 dark:text-bb-gray-300">
              Assign a bike when the rider has one.
            </p>
          </div>
        )}

        <div className="mt-auto space-y-3 border-t border-bb-gray-100 pt-4 dark:border-bb-gray-700">
          {rosterWindow ? (
            <div className="flex items-start gap-1.5 text-base text-bb-gray-600 dark:text-bb-gray-300">
              <Clock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>
                <span className="font-semibold text-bb-gray-900 dark:text-bb-gray-100">
                  Rostered
                </span>
                {": "}
                {rosterWindow}
              </span>
            </div>
          ) : null}
          <div className="flex items-center gap-1.5 text-base text-bb-gray-600 dark:text-bb-gray-300">
            <Clock className="size-4 shrink-0" aria-hidden="true" />
            <span>On duty since {formatShiftStartedAt(shift.startedAt)}</span>
          </div>
          {canManage ? (
            <div className="flex flex-wrap items-center gap-3">
              {!hasBike ? (
                <Button
                  type="button"
                  variant="outline"
                  className="h-12 min-h-11 flex-1 gap-2 rounded-bb-button border-2 border-bb-navy px-5 text-base font-bold text-bb-navy hover:bg-bb-navy/5 dark:border-bb-navy-light dark:text-bb-navy-light"
                  aria-label={`Assign bike for ${shift.riderName}`}
                  onClick={onAssignBike}
                >
                  <Bike className="size-5 shrink-0" aria-hidden="true" />
                  Assign bike
                </Button>
              ) : null}
              <Button
                type="button"
                variant="ghost"
                className="h-11 min-h-11 px-3 text-base font-semibold text-bb-gray-700 underline-offset-4 hover:underline dark:text-bb-gray-200"
                aria-label={`Log off ${shift.riderName}`}
                onClick={onLogoff}
              >
                Log off
              </Button>
            </div>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}

export default function ShiftsPage() {
  const { user } = useAuth();
  const canManage = user?.roles.some((role) => MANAGE_ROLES.has(role)) ?? false;

  const [bikes, setBikes] = useState<BikeRecord[]>([]);
  const [riders, setRiders] = useState<RiderOption[]>([]);
  const [serviceAreas, setServiceAreas] = useState<ServiceAreaOption[]>([]);
  const [activeShifts, setActiveShifts] = useState<ActiveShift[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isLogonOpen, setIsLogonOpen] = useState(false);
  const [logoffShiftId, setLogoffShiftId] = useState<string | null>(null);
  const [assignShiftId, setAssignShiftId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [bikeFilter, setBikeFilter] = useState<BikeAssignmentFilter>("all");

  const load = useCallback(async () => {
    const [nextShifts, nextBikes, nextRiders, nextAreas] = await Promise.all([
      fetchActiveShifts(),
      fetchBikes(),
      fetchVolunteers(),
      fetchServiceAreas().catch(() => [] as ServiceAreaOption[]),
    ]);
    setActiveShifts(nextShifts);
    setBikes(nextBikes);
    setRiders(nextRiders);
    setServiceAreas(nextAreas);
  }, []);

  const refreshAvailability = useCallback(async () => {
    const [nextBikes, nextShifts] = await Promise.all([
      fetchBikes(),
      fetchActiveShifts(),
    ]);
    setBikes(nextBikes);
    setActiveShifts(nextShifts);
  }, []);

  useEffect(() => {
    let cancelled = false;

    setIsLoading(true);
    setError(null);
    void load()
      .catch((caught: unknown) => {
        if (!cancelled) {
          setError(errorMessage(caught, "Unable to load shifts."));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [load]);

  const onShiftRiderIds = useMemo(
    () => new Set(activeShifts.map((shift) => shift.riderId)),
    [activeShifts],
  );
  const onShiftBikeIds = useMemo(
    () =>
      new Set(
        activeShifts.flatMap((shift) =>
          shift.bikeId === null ? [] : [shift.bikeId],
        ),
      ),
    [activeShifts],
  );

  const availableRiders = riders.filter(
    (rider) => !onShiftRiderIds.has(rider.id),
  );
  const availableBikes = bikes.filter((bike) => !onShiftBikeIds.has(bike.id));
  const shiftToLogoff = activeShifts.find(
    (shift) => shift.id === logoffShiftId,
  );
  const shiftToAssign = activeShifts.find(
    (shift) => shift.id === assignShiftId,
  );
  const assignRider = riders.find(
    (rider) => rider.id === shiftToAssign?.riderId,
  );

  const onDutyCount = activeShifts.length;
  const unassignedCount = unassignedShiftCount(activeShifts);
  const visibleShifts = useMemo(
    () => filterActiveShifts(activeShifts, searchQuery, bikeFilter),
    [activeShifts, searchQuery, bikeFilter],
  );
  const filtersActive = searchQuery.trim() !== "" || bikeFilter !== "all";

  function clearFilters() {
    setSearchQuery("");
    setBikeFilter("all");
  }

  function showUnassignedRiders() {
    setBikeFilter("unassigned");
    setSearchQuery("");
  }

  function onDutySummary(count: number): string {
    if (count === 1) {
      return "1 rider on duty";
    }

    return `${count} riders on duty`;
  }

  function unassignedLinkLabel(count: number): string {
    if (count === 1) {
      return "1 rider has no bike assigned";
    }

    return `${count} riders have no bike assigned`;
  }

  async function handleLogon(input: LogonShiftInput) {
    setError(null);
    const shift = await logonShift({
      riderId: input.riderId,
      bikeId: input.bikeId,
      startMileage: input.startMileage,
      mileageVarianceReason: input.mileageVarianceReason,
    });
    setActiveShifts((current) => [...current, shift]);
  }

  function handleLoggedOn(input: LogonShiftInput) {
    if (input.bikeRegistration) {
      setSuccessMessage(
        `${input.riderName} is on duty with bike ${input.bikeRegistration}.`,
      );
      return;
    }

    setSuccessMessage(`${input.riderName} is on duty with no bike assigned.`);
  }

  async function handleAssignBike(shiftId: string, assignment: BikeAssignment) {
    setError(null);
    const updated = await assignShiftBike(shiftId, {
      bikeId: assignment.bikeId,
      startMileage: assignment.startMileage,
      mileageVarianceReason: assignment.mileageVarianceReason,
    });
    setActiveShifts((current) =>
      current.map((item) => (item.id === shiftId ? updated : item)),
    );
  }

  function handleAssigned(details: {
    shiftId: string;
    riderName: string;
    assignment: BikeAssignment;
  }) {
    setSuccessMessage(
      `${details.riderName} is on duty with bike ${details.assignment.bikeRegistration}.`,
    );
  }

  async function handleLogoff(shiftId: string, result: LogoffShiftPayload) {
    setError(null);
    try {
      await logoffShift(shiftId, result);
      const shift = activeShifts.find((item) => item.id === shiftId);
      if (shift?.bikeId && result.endMileage !== undefined) {
        const { endMileage } = result;
        // This log off is now the bike's latest shift: its faults replace the
        // old note, and no faults clears it (the API trims and drops blanks).
        const lastShiftNote = result.faults?.trim() || null;
        const lastShiftNoteAt = lastShiftNote ? new Date().toISOString() : null;
        setBikes((current) =>
          current.map((bike) =>
            bike.id === shift.bikeId
              ? {
                  ...bike,
                  lastRecordedMileage: endMileage,
                  lastShiftNote,
                  lastShiftNoteAt,
                }
              : bike,
          ),
        );
      }
      setActiveShifts((current) =>
        current.filter((item) => item.id !== shiftId),
      );
      setLogoffShiftId(null);
    } catch (caught: unknown) {
      setError(errorMessage(caught, "Unable to log the rider off."));
    }
  }

  function renderShiftsBody(): ReactNode {
    if (isLoading) {
      return (
        <p className="py-12 text-center text-base text-bb-gray-500 dark:text-bb-gray-400">
          Loading shifts…
        </p>
      );
    }

    if (error && onDutyCount === 0) {
      return (
        <p className="py-12 text-center text-base text-bb-gray-500 dark:text-bb-gray-400">
          Shifts could not be loaded. Try refreshing the page.
        </p>
      );
    }

    if (onDutyCount === 0) {
      return (
        <p className="py-12 text-center text-base text-bb-gray-500 dark:text-bb-gray-400">
          No riders are currently on shift.
        </p>
      );
    }

    if (visibleShifts.length === 0) {
      return (
        <div className="space-y-3 py-12 text-center">
          <p className="text-base text-bb-gray-500 dark:text-bb-gray-400">
            No riders match these filters.
          </p>
          {filtersActive ? (
            <Button
              type="button"
              variant="outline"
              className="min-h-11 rounded-bb-button text-base font-semibold"
              onClick={clearFilters}
            >
              Clear filters
            </Button>
          ) : null}
        </div>
      );
    }

    return (
      <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {visibleShifts.map((shift) => (
          <li key={shift.id} className="min-w-0">
            <ActiveShiftCard
              shift={shift}
              rider={riders.find((candidate) => candidate.id === shift.riderId)}
              serviceAreas={serviceAreas}
              canManage={canManage}
              onLogoff={() => setLogoffShiftId(shift.id)}
              onAssignBike={() => {
                setSuccessMessage(null);
                setAssignShiftId(shift.id);
              }}
            />
          </li>
        ))}
      </ul>
    );
  }

  return (
    <>
      <div className="mx-auto max-w-4xl space-y-6 overflow-x-hidden">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-[1.75rem] font-extrabold text-bb-gray-900 dark:text-bb-gray-100">
                Shifts
              </h1>
              <Badge className="bg-bb-status-active-bg text-bb-status-active-text dark:bg-bb-navy-light/30 dark:text-blue-200">
                {onDutyCount} on duty
              </Badge>
            </div>
            <p className="text-base text-bb-gray-600 dark:text-bb-gray-300">
              Log riders on and assign their bikes.
            </p>
          </div>
          {canManage ? (
            <Button
              type="button"
              className="h-14 min-h-14 gap-2 rounded-bb-button px-5 text-base font-bold"
              onClick={() => setIsLogonOpen(true)}
              disabled={isLoading}
            >
              <UserPlus aria-hidden="true" />
              Log on rider
            </Button>
          ) : null}
        </header>

        {error ? (
          <p className="text-base font-medium text-bb-error" role="alert">
            {error}
          </p>
        ) : null}

        {successMessage ? (
          <p
            className="rounded-xl bg-bb-success-light px-4 py-3 text-base font-medium text-bb-success"
            role="status"
          >
            {successMessage}
          </p>
        ) : null}

        {!isLoading && onDutyCount > 0 ? (
          <div className="space-y-4">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-end">
              <div className="min-w-0 flex-1 space-y-2">
                <Label
                  htmlFor="shift-rider-search"
                  className="text-base font-semibold text-bb-gray-900 dark:text-bb-gray-100"
                >
                  Search riders on duty
                </Label>
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-bb-gray-500"
                    aria-hidden="true"
                  />
                  <Input
                    id="shift-rider-search"
                    type="search"
                    placeholder="Enter a name"
                    value={searchQuery}
                    onChange={(event) => setSearchQuery(event.target.value)}
                    className="h-12 min-h-11 border-bb-gray-300 bg-bb-white pl-10 text-base dark:bg-input/30"
                  />
                </div>
              </div>
              <div className="w-full space-y-2 lg:w-56">
                <Label
                  htmlFor="shift-bike-filter"
                  className="text-base font-semibold text-bb-gray-900 dark:text-bb-gray-100"
                >
                  Bike assignment
                </Label>
                <select
                  id="shift-bike-filter"
                  value={bikeFilter}
                  onChange={(event) =>
                    setBikeFilter(event.target.value as BikeAssignmentFilter)
                  }
                  className="flex h-12 min-h-11 w-full rounded-lg border border-bb-gray-300 bg-bb-white px-3 text-base text-bb-gray-900 outline-none focus-visible:border-bb-navy-light focus-visible:ring-3 focus-visible:ring-bb-navy-light dark:bg-input/30 dark:text-bb-gray-100"
                >
                  <option value="all">All riders</option>
                  <option value="unassigned">Bike not assigned</option>
                  <option value="assigned">Bike assigned</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 text-base">
              <p className="text-bb-gray-700 dark:text-bb-gray-200">
                {onDutySummary(onDutyCount)}
              </p>
              {unassignedCount > 0 ? (
                <button
                  type="button"
                  className="min-h-11 font-semibold text-bb-navy underline underline-offset-2 hover:text-bb-navy-light dark:text-bb-navy-light"
                  onClick={showUnassignedRiders}
                >
                  {unassignedLinkLabel(unassignedCount)}
                </button>
              ) : null}
            </div>
          </div>
        ) : null}

        <section aria-label="Active shifts">{renderShiftsBody()}</section>
      </div>

      <LogonShiftDrawer
        open={isLogonOpen}
        onOpenChange={(open) => {
          setIsLogonOpen(open);
          if (open) {
            setSuccessMessage(null);
          }
        }}
        riders={availableRiders}
        bikes={availableBikes}
        serviceAreas={serviceAreas}
        onLogon={handleLogon}
        onLoggedOn={handleLoggedOn}
      />
      <AssignBikeDrawer
        open={assignShiftId !== null}
        onOpenChange={(open) => {
          if (!open) setAssignShiftId(null);
        }}
        shift={
          shiftToAssign
            ? {
                id: shiftToAssign.id,
                riderName: shiftToAssign.riderName,
                startedAt: shiftToAssign.startedAt,
              }
            : undefined
        }
        rider={assignRider}
        bikes={availableBikes}
        serviceAreas={serviceAreas}
        onAssign={handleAssignBike}
        onAssigned={handleAssigned}
        onRefreshAvailability={refreshAvailability}
      />
      <LogoffShiftDrawer
        open={logoffShiftId !== null}
        onOpenChange={(open) => {
          if (!open) setLogoffShiftId(null);
        }}
        shift={
          shiftToLogoff
            ? {
                id: shiftToLogoff.id,
                riderName: shiftToLogoff.riderName,
                bikeRegistration: shiftToLogoff.bikeRegistration,
                startMileage: shiftToLogoff.startMileage,
                startedAt: formatShiftStartedAt(shiftToLogoff.startedAt),
              }
            : undefined
        }
        onLogoff={handleLogoff}
      />
    </>
  );
}
