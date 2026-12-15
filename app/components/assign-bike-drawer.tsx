import { useEffect, useId, useRef, useState } from "react";

import { BikeAssignmentFields } from "~/components/bike-assignment-fields";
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
  type BikeAssignment,
  type BikeOption,
  type RiderOption,
  useBikeAssignment,
} from "~/lib/bike-assignment";
import { formatRiderAreas, type ServiceAreaOption } from "~/lib/service-areas";
import {
  formatShiftStartedAt,
  errorMessage as shiftsErrorMessage,
} from "~/lib/shifts";
import { apiFieldErrors } from "~/lib/validation";

type AssignBikeShiftSummary = {
  id: string;
  riderName: string;
  /** ISO timestamp from the active shift; preserved after assignment. */
  startedAt: string;
};

type AssignBikeDrawerProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  shift?: AssignBikeShiftSummary;
  /** The rider on the shift, whose areas limit the bikes offered. */
  rider?: RiderOption;
  /** Bikes not already on a shift. */
  bikes: BikeOption[];
  serviceAreas?: ServiceAreaOption[];
  /**
   * Must resolve on success and reject on failure. The drawer awaits this,
   * keeps itself open with errors on failure, and only closes after success.
   */
  onAssign: (shiftId: string, assignment: BikeAssignment) => Promise<void>;
  /** Called after a successful assignment, once the drawer has closed. */
  onAssigned?: (details: {
    shiftId: string;
    riderName: string;
    assignment: BikeAssignment;
  }) => void;
  /** Reload available bikes after a failed save (e.g. bike taken meanwhile). */
  onRefreshAvailability?: () => Promise<void>;
};

const SHEET_CONTENT_CLASS =
  "flex w-full max-w-full flex-col gap-0 bg-bb-gray-50 p-0 data-[side=right]:w-full data-[side=right]:max-w-full sm:max-w-xl data-[side=right]:sm:max-w-xl dark:bg-background";

function errorMessage(caught: unknown, fallback: string): string {
  if (caught instanceof ApiError && caught.message) {
    return caught.message;
  }

  return shiftsErrorMessage(caught, fallback);
}

function fieldTargetId(field: string): string {
  if (field === "startMileage") {
    return "assign-start-mileage";
  }

  if (field === "mileageVarianceReason") {
    return "assign-variance-reason";
  }

  return "assign-bike";
}

/** Picks a bike and start mileage for a rider who was logged on without one. */
export function AssignBikeDrawer({
  open,
  onOpenChange,
  shift,
  rider,
  bikes,
  serviceAreas = [],
  onAssign,
  onAssigned,
  onRefreshAvailability,
}: AssignBikeDrawerProps) {
  const titleId = useId();
  const summaryId = useId();
  const errorSummaryId = useId();
  const baseTitleRef = useRef<string | null>(null);

  const [showErrors, setShowErrors] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrorMap, setFieldErrorMap] = useState<Record<string, string>>(
    {},
  );
  const [isPending, setIsPending] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [unavailableNotice, setUnavailableNotice] = useState<string | null>(
    null,
  );

  const bikeAssignment = useBikeAssignment({ bikes, rider, optional: false });
  const {
    reset: resetBikeAssignment,
    bikeId,
    selectBike,
    riderBikes,
  } = bikeAssignment;
  const lastRegistrationRef = useRef<string | null>(null);

  const isDirty =
    bikeAssignment.bikeId !== null ||
    bikeAssignment.startMileage !== "" ||
    bikeAssignment.varianceReason !== "";

  useEffect(() => {
    if (bikeAssignment.selectedBike) {
      lastRegistrationRef.current = bikeAssignment.selectedBike.registration;
    }
  }, [bikeAssignment.selectedBike]);

  useEffect(() => {
    if (!open) {
      setShowErrors(false);
      setFormError(null);
      setFieldErrorMap({});
      setIsPending(false);
      setDiscardOpen(false);
      setUnavailableNotice(null);
      lastRegistrationRef.current = null;
      resetBikeAssignment();
      return;
    }

    baseTitleRef.current = document.title;
    window.requestAnimationFrame(() => {
      document.getElementById(titleId)?.focus();
    });
  }, [open, resetBikeAssignment, titleId]);

  useEffect(() => {
    if (!open || !bikeId) {
      return;
    }

    if (riderBikes.some((bike) => bike.id === bikeId)) {
      return;
    }

    const previousRegistration = lastRegistrationRef.current ?? "That bike";
    selectBike(null);
    setUnavailableNotice(
      `${previousRegistration} is no longer available. Choose another bike.`,
    );
  }, [open, bikeId, riderBikes, selectBike]);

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
    const next: Record<string, string> = { ...bikeAssignment.errors };
    if (!bikeAssignment.selectedBike && !next.bikeId) {
      next.bikeId = "Select a bike";
    }

    return next;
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
    if (isPending || !shift) {
      return;
    }

    setShowErrors(true);
    setFormError(null);
    setFieldErrorMap({});
    setUnavailableNotice(null);
    const errors = collectErrors();
    if (Object.keys(errors).length > 0) {
      window.requestAnimationFrame(() => {
        document.getElementById(errorSummaryId)?.focus();
      });
      return;
    }

    if (!bikeAssignment.assignment) {
      return;
    }

    const assignment = bikeAssignment.assignment;
    setIsPending(true);
    try {
      await onAssign(shift.id, assignment);
      onOpenChange(false);
      onAssigned?.({
        shiftId: shift.id,
        riderName: shift.riderName,
        assignment,
      });
    } catch (caught: unknown) {
      if (caught instanceof ApiError) {
        const mapped = apiFieldErrors(caught.body);
        if (Object.keys(mapped).length > 0) {
          setFieldErrorMap(mapped);
        }
      }

      setFormError(errorMessage(caught, "Unable to assign the bike."));
      if (onRefreshAvailability) {
        try {
          await onRefreshAvailability();
        } catch {
          // Keep the assign failure message; availability refresh is best-effort.
        }
      }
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
  const summaryRider = shift?.riderName ?? "No rider";
  const summaryBike =
    bikeAssignment.selectedBike?.registration ?? "No bike chosen yet";
  const areaLabel = rider ? formatRiderAreas(rider.areas, serviceAreas) : null;

  function focusField(fieldId: string) {
    document.getElementById(fieldId)?.focus();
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
            Assign bike
          </SheetTitle>
          <SheetDescription className="text-base text-bb-gray-600 dark:text-bb-gray-300">
            Choose the bike this rider is using and check its start mileage.
          </SheetDescription>
        </SheetHeader>

        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-6 overflow-y-auto scroll-pb-10 px-5 py-5 pb-10">
            {discardOpen ? (
              <div
                role="alertdialog"
                aria-labelledby="assign-discard-title"
                className="rounded-xl bg-bb-warning-light p-4 ring-1 ring-bb-warning dark:bg-bb-warning/20"
              >
                <p
                  id="assign-discard-title"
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

            {unavailableNotice ? (
              <p
                role="status"
                className="rounded-xl bg-bb-warning-light px-4 py-3 text-base text-bb-warning dark:bg-bb-warning/20"
              >
                {unavailableNotice}
              </p>
            ) : null}

            {shift ? (
              <div className="space-y-1 rounded-xl bg-bb-white px-4 py-4 ring-1 ring-bb-gray-200 dark:bg-card dark:ring-bb-gray-700">
                <p className="text-base font-semibold text-bb-gray-900 dark:text-bb-gray-100">
                  {shift.riderName}
                </p>
                {areaLabel ? (
                  <p className="text-base text-bb-gray-600 dark:text-bb-gray-300">
                    {areaLabel}
                  </p>
                ) : null}
                <p className="text-base text-bb-gray-600 dark:text-bb-gray-300">
                  On duty since {formatShiftStartedAt(shift.startedAt)}
                </p>
              </div>
            ) : null}

            <BikeAssignmentFields
              idPrefix="assign"
              state={{
                ...bikeAssignment,
                errors: showErrors ? bikeAssignment.errors : {},
              }}
              rider={rider}
              requireSearchOrReveal
            />
          </div>

          <div className="shrink-0 space-y-3 border-t border-bb-gray-100 bg-bb-white px-5 py-4 dark:border-bb-gray-700 dark:bg-card">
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
            <SheetFooter className="gap-3 p-0 sm:flex-row">
              <Button
                type="button"
                className="h-14 min-h-14 w-full rounded-bb-button text-base font-bold sm:flex-1"
                disabled={isPending}
                aria-describedby={summaryId}
                onClick={() => {
                  void handleSubmit();
                }}
              >
                {isPending ? "Assigning bike…" : "Assign bike"}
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

export type { AssignBikeDrawerProps, AssignBikeShiftSummary };
