import {
  ArrowLeft,
  CalendarCheck,
  FileText,
  Package,
  Phone,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { z } from "zod";
import { AllocateJobForm } from "~/components/allocate-job-form";
import { BereavementBadge } from "~/components/bereavement-badge";
import { EstimatedTime } from "~/components/estimated-time";
import { FieldError } from "~/components/field-error";
import { JobEditHistory } from "~/components/job-edit-history";
import { JobLegsPanel } from "~/components/job-legs-panel";
import { JobStatusStepper } from "~/components/job-status-stepper";
import { JobTypeLabel } from "~/components/job-type-label";
import { MotherContactReminder } from "~/components/mother-contact-reminder";
import { RelayJobForm } from "~/components/relay-job-form";
import { RotaBadge } from "~/components/rota-badge";
import { SearchableSelectField } from "~/components/searchable-select-field";
import { Badge } from "~/components/ui/badge";
import { Button, buttonVariants } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Textarea } from "~/components/ui/textarea";
import { What3wordsAddress } from "~/components/what3words-address";
import { useAuth } from "~/lib/auth";
import {
  type CancellationReasonOption,
  cancellationReasonNeedsNote,
  fetchCancellationReasons,
  NO_CANCELLATION_REASONS_MESSAGE,
  selectableCancellationReasons,
} from "~/lib/cancellation-reasons";
import { canManageJobs } from "~/lib/capabilities";
import { jobEditPath, placeSubtitle, placeTitle } from "~/lib/job-edit";
import { jobStatusBadgeClass } from "~/lib/job-status-style";
import {
  allowedActionsForJob,
  type CancelJobPayload,
  type CollectJobPayload,
  cancelJob,
  collectionRecordText,
  combineDayAndTime,
  type DeliverJobPayload,
  type DeliveryJob,
  defaultDateTimeLocalValue,
  defaultTimeValue,
  deliveryRecordText,
  displayJobReference,
  fetchJobById,
  fetchJobEdits,
  formatEstimatedTime,
  formatJobCreatedAt,
  formatJobDay,
  formatScheduledCollection,
  fromDateTimeLocalValue,
  getJobDate,
  isAfterToday,
  isMilkJob,
  isRelayJob,
  isStaleJobError,
  type JobEdit,
  type JobMother,
  jobErrorMessage,
  needsMotherContact,
  performJobAction,
  relayJob,
  scheduleJobCollection,
  upcomingCollectionAt,
  updateDeliveryJob,
  waitingForLegMessage,
} from "~/lib/jobs";
import { addressWithPostcode } from "~/lib/postcode";
import {
  fetchServiceAreas,
  type ServiceAreaOption,
  serviceAreaLabel,
} from "~/lib/service-areas";
import {
  type ActiveShift,
  fetchActiveShifts,
  fetchVolunteers,
  type RiderOption,
} from "~/lib/shifts";
import { cn } from "~/lib/utils";
import { fieldErrors, formatUkPhoneDisplay } from "~/lib/validation";

type Validation<TPayload> =
  | { payload: TPayload }
  | { errors: Record<string, string> };

import type { Route } from "./+types/jobs.$jobId";

const collectSchema = z.object({
  contentsConfirmed: z.enum(["yes", "no"], {
    message: "Confirm whether the contents match the job",
  }),
  receiptNumber: z.string().trim().min(1, "Enter a job number"),
  tagNumber: z.string().trim(),
  collectedAt: z.string().trim().min(1, "Enter a collection time"),
});

const deliverSchema = z
  .object({
    recipient: z.string().trim(),
    noRecipient: z.boolean(),
    deliveredAt: z.string().trim().min(1, "Enter a delivery time"),
  })
  .superRefine((value, ctx) => {
    // The recipient is only required when someone did receive the delivery.
    if (!value.noRecipient && value.recipient.length === 0) {
      ctx.addIssue({
        code: "custom",
        path: ["recipient"],
        message: "Enter the recipient",
      });
    }
  });

/** A `tel:` target without the spaces, brackets and hyphens people type. */
function telHref(phone: string): string {
  return `tel:${phone.replace(/[\s()-]/g, "")}`;
}

/**
 * The mother's name with each number as a tap-to-call link. Only rendered when
 * the API sent it, which it does for roles that can create jobs.
 */
function MotherContact({ mother }: { mother: JobMother }) {
  const phones = [mother.phone, mother.secondaryPhone].filter(
    (phone): phone is string => typeof phone === "string" && phone !== "",
  );

  return (
    <section
      aria-label="Mother's contact"
      className="space-y-2 text-sm text-bb-gray-600 dark:text-bb-gray-300"
    >
      <p>
        <span className="font-medium text-bb-gray-900 dark:text-bb-gray-100">
          Mother:
        </span>{" "}
        {mother.name}
      </p>
      <div className="flex flex-wrap gap-2">
        {phones.map((phone, index) => (
          <a
            key={phone}
            href={telHref(phone)}
            aria-label={`Call ${mother.name}${index > 0 ? " on second number" : ""}: ${formatUkPhoneDisplay(phone)}`}
            className={cn(
              buttonVariants({ variant: "outline", size: "sm" }),
              "h-9 gap-1.5 px-3",
            )}
          >
            <Phone className="size-4" aria-hidden="true" />
            {formatUkPhoneDisplay(phone)}
          </a>
        ))}
      </div>
    </section>
  );
}

/** "Collection arranged for Sat 29 Aug, 14:30", with an icon, once a time is set. */
function ArrangedCollection({ scheduledAt }: { scheduledAt: string }) {
  const label = formatScheduledCollection(scheduledAt);
  if (!label) {
    return null;
  }

  return (
    <p
      role="status"
      className="flex items-center gap-2 rounded-bb-card bg-bb-white px-4 py-3 text-base font-semibold text-bb-gray-900 ring-1 ring-bb-gray-200 dark:bg-card dark:text-bb-gray-100 dark:ring-bb-gray-700"
    >
      <CalendarCheck className="size-5 shrink-0" aria-hidden="true" />
      Collection arranged for {label}
    </p>
  );
}

function EditLink({ to, children }: { to: string; children: string }) {
  return (
    <Link
      to={to}
      className="text-base font-semibold text-bb-cta underline-offset-2 hover:underline dark:text-primary"
    >
      {children}
    </Link>
  );
}

function PlaceBlock({ location }: { location: DeliveryJob["collection"] }) {
  const title = placeTitle(location.address);
  const subtitle = placeSubtitle(location.address, location.postcode);
  const groupName = location.bloodBikeGroup?.name?.trim() || null;
  const words = location.what3words?.trim() || null;
  const heading =
    title || addressWithPostcode(location.address, location.postcode);
  const hideTitle = words !== null && heading === `///${words}`;

  return (
    <div className="space-y-1">
      {hideTitle ? null : (
        <p className="text-lg font-bold text-bb-gray-900 dark:text-bb-gray-100">
          {heading}
        </p>
      )}
      {words ? <What3wordsAddress words={words} /> : null}
      {subtitle ? (
        <p className="text-base text-bb-gray-600 dark:text-bb-gray-300">
          {subtitle}
        </p>
      ) : null}
      {groupName ? (
        <p className="text-base text-bb-gray-600 dark:text-bb-gray-300">
          Handover with {groupName}
        </p>
      ) : null}
    </div>
  );
}

function DetailRow({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid gap-1 sm:grid-cols-[10rem_1fr] sm:gap-4">
      <dt className="text-base text-bb-gray-500 dark:text-bb-gray-400">
        {label}
      </dt>
      <dd className="text-lg font-semibold text-bb-gray-900 dark:text-bb-gray-100">
        {children}
      </dd>
    </div>
  );
}

/**
 * Time of a collection/delivery. With a `jobDate` (normal job) only the time is
 * editable and the day is fixed; without one (relay jobs) the controller picks
 * both the date and the time.
 */
function RecordedAtField({
  id,
  label,
  jobDate,
  value,
  onChange,
  error,
}: {
  id: string;
  label: string;
  jobDate: string | null;
  value: string;
  onChange: (value: string) => void;
  error?: string;
}) {
  const dayLabel = formatJobDay(jobDate);

  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type={jobDate ? "time" : "datetime-local"}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-describedby={jobDate && dayLabel ? `${id}-day` : undefined}
      />
      {jobDate && dayLabel ? (
        <p
          id={`${id}-day`}
          className="text-sm text-bb-gray-500 dark:text-bb-gray-400"
        >
          On {dayLabel} (the job's day)
        </p>
      ) : null}
      <FieldError message={error} />
    </div>
  );
}

/** Initial value for a RecordedAtField: now, as a time or a date-time. */
function defaultRecordedAt(jobDate: string | null) {
  return jobDate ? defaultTimeValue() : defaultDateTimeLocalValue();
}

/** ISO timestamp to send for a RecordedAtField value. */
function recordedAtToIso(jobDate: string | null, value: string) {
  return jobDate
    ? combineDayAndTime(jobDate, value)
    : fromDateTimeLocalValue(value);
}

type CollectValues = {
  contentsConfirmed: string | null;
  receiptNumber: string;
  tagNumber: string;
  collectedAt: string;
};

/** The existing collection rules, run on the form's values. */
function validateCollect(
  values: CollectValues,
  jobDate: string | null,
  milk: boolean,
): Validation<CollectJobPayload> {
  const parsed = collectSchema.safeParse({
    contentsConfirmed: values.contentsConfirmed ?? "",
    receiptNumber: values.receiptNumber,
    tagNumber: values.tagNumber,
    collectedAt: values.collectedAt,
  });
  if (!parsed.success) {
    return { errors: fieldErrors(parsed) };
  }

  if (milk && parsed.data.tagNumber.length === 0) {
    return { errors: { tagNumber: "Enter the tag number" } };
  }

  const collectedIso = recordedAtToIso(jobDate, parsed.data.collectedAt);
  if (!collectedIso) {
    return { errors: { collectedAt: "Enter a valid collection time" } };
  }

  const payload: CollectJobPayload = {
    contentsConfirmed: parsed.data.contentsConfirmed === "yes",
    receiptNumber: parsed.data.receiptNumber,
    collectedAt: collectedIso,
  };
  if (milk) {
    payload.tagNumber = parsed.data.tagNumber;
  }

  return { payload };
}

function withoutError(errors: Record<string, string>, field: string) {
  const { [field]: _removed, ...rest } = errors;
  return rest;
}

/**
 * Records the collection when the controller presses Record collection (or
 * Enter, which activates that button). `onSubmit` must reject when the API
 * refuses; the error then shows under the form and the values stay.
 */
function CollectJobForm({
  jobDate,
  isMilk,
  initialTagNumber,
  isSubmitting,
  onSubmit,
}: {
  jobDate: string | null;
  isMilk: boolean;
  /** Prefill when a prior relay leg already stored the request tag. */
  initialTagNumber?: string | null;
  isSubmitting: boolean;
  onSubmit: (payload: CollectJobPayload) => Promise<void>;
}) {
  const [values, setValues] = useState<CollectValues>(() => ({
    contentsConfirmed: null,
    receiptNumber: "",
    tagNumber: initialTagNumber?.trim() ?? "",
    collectedAt: defaultRecordedAt(jobDate),
  }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  function change(next: CollectValues, field: keyof CollectValues) {
    setErrors((current) => withoutError(current, field));
    setFormError(null);
    setValues(next);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const result = validateCollect(values, jobDate, isMilk);
    if ("errors" in result) {
      setErrors(result.errors);
      return;
    }

    setErrors({});
    try {
      await onSubmit(result.payload);
    } catch (caught: unknown) {
      setFormError(
        jobErrorMessage(caught, "Unable to record this collection."),
      );
    }
  }

  return (
    <form noValidate className="space-y-4" onSubmit={handleSubmit}>
      <SearchableSelectField
        id="contents-confirmed"
        label="Contents confirmed"
        value={values.contentsConfirmed}
        onChange={(next) =>
          change({ ...values, contentsConfirmed: next }, "contentsConfirmed")
        }
        options={[
          { value: "yes", label: "Yes" },
          { value: "no", label: "No" },
        ]}
        placeholder="Select yes or no…"
        error={errors.contentsConfirmed}
      />

      <div className="space-y-2">
        <Label htmlFor="job-number">Job number</Label>
        <Input
          id="job-number"
          value={values.receiptNumber}
          onChange={(event) =>
            change(
              { ...values, receiptNumber: event.target.value },
              "receiptNumber",
            )
          }
        />
        <FieldError message={errors.receiptNumber} />
      </div>

      {isMilk ? (
        <div className="space-y-2">
          <Label htmlFor="tag-number">Tag number</Label>
          <Input
            id="tag-number"
            value={values.tagNumber}
            onChange={(event) =>
              change({ ...values, tagNumber: event.target.value }, "tagNumber")
            }
          />
          <FieldError message={errors.tagNumber} />
        </div>
      ) : null}

      <RecordedAtField
        id="collected-at"
        label="Collection time"
        jobDate={jobDate}
        value={values.collectedAt}
        onChange={(next) =>
          change({ ...values, collectedAt: next }, "collectedAt")
        }
        error={errors.collectedAt}
      />

      <Button type="submit" disabled={isSubmitting}>
        Record collection
      </Button>
      {formError ? (
        <p role="alert" className="text-sm font-medium text-bb-error">
          {formError}
        </p>
      ) : null}
    </form>
  );
}

type DeliverValues = {
  recipient: string;
  noRecipient: boolean;
  deliveredAt: string;
};

/** The existing delivery rules, run on the form's values. */
function validateDeliver(
  values: DeliverValues,
  jobDate: string | null,
): Validation<DeliverJobPayload> {
  const parsed = deliverSchema.safeParse(values);
  if (!parsed.success) {
    return { errors: fieldErrors(parsed) };
  }

  const deliveredIso = recordedAtToIso(jobDate, parsed.data.deliveredAt);
  if (!deliveredIso) {
    return { errors: { deliveredAt: "Enter a valid delivery time" } };
  }

  return {
    payload: parsed.data.noRecipient
      ? { noRecipient: true, deliveredAt: deliveredIso }
      : {
          recipient: parsed.data.recipient,
          noRecipient: false,
          deliveredAt: deliveredIso,
        },
  };
}

/** Records the delivery when the controller presses Record delivery. */
function DeliverJobForm({
  jobDate,
  isSubmitting,
  onSubmit,
}: {
  jobDate: string | null;
  isSubmitting: boolean;
  onSubmit: (payload: DeliverJobPayload) => Promise<void>;
}) {
  const [values, setValues] = useState<DeliverValues>(() => ({
    recipient: "",
    noRecipient: false,
    deliveredAt: defaultRecordedAt(jobDate),
  }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  function change(next: DeliverValues, field: keyof DeliverValues) {
    setErrors((current) => withoutError(current, field));
    setFormError(null);
    setValues(next);
  }

  function handleNoRecipientChange(checked: boolean) {
    // Ticking the box says nobody received it, so a typed recipient goes.
    change(
      {
        ...values,
        noRecipient: checked,
        recipient: checked ? "" : values.recipient,
      },
      "noRecipient",
    );
    if (checked) {
      setErrors((current) => withoutError(current, "recipient"));
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const result = validateDeliver(values, jobDate);
    if ("errors" in result) {
      setErrors(result.errors);
      return;
    }

    setErrors({});
    try {
      await onSubmit(result.payload);
    } catch (caught: unknown) {
      setFormError(jobErrorMessage(caught, "Unable to record this delivery."));
    }
  }

  return (
    <form noValidate className="space-y-4" onSubmit={handleSubmit}>
      <div className="space-y-2">
        <Label htmlFor="recipient">Recipient</Label>
        <Input
          id="recipient"
          value={values.recipient}
          disabled={values.noRecipient}
          onChange={(event) =>
            change({ ...values, recipient: event.target.value }, "recipient")
          }
        />
        <FieldError message={errors.recipient} />
        <label
          htmlFor="no-recipient"
          className="flex min-h-11 items-center gap-3 rounded-xl px-1 text-base font-medium text-bb-gray-900 dark:text-bb-gray-100"
        >
          <input
            id="no-recipient"
            type="checkbox"
            className="size-5 shrink-0 rounded border-bb-gray-300 accent-bb-cta"
            checked={values.noRecipient}
            onChange={(event) => handleNoRecipientChange(event.target.checked)}
          />
          No person or recipient
        </label>
      </div>

      <RecordedAtField
        id="delivered-at"
        label="Delivery time"
        jobDate={jobDate}
        value={values.deliveredAt}
        onChange={(next) =>
          change({ ...values, deliveredAt: next }, "deliveredAt")
        }
        error={errors.deliveredAt}
      />

      <Button type="submit" disabled={isSubmitting}>
        Record delivery
      </Button>
      {formError ? (
        <p role="alert" className="text-sm font-medium text-bb-error">
          {formError}
        </p>
      ) : null}
    </form>
  );
}

const CANCEL_NOTE_MAX = 2000;

function CancelJobForm({
  jobReference,
  isSubmitting,
  onSubmit,
}: {
  jobReference: string;
  isSubmitting: boolean;
  onSubmit: (payload: CancelJobPayload) => Promise<void>;
}) {
  const [reasons, setReasons] = useState<CancellationReasonOption[] | null>(
    null,
  );
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reasonId, setReasonId] = useState("");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<{ reasonId?: string; note?: string }>(
    {},
  );
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void fetchCancellationReasons()
      .then((entries) => {
        if (!cancelled) {
          setReasons(selectableCancellationReasons(entries));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLoadError("Unable to load the cancellation reasons.");
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const chosen = reasons?.find((reason) => reason.id === reasonId);
  const noteRequired = cancellationReasonNeedsNote(chosen?.name);

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = note.trim();
    const next: { reasonId?: string; note?: string } = {};
    if (!chosen) {
      next.reasonId = "Choose a reason for cancelling the job.";
    }
    if (noteRequired && trimmed === "") {
      next.note = "Explain why the job was cancelled.";
    } else if (trimmed.length > CANCEL_NOTE_MAX) {
      next.note = `Keep the note to ${CANCEL_NOTE_MAX} characters or fewer.`;
    }

    setErrors(next);
    setConfirming(Object.keys(next).length === 0);
  }

  async function confirmCancel() {
    const trimmed = note.trim();
    await onSubmit({
      reasonId,
      ...(trimmed === "" ? {} : { note: trimmed }),
    });
    setConfirming(false);
  }

  return (
    <form noValidate className="space-y-4" onSubmit={handleSubmit}>
      {loadError ? (
        <p role="alert" className="text-sm font-medium text-bb-error">
          {loadError}
        </p>
      ) : null}
      <SearchableSelectField
        id="cancel-reason"
        label="Reason"
        value={reasonId}
        onChange={(next) => {
          setReasonId(next ?? "");
          setErrors((current) => ({ ...current, reasonId: undefined }));
          setConfirming(false);
        }}
        options={(reasons ?? []).map((reason) => ({
          value: reason.id,
          label: reason.name,
        }))}
        placeholder={reasons === null ? "Loading…" : "Choose a reason…"}
        emptyMessage={NO_CANCELLATION_REASONS_MESSAGE}
        error={errors.reasonId}
      />
      <div className="space-y-2">
        <Label htmlFor="cancel-note">
          {noteRequired ? "Note" : "Note (optional)"}
        </Label>
        <Textarea
          id="cancel-note"
          value={note}
          onChange={(event) => {
            setNote(event.target.value);
            setErrors((current) => ({ ...current, note: undefined }));
            setConfirming(false);
          }}
          aria-invalid={!!errors.note}
          rows={3}
        />
        <FieldError message={errors.note} />
      </div>
      {confirming && chosen ? (
        <div
          role="alertdialog"
          aria-labelledby="cancel-confirm-title"
          aria-describedby="cancel-confirm-body"
          className="rounded-bb-card bg-bb-warning-light p-4 ring-1 ring-bb-warning dark:bg-bb-warning/20"
        >
          <p
            id="cancel-confirm-title"
            className="text-base font-semibold text-bb-gray-900 dark:text-bb-gray-100"
          >
            Cancel {jobReference}?
          </p>
          <p
            id="cancel-confirm-body"
            className="mt-1 text-base text-bb-gray-700 dark:text-bb-gray-200"
          >
            The job will be recorded as cancelled: {chosen.name}. This cannot be
            undone.
          </p>
          <div className="mt-3 flex flex-wrap gap-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirming(false)}
            >
              Keep job
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={isSubmitting}
              onClick={() => void confirmCancel()}
            >
              {isSubmitting ? "Cancelling…" : "Yes, cancel job"}
            </Button>
          </div>
        </div>
      ) : (
        <Button
          type="submit"
          variant="destructive"
          disabled={isSubmitting || reasons === null}
        >
          Cancel job
        </Button>
      )}
    </form>
  );
}

export function meta({ params }: Route.MetaArgs) {
  return [{ title: `Job ${params.jobId} — Plasma Controller` }];
}

function PlannedRiderEditor({
  job,
  onSaved,
}: {
  job: DeliveryJob;
  onSaved: (job: DeliveryJob) => void;
}) {
  const [riders, setRiders] = useState<RiderOption[] | null>(null);
  const [riderId, setRiderId] = useState<string | null>(
    job.plannedRider?.id ?? null,
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void fetchVolunteers()
      .then((entries) => {
        if (!cancelled) {
          setRiders(entries);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError("Unable to load riders.");
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!job.revision) {
      setError("Reload this job before saving.");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      onSaved(
        await updateDeliveryJob(job.id, {
          revision: job.revision,
          plannedRiderId: riderId,
        }),
      );
    } catch (caught: unknown) {
      setError(jobErrorMessage(caught, "Unable to update the assigned rider."));
    } finally {
      setSaving(false);
    }
  }

  const options = [...(riders ?? [])];
  if (
    job.plannedRider &&
    !options.some((rider) => rider.id === job.plannedRider?.id)
  ) {
    options.unshift({
      id: job.plannedRider.id,
      name: job.plannedRider.name,
      areas: [],
    });
  }

  return (
    <form className="space-y-4" onSubmit={(event) => void handleSubmit(event)}>
      <p className="text-base text-bb-gray-600 dark:text-bb-gray-300">
        This collection is on a later day, so it stays unallocated until that
        rider logs on.
      </p>
      <SearchableSelectField
        id="planned-rider"
        label="Assigned rider (optional)"
        value={riderId}
        onChange={setRiderId}
        options={options.map((rider) => ({
          value: rider.id,
          label: rider.name,
        }))}
        placeholder={riders === null ? "Loading…" : "No rider assigned"}
        changeLabel="Clear"
        error={error ?? undefined}
      />
      <Button type="submit" disabled={saving}>
        {saving ? "Saving…" : "Save rider"}
      </Button>
    </form>
  );
}

export default function JobDetailPage() {
  const { jobId = "" } = useParams();
  const { status, activeRole } = useAuth();
  const canManage = canManageJobs(activeRole);

  const [job, setJob] = useState<DeliveryJob | null>(null);
  const [shifts, setShifts] = useState<ActiveShift[]>([]);
  const [edits, setEdits] = useState<JobEdit[]>([]);
  const [serviceAreas, setServiceAreas] = useState<ServiceAreaOption[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  // The job the page is on now, so a slow request for a job the user has left
  // cannot overwrite the one on screen.
  const currentJobIdRef = useRef(jobId);
  currentJobIdRef.current = jobId;

  const load = useCallback(async () => {
    const [nextJob, nextShifts, nextEdits, areas] = await Promise.all([
      fetchJobById(jobId),
      fetchActiveShifts(),
      fetchJobEdits(jobId).catch(() => [] as JobEdit[]),
      fetchServiceAreas().catch(() => [] as ServiceAreaOption[]),
    ]);
    setJob(nextJob);
    setShifts(nextShifts);
    setEdits(nextEdits);
    setServiceAreas(areas);
  }, [jobId]);

  useEffect(() => {
    if (status !== "authenticated") {
      return;
    }

    let cancelled = false;
    setIsLoading(true);
    setError(null);
    void load()
      .catch((caught: unknown) => {
        if (!cancelled) {
          setError(jobErrorMessage(caught, "Unable to load job."));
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
  }, [load, status]);

  async function runAction(action: () => Promise<DeliveryJob>) {
    setActionError(null);
    setIsSubmitting(true);
    try {
      const updated = await action();
      setJob(updated);
    } catch (caught: unknown) {
      setActionError(jobErrorMessage(caught, "Unable to update this job."));
    } finally {
      setIsSubmitting(false);
    }
  }

  /** Re-read who is on shift (keeping the old list if that fails), so a rider who has since logged off is not offered again. */
  async function refreshShifts() {
    try {
      setShifts(await fetchActiveShifts());
    } catch {
      // Keep the list we have.
    }
  }

  /**
   * The API said our copy of the job is stale (someone else allocated or
   * collected it, or it is gone): read it again once. Never retries the action,
   * so it cannot loop. If the job can no longer be allocated the field below
   * disappears, so say why at page level instead. A failed read changes nothing.
   * `action` is the one that failed: the job is "still fine" if it allows it.
   */
  async function reloadJob(
    requestedJobId: string,
    message: string,
    action: "allocate" | "collect" | "deliver",
  ) {
    try {
      const fresh = await fetchJobById(requestedJobId);
      if (currentJobIdRef.current !== requestedJobId) {
        return;
      }

      setJob(fresh);
      if (
        message &&
        (!fresh || !allowedActionsForJob(fresh).includes(action))
      ) {
        setActionError(message);
      }
    } catch {
      // Keep what is on screen.
    }
  }

  /** Unlike runAction, rejects on failure: the allocate field shows the error itself. */
  async function allocateRider(shiftId: string) {
    if (!job) {
      return;
    }

    const requestedJobId = job.id;
    setActionError(null);
    setIsSubmitting(true);
    try {
      const updated = await performJobAction(requestedJobId, "allocate", {
        shiftId,
      });
      if (currentJobIdRef.current === requestedJobId) {
        setJob(updated);
      }
    } catch (caught: unknown) {
      void refreshShifts();
      if (isStaleJobError(caught)) {
        void reloadJob(requestedJobId, jobErrorMessage(caught, ""), "allocate");
      }
      throw caught;
    } finally {
      setIsSubmitting(false);
    }

    void refreshShifts();
  }

  /**
   * Records a collection or delivery. Like allocateRider it rejects on failure
   * (the form shows the error under itself and keeps its values) and, when the
   * API says the page's copy of the job is stale, reads the job once. It never
   * retries the action.
   */
  async function recordJobAction(
    action: "collect" | "deliver",
    payload: CollectJobPayload | DeliverJobPayload,
  ) {
    if (!job) {
      return;
    }

    const requestedJobId = job.id;
    setActionError(null);
    setIsSubmitting(true);
    try {
      const updated = await performJobAction(requestedJobId, action, payload);
      if (currentJobIdRef.current === requestedJobId) {
        setJob(updated);
      }
    } catch (caught: unknown) {
      if (isStaleJobError(caught)) {
        void reloadJob(requestedJobId, jobErrorMessage(caught, ""), action);
      }
      throw caught;
    } finally {
      setIsSubmitting(false);
    }
  }

  if (isLoading) {
    return (
      <p className="py-12 text-center text-base text-bb-gray-500 dark:text-bb-gray-400">
        Loading job…
      </p>
    );
  }

  if (error) {
    return (
      <p
        role="alert"
        className="py-12 text-center text-base font-medium text-bb-error"
      >
        {error}
      </p>
    );
  }

  if (!job) {
    return (
      <div className="mx-auto max-w-3xl space-y-4 text-center">
        <p className="text-base text-bb-gray-500 dark:text-bb-gray-400">
          Job not found.
        </p>
        <Button render={<Link to="/jobs" />} nativeButton={false}>
          Back to jobs
        </Button>
      </div>
    );
  }

  const allowed = allowedActionsForJob(job);
  const allocateHeading =
    job.status === "Allocated" ? "Change rider" : "Assign a rider";
  const waitingForLeg = waitingForLegMessage(job);
  const reference = displayJobReference(job);
  const createdLabel = formatJobCreatedAt(job.createdAt);
  const fixedJobDate = isRelayJob(job) ? null : getJobDate(job);
  const showMotherReminder = canManage && needsMotherContact(job);
  const arrangedAt = upcomingCollectionAt(job);
  const showAllocate = canManage && allowed.includes("allocate");
  const showCollect = canManage && allowed.includes("collect");
  const showDeliver = canManage && allowed.includes("deliver");
  const showRelay = canManage && allowed.includes("relay");
  const showCancel = canManage && allowed.includes("cancel");
  let nextActionKey: "collect" | "deliver" | "allocate" | null = null;
  if (showCollect) {
    nextActionKey = "collect";
  }
  if (!showCollect && showDeliver) {
    nextActionKey = "deliver";
  }
  if (!showCollect && !showDeliver && showAllocate) {
    nextActionKey = "allocate";
  }

  function actionSectionClass(isNext: boolean) {
    if (isNext) {
      return "rounded-bb-card border-t-4 border-bb-navy bg-bb-white p-5 ring-1 ring-bb-gray-200 dark:border-bb-navy-light dark:bg-card dark:ring-bb-gray-700";
    }

    return "rounded-bb-card bg-bb-white p-5 ring-1 ring-bb-gray-200 dark:bg-card dark:ring-bb-gray-700";
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <Link
          to="/jobs"
          className="inline-flex items-center gap-2 text-base font-semibold text-bb-cta hover:underline dark:text-primary"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Back to jobs
        </Link>
      </div>

      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-mono text-[1.75rem] font-extrabold text-bb-gray-900 dark:text-bb-gray-100">
            {reference}
          </h1>
          {createdLabel ? (
            <p className="mt-1 text-base text-bb-gray-500 dark:text-bb-gray-400">
              Created {createdLabel}
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {canManage ? (
            <Link
              to={jobEditPath(job.id)}
              className="inline-flex min-h-11 items-center rounded-lg border border-bb-gray-300 bg-bb-white px-4 text-base font-semibold text-bb-gray-900 hover:bg-bb-gray-50 dark:border-bb-gray-600 dark:bg-card dark:text-bb-gray-100 dark:hover:bg-muted/50"
            >
              Edit job
            </Link>
          ) : null}
          <Badge className={cn("shrink-0", jobStatusBadgeClass(job.status))}>
            {job.status}
          </Badge>
        </div>
      </header>

      <JobStatusStepper job={job} />

      {showMotherReminder ? (
        <MotherContactReminder
          onSave={async (scheduledCollectionAt) => {
            setJob(await scheduleJobCollection(job.id, scheduledCollectionAt));
          }}
        >
          {job.mother ? <MotherContact mother={job.mother} /> : null}
        </MotherContactReminder>
      ) : arrangedAt ? (
        <ArrangedCollection scheduledAt={arrangedAt} />
      ) : null}

      {actionError ? (
        <p role="alert" className="text-base font-medium text-bb-error">
          {actionError}
        </p>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(18rem,1fr)]">
        <div className="space-y-6">
          <section className="rounded-bb-card bg-bb-white p-5 ring-1 ring-bb-gray-200 dark:bg-card dark:ring-bb-gray-700">
            <h2 className="mb-4 text-xl font-bold text-bb-gray-900 dark:text-bb-gray-100">
              Journey
            </h2>
            <div className="space-y-6">
              <div className="space-y-2">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-base text-bb-gray-500 dark:text-bb-gray-400">
                    Collect from
                  </p>
                  {canManage ? (
                    <EditLink to={jobEditPath(job.id, "collection")}>
                      Edit collection
                    </EditLink>
                  ) : null}
                </div>
                <PlaceBlock location={job.collection} />
                {job.plannedRider && !job.allocatedRider ? (
                  <p className="text-base text-bb-gray-700 dark:text-bb-gray-200">
                    Assigned to {job.plannedRider.name}
                  </p>
                ) : null}
                <RotaBadge job={job} className="self-start" />
                <EstimatedTime
                  label="Estimated collection"
                  estimatedAt={job.estimatedCollectionAt}
                />
                {job.collection.notes ? (
                  <p className="flex gap-2 rounded-xl bg-bb-gray-50 px-3 py-3 text-base text-bb-gray-700 dark:bg-muted/40 dark:text-bb-gray-200">
                    <FileText
                      className="mt-0.5 size-5 shrink-0"
                      aria-hidden="true"
                    />
                    <span>{job.collection.notes}</span>
                  </p>
                ) : null}
                {job.collectionRecord ? (
                  <p role="status" className="text-base text-bb-gray-600">
                    {collectionRecordText({
                      ...job.collectionRecord,
                      tagNumber:
                        job.collectionRecord.tagNumber ?? job.tagNumber,
                    })}
                  </p>
                ) : null}
              </div>

              <div className="space-y-2 border-t border-bb-gray-100 pt-6 dark:border-bb-gray-700">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-base text-bb-gray-500 dark:text-bb-gray-400">
                    Deliver to
                  </p>
                  {canManage ? (
                    <EditLink to={jobEditPath(job.id, "delivery")}>
                      Edit delivery
                    </EditLink>
                  ) : null}
                </div>
                <PlaceBlock location={job.delivery} />
                <EstimatedTime
                  label="Estimated delivery"
                  estimatedAt={job.estimatedDeliveryAt}
                />
                {job.delivery.notes ? (
                  <p className="flex gap-2 rounded-xl bg-bb-gray-50 px-3 py-3 text-base text-bb-gray-700 dark:bg-muted/40 dark:text-bb-gray-200">
                    <FileText
                      className="mt-0.5 size-5 shrink-0"
                      aria-hidden="true"
                    />
                    <span>{job.delivery.notes}</span>
                  </p>
                ) : null}
                {job.deliveryRecord ? (
                  <p role="status" className="text-base text-bb-gray-600">
                    {deliveryRecordText(job.deliveryRecord)}
                  </p>
                ) : null}
              </div>
            </div>
          </section>

          <section className="rounded-bb-card bg-bb-white p-5 ring-1 ring-bb-gray-200 dark:bg-card dark:ring-bb-gray-700">
            <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-xl font-bold text-bb-gray-900 dark:text-bb-gray-100">
                Job details
              </h2>
              {canManage ? (
                <EditLink to={jobEditPath(job.id, "details")}>
                  Edit job details
                </EditLink>
              ) : null}
            </div>
            <div className="mb-4 space-y-2">
              <JobTypeLabel job={job} />
              <BereavementBadge job={job} />
            </div>
            <dl className="space-y-4">
              <DetailRow label="Contents">
                <span>
                  {job.contents}
                  {job.otherContents?.trim() ? (
                    <span className="block">{job.otherContents.trim()}</span>
                  ) : null}
                </span>
              </DetailRow>
              <DetailRow label="Rider">
                {job.allocatedRider?.name ?? "Not assigned"}
              </DetailRow>
              <DetailRow label="Caller">
                <span>
                  {job.sender.name}
                  {job.sender.organisation
                    ? `, ${job.sender.organisation}`
                    : ""}
                  {job.sender.phone ? (
                    <>
                      {", "}
                      <a
                        href={telHref(job.sender.phone)}
                        className="font-semibold text-bb-cta underline dark:text-primary"
                      >
                        {formatUkPhoneDisplay(job.sender.phone)}
                      </a>
                    </>
                  ) : null}
                </span>
              </DetailRow>
              <DetailRow label="Service areas">
                {job.serviceAreas
                  .map((code) => serviceAreaLabel(code, serviceAreas))
                  .join(", ") || "—"}
              </DetailRow>
              <DetailRow label="Est. collection">
                {formatEstimatedTime(job.estimatedCollectionAt) || "—"}
              </DetailRow>
              <DetailRow label="Est. delivery">
                {formatEstimatedTime(job.estimatedDeliveryAt) || "—"}
              </DetailRow>
            </dl>
            {waitingForLeg ? (
              <p className="mt-4 text-base font-medium text-bb-gray-700 dark:text-bb-gray-200">
                {waitingForLeg}
              </p>
            ) : null}
            {job.mother && !showMotherReminder ? (
              <div className="mt-4">
                <MotherContact mother={job.mother} />
              </div>
            ) : null}
            {job.cancellation?.reason ? (
              <p className="mt-4 text-base text-bb-error">
                Cancelled: {job.cancellation.reason}
              </p>
            ) : null}
            {job.cancellation?.note ? (
              <p className="mt-1 whitespace-pre-line text-base text-bb-gray-700 dark:text-bb-gray-200">
                {job.cancellation.note}
              </p>
            ) : null}
            {job.isRelay && job.legs && job.legs.length > 0 ? (
              <div className="mt-4">
                <JobLegsPanel legs={job.legs} defaultExpanded />
              </div>
            ) : null}
          </section>

          <JobEditHistory edits={edits} />
        </div>

        <aside className="space-y-4">
          <div className="flex gap-3 rounded-bb-card bg-bb-status-active-bg px-4 py-3 text-base text-bb-status-active-text dark:bg-bb-navy-light/20 dark:text-blue-100">
            <Package className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-semibold">
                {job.contents}
                {job.otherContents?.trim()
                  ? ` — ${job.otherContents.trim()}`
                  : ""}
              </p>
              {job.allocatedRider ? (
                <p>
                  <span className="font-medium">Allocated rider:</span>{" "}
                  {job.allocatedRider.name}
                </p>
              ) : (
                <p>No rider assigned</p>
              )}
            </div>
          </div>

          {showCollect ? (
            <section
              aria-label="Record collection"
              className={actionSectionClass(nextActionKey === "collect")}
            >
              {nextActionKey === "collect" ? (
                <p className="text-xs font-bold tracking-wide text-bb-gray-500 uppercase dark:text-bb-gray-400">
                  Next action
                </p>
              ) : null}
              <h2 className="mt-1 mb-4 text-xl font-bold text-bb-gray-900 dark:text-bb-gray-100">
                Record collection
              </h2>
              <CollectJobForm
                key={job.id}
                jobDate={fixedJobDate}
                isMilk={isMilkJob(job)}
                initialTagNumber={job.tagNumber}
                isSubmitting={isSubmitting}
                onSubmit={(payload) => recordJobAction("collect", payload)}
              />
            </section>
          ) : null}

          {showDeliver ? (
            <section
              aria-label="Record delivery"
              className={actionSectionClass(nextActionKey === "deliver")}
            >
              {nextActionKey === "deliver" ? (
                <p className="text-xs font-bold tracking-wide text-bb-gray-500 uppercase dark:text-bb-gray-400">
                  Next action
                </p>
              ) : null}
              <h2 className="mt-1 mb-4 text-xl font-bold text-bb-gray-900 dark:text-bb-gray-100">
                Record delivery
              </h2>
              <DeliverJobForm
                key={job.id}
                jobDate={fixedJobDate}
                isSubmitting={isSubmitting}
                onSubmit={(payload) => recordJobAction("deliver", payload)}
              />
            </section>
          ) : null}

          {showAllocate ? (
            <section
              aria-label={allocateHeading}
              className={actionSectionClass(nextActionKey === "allocate")}
            >
              {nextActionKey === "allocate" ? (
                <p className="text-xs font-bold tracking-wide text-bb-gray-500 uppercase dark:text-bb-gray-400">
                  Next action
                </p>
              ) : null}
              <h2 className="mt-1 mb-2 text-xl font-bold text-bb-gray-900 dark:text-bb-gray-100">
                {allocateHeading}
              </h2>
              {isAfterToday(job.scheduledCollectionAt) ? (
                <PlannedRiderEditor
                  key={job.revision}
                  job={job}
                  onSaved={setJob}
                />
              ) : (
                <>
                  {nextActionKey === "allocate" ? (
                    <p className="mb-4 text-base text-bb-gray-600 dark:text-bb-gray-300">
                      Choose an eligible rider on an active shift, then confirm
                      the assignment.
                    </p>
                  ) : null}
                  <AllocateJobForm
                    shifts={
                      job.plannedRider
                        ? shifts.filter(
                            (shift) => shift.riderId === job.plannedRider?.id,
                          )
                        : shifts
                    }
                    currentShiftId={job.allocatedRider?.shiftId ?? null}
                    currentRiderName={job.allocatedRider?.name ?? null}
                    isSubmitting={isSubmitting}
                    onSubmit={allocateRider}
                    emptyMessage={
                      job.plannedRider
                        ? "The assigned rider is not logged on yet."
                        : undefined
                    }
                  />
                </>
              )}
            </section>
          ) : null}

          {showRelay ? (
            <section
              aria-label="Convert to relay"
              className="rounded-bb-card bg-bb-white p-5 ring-1 ring-bb-gray-200 dark:bg-card dark:ring-bb-gray-700"
            >
              <h2 className="mb-4 text-xl font-bold text-bb-gray-900 dark:text-bb-gray-100">
                Convert to relay
              </h2>
              <RelayJobForm
                jobDate={getJobDate(job)}
                isSubmitting={isSubmitting}
                onSubmit={(payload) =>
                  runAction(() => relayJob(job.id, payload))
                }
              />
            </section>
          ) : null}

          {showCancel ? (
            <section
              aria-label="Cancel job"
              className="rounded-bb-card bg-bb-white p-5 ring-1 ring-bb-gray-200 dark:bg-card dark:ring-bb-gray-700"
            >
              <h2 className="mb-4 text-xl font-bold text-bb-gray-900 dark:text-bb-gray-100">
                Cancel job
              </h2>
              <CancelJobForm
                jobReference={reference}
                isSubmitting={isSubmitting}
                onSubmit={(payload) =>
                  runAction(() => cancelJob(job.id, payload))
                }
              />
            </section>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
