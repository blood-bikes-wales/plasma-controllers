import { Bike, Clock, Search, UserPlus } from "lucide-react";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";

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
import { formatMileageMiles } from "~/lib/bike-assignment";
import { Role } from "~/lib/roles";
import {
  fetchServiceAreas,
  formatRiderAreas,
  type ServiceAreaOption,
} from "~/lib/service-areas";
import {
  type ActiveShift,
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
}: {
  shift: ActiveShift;
  rider?: RiderOption;
  serviceAreas: ServiceAreaOption[];
  canManage: boolean;
  onLogoff: () => void;
}) {
  const shiftType = shift.shiftType?.trim();
  const rosterWindow = formatRosterWindow(
    shift.rosterStartsAt,
    shift.rosterEndsAt,
  );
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

        <div className="space-y-2 rounded-xl bg-bb-gray-50 px-4 py-4 dark:bg-bb-gray-900/40">
          <div className="flex items-center gap-2 text-base font-semibold text-bb-gray-700 dark:text-bb-gray-200">
            <Bike className="size-5 shrink-0" aria-hidden="true" />
            Assigned bike
          </div>
          <p className="font-mono text-lg font-bold text-bb-gray-900 dark:text-bb-gray-100">
            {shift.bikeRegistration}
          </p>
          <p className="text-base text-bb-gray-600 dark:text-bb-gray-300">
            Start mileage{" "}
            <span className="font-semibold text-bb-gray-900 dark:text-bb-gray-100">
              {formatMileageMiles(shift.startMileage)} miles
            </span>
          </p>
          {shift.mileageVarianceReason ? (
            <p className="text-base text-bb-warning">
              Mileage variance: {shift.mileageVarianceReason}
            </p>
          ) : null}
        </div>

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
  const [searchQuery, setSearchQuery] = useState("");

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
    () => new Set(activeShifts.map((shift) => shift.bikeId)),
    [activeShifts],
  );

  const availableRiders = riders.filter(
    (rider) => !onShiftRiderIds.has(rider.id),
  );
  const availableBikes = bikes.filter((bike) => !onShiftBikeIds.has(bike.id));
  const shiftToLogoff = activeShifts.find(
    (shift) => shift.id === logoffShiftId,
  );

  const onDutyCount = activeShifts.length;
  const visibleShifts = useMemo(
    () => filterActiveShifts(activeShifts, searchQuery),
    [activeShifts, searchQuery],
  );
  const filtersActive = searchQuery.trim() !== "";

  function clearFilters() {
    setSearchQuery("");
  }

  function onDutySummary(count: number): string {
    if (count === 1) {
      return "1 rider on duty";
    }

    return `${count} riders on duty`;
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
    setSuccessMessage(
      `${input.riderName} is on duty with bike ${input.bikeRegistration}.`,
    );
  }

  async function handleLogoff(shiftId: string, result: LogoffShiftPayload) {
    setError(null);
    try {
      await logoffShift(shiftId, result);
      const shift = activeShifts.find((item) => item.id === shiftId);
      if (shift) {
        const { endMileage } = result;
        // This log off is now the bike's latest shift: its faults replace the
        // old note, and no faults clears it (the API trims and drops blanks).
        const lastShiftNote = result.faults?.trim() || null;
        const lastShiftNoteAt = lastShiftNote ? new Date().toISOString() : null;
        const keptAt = result.bikeKeptAt ?? "lockup";
        setBikes((current) =>
          current.map((bike) =>
            bike.id === shift.bikeId
              ? {
                  ...bike,
                  lastRecordedMileage: endMileage,
                  lastShiftNote,
                  lastShiftNoteAt,
                  keptAt,
                  keptAtHomeByRiderId: keptAt === "home" ? shift.riderId : null,
                  keptAtHomeByRiderName:
                    keptAt === "home" ? shift.riderName : null,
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
              Log riders on with a bike, and log them off at the end of the
              shift.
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
            <div className="space-y-2">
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

            <p className="text-base text-bb-gray-700 dark:text-bb-gray-200">
              {onDutySummary(onDutyCount)}
            </p>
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
