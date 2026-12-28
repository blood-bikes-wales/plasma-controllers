import { useEffect, useId, useRef, useState } from "react";

import { BikeAssignmentFields } from "~/components/bike-assignment-fields";
import { SearchableSelectField } from "~/components/searchable-select-field";
import { Button } from "~/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "~/components/ui/sheet";
import { ApiError } from "~/lib/api-client";
import {
  type BikeOption,
  type RiderOption,
  useBikeAssignment,
} from "~/lib/bike-assignment";
import { formatRiderAreas, type ServiceAreaOption } from "~/lib/service-areas";
import { errorMessage as shiftsErrorMessage } from "~/lib/shifts";
import { apiFieldErrors } from "~/lib/validation";

type LogonShiftInput = {
  riderId: string;
  riderName: string;
  bikeId: string;
  bikeRegistration: string;
  startMileage: number;
  mileageVarianceReason?: string;
};

type LogonShiftDrawerProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  riders: RiderOption[];
  bikes: BikeOption[];
  /** Area codes → display names for the selected rider. */
  serviceAreas?: ServiceAreaOption[];
  /**
   * Must resolve on success and reject on failure. The drawer awaits this,
   * keeps itself open with errors on failure, and only closes after success.
   */
  onLogon: (input: LogonShiftInput) => Promise<void>;
  /** Called after a successful log-on, once the drawer has closed. */
  onLoggedOn?: (input: LogonShiftInput) => void;
};

const SHEET_CONTENT_CLASS =
  "flex w-full max-w-full flex-col gap-0 bg-bb-gray-50 p-0 data-[side=right]:w-full data-[side=right]:max-w-full sm:max-w-xl data-[side=right]:sm:max-w-xl dark:bg-background max-sm:bottom-auto max-sm:h-[100svh]";

function errorMessage(caught: unknown, fallback: string): string {
  if (caught instanceof ApiError && caught.message) {
    return caught.message;
  }

  return shiftsErrorMessage(caught, fallback);
}

function fieldTargetId(field: string): string {
  if (field === "bikeId") {
    return "logon-bike";
  }

  if (field === "startMileage") {
    return "logon-start-mileage";
  }

  if (field === "mileageVarianceReason") {
    return "logon-variance-reason";
  }

  return "logon-rider";
}

export function LogonShiftDrawer({
  open,
  onOpenChange,
  riders,
  bikes,
  serviceAreas = [],
  onLogon,
  onLoggedOn,
}: LogonShiftDrawerProps) {
  const titleId = useId();
  const summaryId = useId();
  const errorSummaryId = useId();
  const baseTitleRef = useRef<string | null>(null);

  const [riderId, setRiderId] = useState<string | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrorMap, setFieldErrorMap] = useState<Record<string, string>>(
    {},
  );
  const [isPending, setIsPending] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);

  const selectedRider = riders.find((rider) => rider.id === riderId);
  const bikeAssignment = useBikeAssignment({
    bikes,
    rider: selectedRider,
  });
  const { reset: resetBikeAssignment } = bikeAssignment;

  const isDirty =
    riderId !== null ||
    bikeAssignment.bikeId !== null ||
    bikeAssignment.startMileage !== "" ||
    bikeAssignment.varianceReason !== "";

  useEffect(() => {
    if (!open) {
      setRiderId(null);
      setShowErrors(false);
      setFormError(null);
      setFieldErrorMap({});
      setIsPending(false);
      setDiscardOpen(false);
      resetBikeAssignment();
      return;
    }

    baseTitleRef.current = document.title;
    window.requestAnimationFrame(() => {
      document.getElementById(titleId)?.focus();
    });
  }, [open, resetBikeAssignment, titleId]);

  const hasVisibleErrors =
    showErrors &&
    (formError !== null ||
      Object.keys(collectErrors()).length > 0 ||
      Object.keys(fieldErrorMap).length > 0);

  useEffect(() => {
    if (!open) {
      return;
    }

    const base =
      baseTitleRef.current ?? document.title.replace(/^Error:\s*/, "");
    if (hasVisibleErrors) {
      document.title = `Error: ${base}`;
      return;
    }

    document.title = base;
  }, [open, hasVisibleErrors]);

  useEffect(() => {
    return () => {
      if (baseTitleRef.current) {
        document.title = baseTitleRef.current;
      }
    };
  }, []);

  function collectErrors(): Record<string, string> {
    const next: Record<string, string> = {};
    if (!selectedRider) {
      next.riderId = "Select a rider";
    }

    Object.assign(next, bikeAssignment.errors);
    if (selectedRider && !bikeAssignment.selectedBike && !next.bikeId) {
      next.bikeId = "Select a bike";
    }

    return next;
  }

  function handleRiderChange(nextRiderId: string | null) {
    setRiderId(nextRiderId);
    setFormError(null);
    setFieldErrorMap({});
    if (nextRiderId === null) {
      return;
    }

    bikeAssignment.keepBikeFor(
      riders.find((rider) => rider.id === nextRiderId),
    );
  }

  function requestClose() {
    if (isPending) {
      return;
    }

    if (isDirty) {
      setDiscardOpen(true);
      return;
    }

    onOpenChange(false);
  }

  function handleOpenChange(next: boolean) {
    if (next) {
      onOpenChange(true);
      return;
    }

    requestClose();
  }

  async function handleSubmit() {
    if (isPending) {
      return;
    }

    setShowErrors(true);
    setFormError(null);
    setFieldErrorMap({});
    const errors = collectErrors();
    if (Object.keys(errors).length > 0) {
      window.requestAnimationFrame(() => {
        document.getElementById(errorSummaryId)?.focus();
      });
      return;
    }

    if (!selectedRider || !bikeAssignment.assignment) {
      return;
    }

    const payload: LogonShiftInput = {
      riderId: selectedRider.id,
      riderName: selectedRider.name,
      bikeId: bikeAssignment.assignment.bikeId,
      bikeRegistration: bikeAssignment.assignment.bikeRegistration,
      startMileage: bikeAssignment.assignment.startMileage,
    };
    if (bikeAssignment.assignment.mileageVarianceReason) {
      payload.mileageVarianceReason =
        bikeAssignment.assignment.mileageVarianceReason;
    }

    setIsPending(true);
    try {
      await onLogon(payload);
      onOpenChange(false);
      onLoggedOn?.(payload);
    } catch (caught: unknown) {
      if (caught instanceof ApiError) {
        const mapped = apiFieldErrors(caught.body);
        if (Object.keys(mapped).length > 0) {
          setFieldErrorMap(mapped);
        }
      }

      setFormError(errorMessage(caught, "Unable to log the rider on."));
      window.requestAnimationFrame(() => {
        document.getElementById(errorSummaryId)?.focus();
      });
    } finally {
      setIsPending(false);
    }
  }

  const validationErrors = showErrors ? collectErrors() : {};
  const mergedErrors = { ...validationErrors, ...fieldErrorMap };
  const errorEntries = Object.entries(mergedErrors);
  const summaryRider = selectedRider?.name ?? "No rider chosen yet";
  const summaryBike =
    bikeAssignment.selectedBike?.registration ?? "No bike chosen yet";

  function focusField(fieldId: string) {
    const target = document.getElementById(fieldId);
    target?.focus();
  }

  return (
    <Sheet open={open} onOpenChange={handleOpenChange}>
      <SheetContent side="right" className={SHEET_CONTENT_CLASS}>
        <SheetHeader className="shrink-0 border-b border-bb-gray-100 bg-bb-white px-5 py-4 pr-12 text-left dark:border-bb-gray-700 dark:bg-card">
          <p className="text-sm font-medium text-bb-gray-500 dark:text-bb-gray-400">
            Rider shift
          </p>
          <SheetTitle
            id={titleId}
            tabIndex={-1}
            className="text-[1.75rem] font-extrabold text-bb-gray-900 outline-none dark:text-bb-gray-100"
          >
            Log on rider
          </SheetTitle>
          <SheetDescription className="text-base text-bb-gray-600 dark:text-bb-gray-300">
            Start a rider’s shift with a bike and its start mileage.
          </SheetDescription>
        </SheetHeader>

        <div
          data-testid="logon-drawer-body"
          className="flex min-h-0 flex-1 flex-col overflow-y-auto sm:overflow-hidden"
        >
          <div className="space-y-6 px-5 py-5 pb-10 sm:min-h-0 sm:flex-1 sm:overflow-y-auto sm:scroll-pb-10">
            {discardOpen ? (
              <div
                role="alertdialog"
                aria-labelledby="logon-discard-title"
                className="rounded-xl bg-bb-warning-light p-4 ring-1 ring-bb-warning dark:bg-bb-warning/20"
              >
                <p
                  id="logon-discard-title"
                  className="text-base font-semibold text-bb-gray-900 dark:text-bb-gray-100"
                >
                  You have unsaved changes
                </p>
                <p className="mt-1 text-base text-bb-gray-700 dark:text-bb-gray-200">
                  Continue editing, or discard these answers and close.
                </p>
                <div className="mt-3 flex flex-wrap gap-3">
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11"
                    onClick={() => setDiscardOpen(false)}
                  >
                    Continue editing
                  </Button>
                  <Button
                    type="button"
                    variant="destructive"
                    className="min-h-11"
                    onClick={() => {
                      setDiscardOpen(false);
                      onOpenChange(false);
                    }}
                  >
                    Discard changes
                  </Button>
                </div>
              </div>
            ) : null}

            {showErrors && (formError || errorEntries.length > 0) ? (
              <div
                id={errorSummaryId}
                role="alert"
                tabIndex={-1}
                className="space-y-2 rounded-xl border border-bb-error bg-bb-error-light px-4 py-4 outline-none"
              >
                <p className="text-base font-semibold text-bb-error">
                  There is a problem
                </p>
                {formError ? (
                  <p className="text-base text-bb-error">{formError}</p>
                ) : null}
                {errorEntries.length > 0 ? (
                  <ul className="list-disc space-y-1 pl-5 text-base text-bb-error">
                    {errorEntries.map(([field, message]) => {
                      const href = fieldTargetId(field);
                      return (
                        <li key={field}>
                          <a
                            href={`#${href}`}
                            className="font-semibold underline"
                            onClick={(event) => {
                              event.preventDefault();
                              focusField(href);
                            }}
                          >
                            {message}
                          </a>
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
              </div>
            ) : null}

            <SearchableSelectField
              id="logon-rider"
              label="Rider"
              hint="Search by name, then choose the rider."
              value={riderId}
              onChange={handleRiderChange}
              options={riders.map((rider) => ({
                value: rider.id,
                label: rider.name,
              }))}
              placeholder="Enter a rider’s name"
              error={mergedErrors.riderId}
              emptyMessage="Every rider is already on shift."
              changeLabel="Change rider"
              openOnEmptyFocus={false}
              showSearchIcon
            />

            {selectedRider ? (
              <p className="text-base text-bb-gray-600 dark:text-bb-gray-300">
                {formatRiderAreas(selectedRider.areas, serviceAreas)}
              </p>
            ) : null}

            {selectedRider ? (
              <section
                className="space-y-4"
                aria-labelledby="logon-bike-details"
              >
                <h3
                  id="logon-bike-details"
                  className="text-lg font-bold text-bb-gray-900 dark:text-bb-gray-100"
                >
                  Bike details
                </h3>
                <BikeAssignmentFields
                  idPrefix="logon"
                  state={{
                    ...bikeAssignment,
                    errors: showErrors ? bikeAssignment.errors : {},
                  }}
                  rider={selectedRider}
                  requireSearchOrReveal
                />
              </section>
            ) : null}
          </div>

          <div className="space-y-3 border-t border-bb-gray-100 bg-bb-white px-5 py-4 sm:shrink-0 dark:border-bb-gray-700 dark:bg-card">
            <p
              id={summaryId}
              className="text-base text-bb-gray-700 dark:text-bb-gray-200"
            >
              <span className="font-semibold text-bb-gray-900 dark:text-bb-gray-100">
                {summaryRider}
              </span>
              {" · "}
              {summaryBike}
            </p>
            <SheetFooter className="mt-0 gap-3 p-0 sm:flex-row">
              <Button
                type="button"
                className="h-14 min-h-14 w-full rounded-bb-button text-base font-bold sm:flex-1"
                disabled={isPending}
                aria-describedby={summaryId}
                onClick={() => {
                  void handleSubmit();
                }}
              >
                {isPending ? "Logging on…" : "Log on rider"}
              </Button>
              <Button
                type="button"
                variant="outline"
                className="h-14 min-h-14 w-full rounded-bb-button text-base font-semibold sm:w-auto sm:px-6"
                disabled={isPending}
                onClick={requestClose}
              >
                Cancel
              </Button>
            </SheetFooter>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}

export type { BikeOption, LogonShiftDrawerProps, LogonShiftInput, RiderOption };
