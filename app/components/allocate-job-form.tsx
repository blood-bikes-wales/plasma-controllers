import { useEffect, useRef, useState } from "react";

import { SearchableSelectField } from "~/components/searchable-select-field";
import { Button } from "~/components/ui/button";
import { jobErrorMessage } from "~/lib/jobs";
import type { ActiveShift } from "~/lib/shifts";

const ALLOCATE_FIELD_ID = "allocate-shift";

/**
 * Allocates (or, on an Allocated job, re-allocates) the rider when the
 * controller presses Allocate rider. Choosing a rider only updates the field;
 * the current rider on an Allocated job posts nothing if chosen again.
 *
 * `currentShiftId` is the shift the job has now (null on a New job). It is shown
 * as the field's value when that shift is still on the list. `onSubmit` must
 * reject when the API refuses; the error then shows under the field and the
 * selection goes back to the job's current rider (empty on a New job) so
 * another rider can be picked.
 */
export function AllocateJobForm({
  shifts,
  currentShiftId,
  currentRiderName,
  isSubmitting,
  onSubmit,
  emptyMessage = "No riders are currently on an active shift.",
}: {
  shifts: ActiveShift[];
  currentShiftId: string | null;
  currentRiderName: string | null;
  isSubmitting: boolean;
  onSubmit: (shiftId: string) => Promise<void>;
  emptyMessage?: string;
}) {
  // The current rider's shift may have ended, so it can be missing from the list.
  const currentValue =
    currentShiftId !== null &&
    shifts.some((shift) => shift.id === currentShiftId)
      ? currentShiftId
      : null;
  const [shiftId, setShiftId] = useState<string | null>(currentValue);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const focusAfterRender = useRef(false);
  const isChange = currentShiftId !== null;

  // The job's rider changed (an allocation went through): show the new rider.
  useEffect(() => {
    setShiftId(currentValue);
  }, [currentValue]);

  // Choosing "Change" empties the field; focusing it opens the list of riders.
  useEffect(() => {
    if (focusAfterRender.current) {
      focusAfterRender.current = false;
      document.getElementById(ALLOCATE_FIELD_ID)?.focus();
    }
  });

  function handleChange(next: string | null) {
    if (isSubmitting) {
      return;
    }

    setFieldError(null);
    focusAfterRender.current = next === null;
    setShiftId(next);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFieldError(null);

    if (!shiftId) {
      setFieldError("Select a rider on an active shift");
      return;
    }

    // Choosing the current rider again is a no-op.
    if (shiftId === currentShiftId) {
      return;
    }

    try {
      await onSubmit(shiftId);
    } catch (caught: unknown) {
      setFieldError(jobErrorMessage(caught, "Unable to allocate this job."));
      // Back to what the job really has: the current rider, or empty on a New job.
      setShiftId(currentValue);
    }
  }

  return (
    <form className="space-y-4" onSubmit={handleSubmit}>
      {isChange && currentRiderName ? (
        <p className="text-sm text-bb-gray-600 dark:text-bb-gray-300">
          Currently allocated to{" "}
          <span className="font-medium text-bb-gray-900 dark:text-bb-gray-100">
            {currentRiderName}
          </span>
          . Choose another rider on shift to re-allocate this job.
        </p>
      ) : null}
      <SearchableSelectField
        id={ALLOCATE_FIELD_ID}
        label={isChange ? "New rider on shift" : "Active shift rider"}
        value={shiftId}
        onChange={handleChange}
        options={shifts.map((shift) => ({
          value: shift.id,
          label: shift.bikeRegistration
            ? `${shift.riderName} · ${shift.bikeRegistration}`
            : shift.riderName,
        }))}
        placeholder={
          isChange
            ? "Search or select another rider on duty…"
            : "Search or select a rider on duty…"
        }
        disabled={isSubmitting}
        error={fieldError ?? undefined}
        emptyMessage={emptyMessage}
      />
      <Button type="submit" disabled={isSubmitting || shifts.length === 0}>
        Allocate rider
      </Button>
    </form>
  );
}
