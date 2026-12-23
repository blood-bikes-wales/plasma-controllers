import { TriangleAlert } from "lucide-react";

import { FieldError } from "~/components/field-error";
import { SearchableSelectField } from "~/components/searchable-select-field";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Textarea } from "~/components/ui/textarea";
import {
  type BikeAssignmentState,
  formatMileageMiles,
  keptAtHomeByOthersMessage,
  noBikesMessage,
  type RiderOption,
} from "~/lib/bike-assignment";
import { formatShiftStartedAt } from "~/lib/shifts";

type BikeAssignmentFieldsProps = {
  /** Prefix for the element ids, e.g. `logon` gives `logon-bike`. */
  idPrefix: string;
  /** From `useBikeAssignment`. */
  state: BikeAssignmentState;
  rider: RiderOption | undefined;
  /** Shown in the bike field before a bike is chosen. */
  bikePlaceholder?: string;
  /** When true, do not expand the full bike list on empty focus. */
  requireSearchOrReveal?: boolean;
};

/**
 * The bike (limited to the rider's areas), the note left at the last log off on
 * it, its prefilled start mileage and the mileage variance reason. The note and
 * mileage fields appear once a bike is chosen.
 */
export function BikeAssignmentFields({
  idPrefix,
  state,
  rider,
  bikePlaceholder = "Enter or choose a registration",
  requireSearchOrReveal = false,
}: BikeAssignmentFieldsProps) {
  const { errors } = state;
  const bikeHint = rider
    ? "Search by registration, or show the bikes in this rider’s area."
    : "Choose a rider first to see bikes in their area.";
  const keptAtHomeNote = keptAtHomeByOthersMessage(
    state.keptAtHomeByOthersCount,
  );

  return (
    <div className="space-y-5">
      {state.clearedBikeNotice ? (
        <p
          role="status"
          className="rounded-xl bg-bb-warning-light px-4 py-3 text-base text-bb-warning dark:bg-bb-warning/20"
        >
          {state.clearedBikeNotice}
        </p>
      ) : null}

      <SearchableSelectField
        id={`${idPrefix}-bike`}
        label="Bike registration"
        hint={bikeHint}
        value={state.bikeId}
        onChange={state.selectBike}
        options={state.riderBikes.map((bike) => ({
          value: bike.id,
          label: bike.registration,
        }))}
        placeholder={bikePlaceholder}
        error={errors.bikeId}
        emptyMessage={noBikesMessage(rider)}
        changeLabel="Change bike"
        openOnEmptyFocus={!requireSearchOrReveal}
        revealAllLabel={
          requireSearchOrReveal && state.riderBikes.length > 0
            ? "Show available bikes"
            : undefined
        }
        matchMode="compact"
        showSearchIcon
      />

      {keptAtHomeNote ? (
        <p
          data-testid="kept-at-home-note"
          className="text-base text-bb-gray-600 dark:text-bb-gray-300"
        >
          {keptAtHomeNote}
        </p>
      ) : null}

      {state.selectedBike?.lastShiftNote ? (
        <div
          data-testid="last-shift-note"
          className="flex gap-3 rounded-xl border border-bb-warning bg-bb-warning-light px-4 py-4 dark:bg-bb-warning/20"
        >
          <TriangleAlert
            aria-hidden="true"
            className="mt-0.5 size-5 shrink-0 text-bb-warning"
          />
          <div className="space-y-1">
            <p className="text-base font-semibold text-bb-warning">
              Note from the last shift on {state.selectedBike.registration}
            </p>
            <p className="whitespace-pre-wrap text-base text-bb-gray-900 dark:text-bb-gray-100">
              {state.selectedBike.lastShiftNote}
            </p>
            {state.selectedBike.lastShiftNoteAt ? (
              <p className="text-base text-bb-gray-700 dark:text-bb-gray-300">
                Left {formatShiftStartedAt(state.selectedBike.lastShiftNoteAt)}
              </p>
            ) : null}
          </div>
        </div>
      ) : null}

      {state.selectedBike ? (
        <div className="space-y-2">
          <Label
            htmlFor={`${idPrefix}-start-mileage`}
            className="text-base font-semibold text-bb-gray-900 dark:text-bb-gray-100"
          >
            Start mileage (miles)
          </Label>
          <p
            id={`${idPrefix}-start-mileage-hint`}
            className="text-base text-bb-gray-600 dark:text-bb-gray-300"
          >
            Check this against the bike’s odometer.
          </p>
          <p className="text-base text-bb-gray-600 dark:text-bb-gray-300">
            Last recorded:{" "}
            {formatMileageMiles(state.selectedBike.lastRecordedMileage)} miles.
          </p>
          <Input
            id={`${idPrefix}-start-mileage`}
            inputMode="numeric"
            value={state.startMileage}
            onChange={(event) => state.setStartMileage(event.target.value)}
            aria-invalid={!!errors.startMileage}
            aria-describedby={`${idPrefix}-start-mileage-hint`}
            className="h-12 min-h-11 text-base dark:bg-input/30"
            placeholder="e.g. 15234"
          />
          <FieldError message={errors.startMileage} />
        </div>
      ) : null}

      {state.hasVariance ? (
        <div className="space-y-3 rounded-xl border border-bb-warning bg-bb-warning-light px-4 py-4 dark:bg-bb-warning/20">
          <p className="text-base font-semibold text-bb-warning">
            Start mileage does not match this bike’s last recorded mileage. A
            reason is required.
          </p>
          <div className="space-y-2">
            <Label
              htmlFor={`${idPrefix}-variance-reason`}
              className="text-base font-semibold text-bb-gray-900 dark:text-bb-gray-100"
            >
              Reason for the mileage difference
            </Label>
            <Textarea
              id={`${idPrefix}-variance-reason`}
              value={state.varianceReason}
              onChange={(event) => state.setVarianceReason(event.target.value)}
              aria-invalid={!!errors.mileageVarianceReason}
              className="min-h-20 text-base dark:bg-input/30"
              placeholder="e.g. Odometer reset after a repair"
            />
            <FieldError message={errors.mileageVarianceReason} />
          </div>
        </div>
      ) : null}
    </div>
  );
}
