import { useEffect, useId, useState } from "react";
import { z } from "zod";

import { FieldError } from "~/components/field-error";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "~/components/ui/sheet";
import { Switch } from "~/components/ui/switch";
import { Textarea } from "~/components/ui/textarea";
import { formatMileageMiles } from "~/lib/bike-assignment";
import { isSillyMileageChange, type LogoffShiftPayload } from "~/lib/shifts";
import { fieldErrors } from "~/lib/validation";

type LogoffShiftSummary = {
  id: string;
  riderName: string;
  /** Null when the rider never had a bike: no mileage or bike location is asked for. */
  bikeRegistration: string | null;
  startMileage: number | null;
  startedAt: string;
};

type LogoffShiftResult = LogoffShiftPayload;

type LogoffShiftDrawerProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  shift?: LogoffShiftSummary;
  onLogoff: (shiftId: string, result: LogoffShiftResult) => void;
};

const SHEET_CONTENT_CLASS =
  "flex w-full max-w-full flex-col gap-0 bg-bb-gray-50 p-0 data-[side=right]:w-full data-[side=right]:max-w-full sm:max-w-xl data-[side=right]:sm:max-w-xl dark:bg-background";

/**
 * The mileage change over the shift, or null while the end mileage is blank or
 * not a number.
 */
function mileageChange(startMileage: number, endMileage: string) {
  const trimmed = endMileage.trim();
  const numeric = Number(trimmed);
  if (trimmed === "" || !Number.isFinite(numeric)) {
    return null;
  }

  return numeric - startMileage;
}

/**
 * Requires end mileage to be a valid number no lower than `startMileage`, and
 * an explanation when the change reaches the silly mileage threshold.
 */
function createLogoffShiftSchema(startMileage: number) {
  return z
    .object({
      endMileage: z
        .string()
        .trim()
        .min(1, "Enter the end mileage")
        .superRefine((value, ctx) => {
          const numeric = Number(value);
          if (!Number.isFinite(numeric)) {
            ctx.addIssue({ code: "custom", message: "Enter a valid mileage" });
            return;
          }

          if (numeric < startMileage) {
            ctx.addIssue({
              code: "custom",
              message: `End mileage cannot be lower than the start mileage of ${startMileage}.`,
            });
          }
        }),
      faults: z.string(),
      mileageExplanation: z.string(),
    })
    .superRefine((data, ctx) => {
      const change = mileageChange(startMileage, data.endMileage);
      if (
        change !== null &&
        isSillyMileageChange(startMileage, startMileage + change) &&
        data.mileageExplanation.trim() === ""
      ) {
        ctx.addIssue({
          code: "custom",
          path: ["mileageExplanation"],
          message: "Enter a reason for the mileage change",
        });
      }
    });
}

/** A shift with no bike only has optional faults to record. */
const logoffWithoutBikeSchema = z.object({
  endMileage: z.string(),
  faults: z.string(),
  mileageExplanation: z.string(),
});

function drawerDescription(shift: LogoffShiftSummary | undefined): string {
  if (!shift) {
    return "Record the end mileage and any faults for this shift.";
  }

  if (shift.bikeRegistration) {
    return `Record the end mileage and any faults for ${shift.riderName}'s shift on ${shift.bikeRegistration}.`;
  }

  return `Record any faults for ${shift.riderName}'s shift. No bike was assigned.`;
}

function bikeLocationLabel(keptAtHome: boolean): string {
  if (keptAtHome) {
    return "Kept at home overnight";
  }

  return "Lockup";
}

export function LogoffShiftDrawer({
  open,
  onOpenChange,
  shift,
  onLogoff,
}: LogoffShiftDrawerProps) {
  const titleId = useId();
  const summaryId = useId();
  const [endMileage, setEndMileage] = useState("");
  const [faults, setFaults] = useState("");
  const [keptAtHome, setKeptAtHome] = useState(false);
  const [mileageExplanation, setMileageExplanation] = useState("");

  useEffect(() => {
    if (!open) {
      setEndMileage("");
      setFaults("");
      setKeptAtHome(false);
      setMileageExplanation("");
      return;
    }

    window.requestAnimationFrame(() => {
      document.getElementById(titleId)?.focus();
    });
  }, [open, titleId]);

  const hasBike =
    shift?.startMileage !== null && shift?.startMileage !== undefined;
  const startMileage = shift?.startMileage ?? 0;
  const change = hasBike ? mileageChange(startMileage, endMileage) : null;
  const needsExplanation =
    change !== null &&
    isSillyMileageChange(startMileage, startMileage + change);

  useEffect(() => {
    if (!needsExplanation) {
      setMileageExplanation("");
    }
  }, [needsExplanation]);

  const schema = hasBike
    ? createLogoffShiftSchema(startMileage)
    : logoffWithoutBikeSchema;
  const result = schema.safeParse({ endMileage, faults, mileageExplanation });
  const errors = fieldErrors(result);
  const canSubmit = !!shift && result.success;

  function handleClose() {
    onOpenChange(false);
  }

  function handleSubmit() {
    if (!shift || !result.success) {
      return;
    }

    if (!hasBike) {
      onLogoff(shift.id, { faults: result.data.faults.trim() || undefined });
      return;
    }

    const payload: LogoffShiftResult = {
      endMileage: Number(result.data.endMileage),
      faults: result.data.faults.trim() || undefined,
      bikeKeptAt: keptAtHome ? "home" : "lockup",
    };
    if (needsExplanation) {
      payload.mileageExplanation = result.data.mileageExplanation.trim();
    }

    onLogoff(shift.id, payload);
  }

  const summaryRider = shift?.riderName ?? "No rider";
  const summaryBike = shift?.bikeRegistration ?? "No bike assigned";

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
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
            Log off rider
          </SheetTitle>
          <SheetDescription className="text-base text-bb-gray-600 dark:text-bb-gray-300">
            {drawerDescription(shift)}
          </SheetDescription>
        </SheetHeader>

        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-6 overflow-y-auto scroll-pb-10 px-5 py-5 pb-10">
            {shift ? (
              <div className="space-y-1 rounded-xl bg-bb-white px-4 py-4 ring-1 ring-bb-gray-200 dark:bg-card dark:ring-bb-gray-700">
                <p className="text-base font-semibold text-bb-gray-900 dark:text-bb-gray-100">
                  {shift.riderName}
                </p>
                {shift.bikeRegistration ? (
                  <p className="text-base text-bb-gray-600 dark:text-bb-gray-300">
                    Bike{" "}
                    <span className="font-mono font-semibold text-bb-gray-900 dark:text-bb-gray-100">
                      {shift.bikeRegistration}
                    </span>
                  </p>
                ) : null}
                {!shift.bikeRegistration ? (
                  <p className="text-base text-bb-gray-600 dark:text-bb-gray-300">
                    No bike assigned
                  </p>
                ) : null}
                <p className="text-base text-bb-gray-600 dark:text-bb-gray-300">
                  On duty since {shift.startedAt}
                </p>
                {hasBike ? (
                  <p className="text-base text-bb-gray-600 dark:text-bb-gray-300">
                    Start mileage{" "}
                    <span className="font-semibold text-bb-gray-900 dark:text-bb-gray-100">
                      {formatMileageMiles(startMileage)} miles
                    </span>
                  </p>
                ) : null}
              </div>
            ) : null}

            {hasBike ? (
              <div className="space-y-2">
                <Label
                  htmlFor="logoff-end-mileage"
                  className="text-base font-semibold text-bb-gray-900 dark:text-bb-gray-100"
                >
                  End mileage (miles)
                </Label>
                <p
                  id="logoff-end-mileage-hint"
                  className="text-base text-bb-gray-600 dark:text-bb-gray-300"
                >
                  Check this against the bike’s odometer.
                </p>
                <Input
                  id="logoff-end-mileage"
                  inputMode="numeric"
                  value={endMileage}
                  onChange={(event) => setEndMileage(event.target.value)}
                  className="h-12 min-h-11 text-base dark:bg-input/30"
                  placeholder="e.g. 15298"
                  aria-invalid={!!errors.endMileage}
                  aria-describedby="logoff-end-mileage-hint"
                />
                <FieldError message={errors.endMileage} />
              </div>
            ) : null}

            {needsExplanation ? (
              <div className="space-y-3 rounded-xl border border-bb-warning bg-bb-warning-light px-4 py-4 dark:bg-bb-warning/20">
                <p className="text-base font-semibold text-bb-warning">
                  {`This is a change of ${change} miles over one shift. A reason is required.`}
                </p>
                <div className="space-y-2">
                  <Label
                    htmlFor="logoff-mileage-explanation"
                    className="text-base font-semibold text-bb-gray-900 dark:text-bb-gray-100"
                  >
                    Reason for the mileage
                  </Label>
                  <Textarea
                    id="logoff-mileage-explanation"
                    value={mileageExplanation}
                    onChange={(event) =>
                      setMileageExplanation(event.target.value)
                    }
                    aria-invalid={!!errors.mileageExplanation}
                    className="min-h-20 text-base dark:bg-input/30"
                    placeholder="e.g. Long distance transfer"
                  />
                  <FieldError message={errors.mileageExplanation} />
                </div>
              </div>
            ) : null}

            {hasBike ? (
              <div className="flex items-center justify-between gap-4 rounded-xl bg-bb-white px-4 py-4 ring-1 ring-bb-gray-200 dark:bg-card dark:ring-bb-gray-700">
                <div className="space-y-1">
                  <Label
                    htmlFor="logoff-bike-location"
                    className="text-base font-semibold text-bb-gray-900 dark:text-bb-gray-100"
                  >
                    Bike location
                  </Label>
                  <p className="text-base text-bb-gray-600 dark:text-bb-gray-300">
                    {bikeLocationLabel(keptAtHome)}
                  </p>
                </div>
                <Switch
                  id="logoff-bike-location"
                  checked={keptAtHome}
                  onCheckedChange={setKeptAtHome}
                />
              </div>
            ) : null}

            <div className="space-y-2">
              <Label
                htmlFor="logoff-faults"
                className="text-base font-semibold text-bb-gray-900 dark:text-bb-gray-100"
              >
                Faults{" "}
                <span className="font-normal text-bb-gray-500">(optional)</span>
              </Label>
              <p className="text-base text-bb-gray-600 dark:text-bb-gray-300">
                Leave blank if there is nothing to note.
              </p>
              <Textarea
                id="logoff-faults"
                value={faults}
                onChange={(event) => setFaults(event.target.value)}
                className="min-h-20 text-base dark:bg-input/30"
                placeholder="e.g. Rear brake feels soft"
              />
            </div>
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
                disabled={!canSubmit}
                aria-describedby={summaryId}
                onClick={handleSubmit}
              >
                Log off
              </Button>
              <Button
                type="button"
                variant="outline"
                className="h-14 min-h-14 w-full rounded-bb-button text-base font-semibold sm:w-auto sm:px-6"
                onClick={handleClose}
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

export type { LogoffShiftDrawerProps, LogoffShiftResult, LogoffShiftSummary };
