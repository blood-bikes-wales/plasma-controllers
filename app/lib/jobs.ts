import { ApiError, apiFetch } from "~/lib/api-client";

export type PlaceLocation = {
  placeId: string;
  address: string;
  /** Google's postal code for the place; absent or null when it has none. */
  postcode?: string | null;
  latitude: number;
  longitude: number;
  what3words?: string | null;
};

/** Another blood bike group named on a journey-end handoff. */
export type BloodBikeGroupRef = {
  id: string;
  name: string;
};

/**
 * A stop on a job. `notes` belong to this job only (never to the shared place),
 * so they are kept off `PlaceLocation`, which feeds recent/most-used places.
 * `bloodBikeGroup` is a request-end handoff fact, not part of the place.
 */
export type JobLocation = PlaceLocation & {
  notes?: string | null;
  bloodBikeGroup?: BloodBikeGroupRef | null;
};

export type JobSender = {
  name: string;
  phone: string;
  organisation?: string | null;
};

export type JobStatus =
  | "New"
  | "Allocated"
  | "Collected"
  | "Delivered"
  | "Cancelled";

/**
 * The mother's own contact on a milk job (the caller is the milk bank). Personal
 * data about a member of the public: the API only sends it to roles that can
 * create jobs, so `DeliveryJob.mother` is absent for everyone else.
 */
export type JobMother = {
  name: string;
  phone: string;
  secondaryPhone?: string | null;
};

export type JobType = "standard" | "milk";

export const JOB_TYPES: readonly JobType[] = ["standard", "milk"];

/** True only for the catalog entry named Other, not names that merely contain it. */
export function isOtherContents(name: string | null | undefined): boolean {
  return (name ?? "").trim().toLowerCase() === "other";
}

/**
 * Upper limit for millilitres on one milk job (100 L). Mirrors
 * `App\Enums\JobType::MAX_MILK_MILLILITRES` in plasma-api. Keep the two in step.
 */
export const MAX_MILK_MILLILITRES = 100_000;

export type MilkUnit = "L" | "ml";

export type JobListScope = "active" | "completed";

export type JobLifecycleAction = "allocate" | "collect" | "deliver" | "cancel";

export type JobAllowedAction = JobLifecycleAction | "relay";

export type JobAllocatedRider = {
  id: string;
  name: string;
  shiftId: string;
  allocatedAt: string | null;
};

export type JobCollectionRecord = {
  contentsConfirmed: boolean;
  receiptNumber: string;
  collectedAt: string | null;
  /** Milk tracker tag; only present on milk jobs once collected. */
  tagNumber?: string | null;
};

export type JobDeliveryRecord = {
  /** Null when `noRecipient` is true. */
  recipient: string | null;
  noRecipient: boolean;
  deliveredAt: string | null;
};

/** `reason` is the catalog name at the moment of cancelling, kept after renames. */
export type JobCancellation = {
  reasonId?: string | null;
  reason: string | null;
  note?: string | null;
  cancelledAt: string | null;
};

/** Directory rider named on a future job before they are on an active shift. */
export type PlannedRider = {
  id: string;
  name: string;
};

/** The scheduled run that created a job automatically at 00:01. */
export type ScheduledRunInfo = {
  /** London calendar date the run was for, `YYYY-MM-DD`. */
  runDate: string;
  scheduleName: string;
  /** The Three Rings rota the rider was found on, as written there. */
  rotaTitle: string | null;
};

/** Answer to "Is a mother involved?" on a milk job form. */
export type MotherInvolved = "yes" | "no";

export type CreateJobPayload = {
  jobType: JobType;
  /** Required when `jobType` is "milk", and must be left out otherwise. Integer ml. */
  milkMillilitres?: number;
  /** Milk jobs only, and optional: left out when no mother is involved. */
  mother?: JobMother;
  /** Only valid on a milk job with a mother: the API rejects true otherwise. */
  isBereavement?: boolean;
  sender: JobSender;
  collection: PlaceLocation & {
    notes?: string;
    bloodBikeGroupId?: string | null;
  };
  delivery: PlaceLocation & {
    notes?: string;
    bloodBikeGroupId?: string | null;
  };
  contents: string;
  /** Required when `contents` is exactly "Other". */
  otherContents?: string | null;
  serviceAreas: string[];
  /** Arranged collection. Omitted when the job is for today with no time. */
  scheduledCollectionAt?: string;
  /** Three Rings volunteer id. Only with a future `scheduledCollectionAt`. */
  plannedRiderId?: string | null;
  estimatedCollectionAt?: string;
  estimatedDeliveryAt?: string;
};

export type AllocateJobPayload = {
  shiftId: string;
};

export type CollectJobPayload = {
  contentsConfirmed: boolean;
  receiptNumber: string;
  collectedAt?: string;
  /** Required when collecting a milk job; must be omitted for standard. */
  tagNumber?: string;
};

export type DeliverJobPayload = {
  /** Required unless `noRecipient` is true. */
  recipient?: string;
  noRecipient: boolean;
  deliveredAt?: string;
};

export type CancelJobPayload = {
  reasonId: string;
  note?: string;
};

/** A handoff stop; `arrivesAt` is an ISO timestamp on the parent job's day. */
export type RelayRendezvousPoint = PlaceLocation & { arrivesAt: string };

export type RelayJobPayload = {
  rendezvousPoints: RelayRendezvousPoint[];
};

export type DeliveryJob = {
  id: string;
  reference: string;
  status: JobStatus | string;
  /** Absent on responses from an API that predates job types: treat as standard. */
  jobType?: JobType | string;
  /** Millilitres of milk; only set when `jobType` is "milk". */
  milkMillilitres?: number | null;
  /**
   * Milk tracker tag number; one per request, set at collect. Null/absent until
   * collected (and always absent/null on standard jobs).
   */
  tagNumber?: string | null;
  /**
   * A milk job that is a bereavement. Every role that can view jobs gets it (it
   * only asks riders and drivers to be sensitive); absent on responses from an
   * API that predates it, which means false.
   */
  isBereavement?: boolean;
  /**
   * Whether a milk job involves a mother (false for hospital-to-hospital or
   * milk bank transfers). Every role gets it; absent on an API that predates it.
   */
  hasMother?: boolean;
  /**
   * Mother's contact on a milk job. Null on other jobs and on milk jobs with no
   * mother, and absent for roles that cannot create jobs (rider, driver,
   * trustee), so only render it when set.
   */
  mother?: JobMother | null;
  isRelay?: boolean;
  parentJobId?: string | null;
  legNumber?: number | null;
  sender: JobSender;
  collection: JobLocation;
  delivery: JobLocation;
  contents: string;
  /** Free-text description when `contents` is "Other". */
  otherContents?: string | null;
  serviceAreas: string[];
  /** Controller's estimate, not the recorded collection time. */
  estimatedCollectionAt?: string | null;
  /** Controller's estimate, not the recorded delivery time. */
  estimatedDeliveryAt?: string | null;
  /**
   * Planned arrival at a relay handoff. Set on the leg that delivers to a
   * rendezvous point, null on the last leg and on non-relay jobs.
   */
  plannedArrivalAt?: string | null;
  /**
   * When the collection is arranged for. Null or absent means "today" (the day
   * the job was created). Every role that can view jobs gets it.
   */
  scheduledCollectionAt?: string | null;
  /** Set when a future job names a rider who is not yet on a shift. */
  plannedRider?: PlannedRider | null;
  /** Set when a scheduled run created the job; absent on an API that predates it. */
  scheduledRun?: ScheduledRunInfo | null;
  /**
   * A milk job that is New with no scheduled time yet: the controller still has
   * to call the mother. Only sent to roles that can create jobs, so absent for
   * everyone else and on an API that predates it, which means false.
   */
  needsMotherContact?: boolean;
  createdAt: string | null;
  allocatedRider?: JobAllocatedRider | null;
  collectionRecord?: JobCollectionRecord | null;
  deliveryRecord?: JobDeliveryRecord | null;
  cancellation?: JobCancellation | null;
  legs?: DeliveryJob[];
  /**
   * On a relay leg: the number of the earlier leg that must be delivered before
   * this one can be collected or delivered. Null or absent when nothing is
   * holding it back (and on an API that predates it).
   */
  waitingForLeg?: number | null;
  allowedActions?: JobAllowedAction[];
  /**
   * Opaque revision for conflict checks on PATCH /jobs/{id}. Absent on older
   * API responses: the editor refuses to save without one from a fresh load.
   */
  revision?: string;
};

/** One field change inside a job edit audit entry. */
export type JobEditChange = {
  field: string;
  previous: unknown;
  next: unknown;
};

export type JobEditActor = {
  id: string;
  name: string | null;
  email: string | null;
};

/** Readable audit row from GET /jobs/{id}/edits. */
export type JobEdit = {
  id: string;
  deliveryRequestId: string;
  deliveryLegId: string | null;
  correctionReason: string | null;
  createdAt: string | null;
  actor: JobEditActor;
  changes: JobEditChange[];
};

export type UpdateJobPayload = {
  revision: string;
  correctionReason?: string | null;
  /** Three Rings volunteer id, or null to clear a planned rider. */
  plannedRiderId?: string | null;
  jobDetails?: {
    jobType?: JobType;
    milkMillilitres?: number | null;
    isBereavement?: boolean;
    sender?: JobSender;
    mother?: JobMother | null;
    contents?: string;
    otherContents?: string | null;
    serviceAreas?: string[];
    scheduledCollectionAt?: string | null;
  };
  collection?: {
    placeId?: string;
    address?: string;
    postcode?: string | null;
    latitude?: number;
    longitude?: number;
    notes?: string | null;
    /** Active group uuid, or null to clear a handoff. */
    bloodBikeGroupId?: string | null;
    estimatedCollectionAt?: string | null;
    collectionRecord?: {
      contentsConfirmed: boolean;
      receiptNumber: string;
      collectedAt?: string | null;
      /** Required when correcting a milk collection record. */
      tagNumber?: string;
    };
  };
  delivery?: {
    placeId?: string;
    address?: string;
    postcode?: string | null;
    latitude?: number;
    longitude?: number;
    notes?: string | null;
    /** Active group uuid, or null to clear a handoff. */
    bloodBikeGroupId?: string | null;
    estimatedDeliveryAt?: string | null;
    deliveryRecord?: {
      noRecipient: boolean;
      recipient?: string | null;
      deliveredAt?: string | null;
    };
  };
};

export type JobEditFocus = "details" | "collection" | "delivery";

type DataList<T> = { data: T[] };

export async function createDeliveryJob(
  payload: CreateJobPayload,
): Promise<DeliveryJob> {
  return apiFetch<DeliveryJob>("/jobs", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchJobs(scope: JobListScope): Promise<DeliveryJob[]> {
  const body = await apiFetch<DataList<DeliveryJob>>(`/jobs/${scope}`);
  return body.data;
}

/**
 * One job (or relay leg) by id from GET /jobs/{id}. The API never age-filters
 * this, so an old completed job still opens. Null when there is no such job.
 */
export async function fetchJobById(jobId: string): Promise<DeliveryJob | null> {
  try {
    return await apiFetch<DeliveryJob>(`/jobs/${encodeURIComponent(jobId)}`);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      return null;
    }

    throw error;
  }
}

/** Authorised field corrections. 409 when `revision` is stale. */
export async function updateDeliveryJob(
  jobId: string,
  payload: UpdateJobPayload,
): Promise<DeliveryJob> {
  return apiFetch<DeliveryJob>(`/jobs/${encodeURIComponent(jobId)}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function fetchJobEdits(jobId: string): Promise<JobEdit[]> {
  const body = await apiFetch<DataList<JobEdit>>(
    `/jobs/${encodeURIComponent(jobId)}/edits`,
  );
  return body.data;
}

/** True when PATCH failed because another change landed first. */
export function isJobEditConflict(error: unknown): boolean {
  return error instanceof ApiError && error.status === 409;
}

export async function performJobAction(
  jobId: string,
  action: Exclude<JobLifecycleAction, "cancel">,
  payload: AllocateJobPayload | CollectJobPayload | DeliverJobPayload,
): Promise<DeliveryJob> {
  return apiFetch<DeliveryJob>(`/jobs/${jobId}/actions/${action}`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function cancelJob(
  jobId: string,
  payload: CancelJobPayload,
): Promise<DeliveryJob> {
  return apiFetch<DeliveryJob>(`/jobs/${jobId}/cancel`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/**
 * Sets or changes when a New or Allocated job is collected. A milk job must be
 * scheduled for the future; the API is the judge of that.
 */
export async function scheduleJobCollection(
  jobId: string,
  scheduledCollectionAt: string,
): Promise<DeliveryJob> {
  return apiFetch<DeliveryJob>(`/jobs/${encodeURIComponent(jobId)}/schedule`, {
    method: "POST",
    body: JSON.stringify({ scheduledCollectionAt }),
  });
}

export async function relayJob(
  jobId: string,
  payload: RelayJobPayload,
): Promise<DeliveryJob> {
  return apiFetch<DeliveryJob>(`/jobs/${jobId}/relay`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/** "Waiting for leg 2 to be delivered", or null when the leg is free to go. */
export function waitingForLegMessage(
  job: Pick<DeliveryJob, "waitingForLeg">,
): string | null {
  if (job.waitingForLeg === null || job.waitingForLeg === undefined) {
    return null;
  }

  return `Waiting for leg ${job.waitingForLeg} to be delivered`;
}

export function allowedActionsForJob(job: DeliveryJob): JobAllowedAction[] {
  if (Array.isArray(job.allowedActions)) {
    return job.allowedActions;
  }

  switch (job.status) {
    case "New":
      if (job.isRelay) {
        return ["cancel"];
      }

      return ["allocate", "cancel", "relay"];
    case "Allocated":
      return ["collect", "cancel"];
    case "Collected":
      return ["deliver", "cancel"];
    default:
      return [];
  }
}

export function displayJobReference(
  job: Pick<DeliveryJob, "id" | "reference">,
): string {
  const reference = job.reference.trim();
  if (reference.length > 0) {
    return reference;
  }

  return job.id.slice(-6);
}

export function isMilkJob(job: Pick<DeliveryJob, "jobType">): boolean {
  return job.jobType === "milk";
}

/**
 * Display rule: below 1 L show millilitres ("175 ml"); otherwise litres without
 * noisy zeros ("2.5 L", "2 L"). Empty when there is no usable quantity.
 */
export function formatMilkQuantity(
  millilitres: number | null | undefined,
): string {
  if (
    millilitres === null ||
    millilitres === undefined ||
    !Number.isFinite(millilitres)
  ) {
    return "";
  }

  const ml = Math.round(millilitres);
  if (ml < 1000) {
    return `${ml} ml`;
  }

  const litres = ml / 1000;
  const formatted = new Intl.NumberFormat("en-GB", {
    maximumFractionDigits: 3,
    useGrouping: false,
  }).format(litres);
  return `${formatted} L`;
}

/** Convert a typed amount in L or ml into integer millilitres, or null if empty. */
export function milkAmountToMillilitres(
  amount: string,
  unit: MilkUnit,
): number | null {
  const trimmed = amount.trim();
  if (trimmed === "") {
    return null;
  }
  const value = Number(trimmed);
  if (!Number.isFinite(value)) {
    return null;
  }
  if (unit === "ml") {
    return Math.round(value);
  }
  return Math.round(value * 1000);
}

/** Hydrate an amount field from stored millilitres for the chosen unit. */
export function millilitresToMilkAmount(
  millilitres: number | null | undefined,
  unit: MilkUnit,
): string {
  if (
    millilitres === null ||
    millilitres === undefined ||
    !Number.isFinite(millilitres)
  ) {
    return "";
  }
  if (unit === "ml") {
    return String(Math.round(millilitres));
  }
  const litres = millilitres / 1000;
  return new Intl.NumberFormat("en-GB", {
    maximumFractionDigits: 3,
    useGrouping: false,
  }).format(litres);
}

export function formatJobCreatedAt(createdAt: string | null): string {
  if (!createdAt) {
    return "";
  }

  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) {
    return createdAt;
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
 * Label for an estimated collection or delivery time ("Today, 09:30"), or an
 * empty string when there is no estimate so callers can hide the line.
 */
export function formatEstimatedTime(iso: string | null | undefined): string {
  return formatJobCreatedAt(iso ?? null);
}

/**
 * Whether a failed action says the page's copy of the job is out of date (it is
 * gone, or someone else already moved it on): a 404, a 409, or a 422 about the
 * job or its state (`errors.action` / `errors.job`) rather than about the field
 * sent (`errors.shiftId`). Network errors, 5xx and field validation errors are
 * not stale-job signals.
 */
export function isStaleJobError(error: unknown): boolean {
  if (!(error instanceof ApiError)) {
    return false;
  }

  if (error.status === 404 || error.status === 409) {
    return true;
  }

  if (error.status !== 422) {
    return false;
  }

  const errors =
    typeof error.body === "object" &&
    error.body !== null &&
    "errors" in error.body &&
    typeof error.body.errors === "object" &&
    error.body.errors !== null
      ? error.body.errors
      : {};

  return "action" in errors || "job" in errors;
}

export function jobErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError && error.message.length > 0) {
    return error.message;
  }

  if (error instanceof Error && error.message.length > 0) {
    return error.message;
  }

  return fallback;
}

export function toDateTimeLocalValue(iso: string | null | undefined): string {
  if (!iso) {
    return "";
  }

  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "";
  }

  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function fromDateTimeLocalValue(value: string): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) {
    return undefined;
  }

  const date = new Date(trimmed);
  if (Number.isNaN(date.getTime())) {
    return undefined;
  }

  return date.toISOString();
}

export function defaultDateTimeLocalValue(): string {
  return toDateTimeLocalValue(new Date().toISOString());
}

/**
 * A relay is the parent that was split into legs, or one of its legs. Relay
 * jobs span several riders and possibly several days, so they are not tied to
 * a single day. Everything else is a "normal" job.
 */
export function isRelayJob(
  job: Pick<DeliveryJob, "isRelay" | "parentJobId" | "legNumber" | "legs">,
): boolean {
  return (
    job.isRelay === true ||
    Boolean(job.parentJobId) ||
    (job.legNumber !== null && job.legNumber !== undefined) ||
    (job.legs?.length ?? 0) > 0
  );
}

/**
 * The day a normal job is collected and delivered on, as an ISO timestamp
 * (only its local calendar day is used), or null when unknown. Single source
 * of truth for the day: the day the collection was scheduled for, or the day
 * the job was created when it has no scheduled time.
 */
export function getJobDate(
  job: Pick<DeliveryJob, "createdAt" | "scheduledCollectionAt">,
): string | null {
  return job.scheduledCollectionAt ?? job.createdAt;
}

/** "Sat 29 Aug, 14:30" for an arranged collection time, or "" when unusable. */
export function formatScheduledCollection(
  iso: string | null | undefined,
): string {
  const day = formatJobDay(iso);
  if (!iso || !day) {
    return "";
  }

  const time = new Date(iso).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
  });
  return `${day}, ${time}`;
}

/**
 * When a collection or delivery was recorded, in the viewer's local time: just
 * "14:30" when that was today, "12 Mar, 14:30" on another day, and "" when
 * there is no usable time.
 */
export function formatRecordedAt(iso: string | null | undefined): string {
  if (!iso) {
    return "";
  }

  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "";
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
    return time;
  }

  const day = date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
  });
  return `${day}, ${time}`;
}

/** "Collected 14:30 · job JN-2042" (no time when the API sent none). */
export function collectionRecordText(
  record: Pick<
    JobCollectionRecord,
    "receiptNumber" | "collectedAt" | "tagNumber"
  >,
): string {
  const at = formatRecordedAt(record.collectedAt);
  const base = `Collected${at ? ` ${at}` : ""} · job ${record.receiptNumber}`;
  const tag = record.tagNumber?.trim();
  if (!tag) {
    return base;
  }

  return `${base} · tag ${tag}`;
}

/** "Delivered 15:10 to Sister Jones" or "Delivered 15:10, no recipient". */
export function deliveryRecordText(
  record: Pick<JobDeliveryRecord, "recipient" | "noRecipient" | "deliveredAt">,
): string {
  const at = formatRecordedAt(record.deliveredAt);
  const delivered = `Delivered${at ? ` ${at}` : ""}`;
  if (record.noRecipient) {
    return `${delivered}, no recipient`;
  }

  return record.recipient ? `${delivered} to ${record.recipient}` : delivered;
}

/**
 * The arranged collection time to show as upcoming: set, and the job is still
 * New or Allocated. Once collected, delivered or cancelled it is history.
 */
export function upcomingCollectionAt(
  job: Pick<DeliveryJob, "status" | "scheduledCollectionAt">,
): string | null {
  if (!job.scheduledCollectionAt) {
    return null;
  }

  return job.status === "New" || job.status === "Allocated"
    ? job.scheduledCollectionAt
    : null;
}

/**
 * Whether the controller still has to phone the mother to arrange a collection:
 * a milk job the API flags as needing it, and which has no time yet.
 */
export function needsMotherContact(
  job: Pick<
    DeliveryJob,
    "jobType" | "status" | "needsMotherContact" | "scheduledCollectionAt"
  >,
): boolean {
  return (
    isMilkJob(job) &&
    job.status === "New" &&
    job.needsMotherContact === true &&
    !job.scheduledCollectionAt
  );
}

export const MOTHER_NOT_CONTACTED_LABEL = "Mother not contacted";
export const NO_RIDER_ALLOCATED_LABEL = "No rider allocated";

/**
 * The labelled next-step link on a jobs-list card. Always opens the existing
 * job page; never mutates. Prefer a concrete action only when allowed-actions
 * (or the API's needsMotherContact flag, which only create-job roles receive)
 * make it clear. Waiting legs, finished jobs, and uncertain cases stay
 * "View job".
 */
export function jobCardActionLabel(job: DeliveryJob): string {
  if (job.status === "Delivered" || job.status === "Cancelled") {
    return "View job";
  }

  if (waitingForLegMessage(job)) {
    return "View job";
  }

  // The API only sends needsMotherContact to roles that can arrange collection.
  if (needsMotherContact(job)) {
    return "Arrange collection";
  }

  const allowed = allowedActionsForJob(job);
  if (allowed.includes("allocate") && job.status === "New") {
    return "Assign rider";
  }

  if (allowed.includes("collect")) {
    return "Record collection";
  }

  if (allowed.includes("deliver")) {
    return "Record delivery";
  }

  if (job.isRelay && (job.legs?.length ?? 0) > 0) {
    return "View relay legs";
  }

  return "View job";
}

/**
 * The one labelled time on a jobs-list card: recorded delivery or collection,
 * cancellation, arranged collection, or creation. Estimates stay beside the
 * matching address and are never shown as a collection arrangement.
 */
export function jobCardRelevantTime(
  job: DeliveryJob,
): { meaning: string; value: string } | null {
  if (job.status === "Delivered") {
    const value = formatRecordedAt(job.deliveryRecord?.deliveredAt);
    if (value) {
      return { meaning: "Delivered", value };
    }
  }

  if (job.status === "Collected") {
    const value = formatRecordedAt(job.collectionRecord?.collectedAt);
    if (value) {
      return { meaning: "Collected", value };
    }
  }

  if (job.status === "Cancelled") {
    const value = formatRecordedAt(job.cancellation?.cancelledAt);
    if (value) {
      return { meaning: "Cancelled", value };
    }
  }

  const arranged = formatScheduledCollection(upcomingCollectionAt(job));
  if (arranged) {
    return { meaning: "Arranged collection", value: arranged };
  }

  if (job.status === "New" || job.status === "Allocated") {
    const estimated = formatEstimatedTime(job.estimatedCollectionAt);
    if (estimated) {
      return { meaning: "Estimated collection", value: estimated };
    }
  }

  const created = formatJobCreatedAt(job.createdAt);
  if (created) {
    return { meaning: "Created", value: created };
  }

  return null;
}

/** "Rider: Alex Morgan", a relay summary, or "No rider assigned". */
export function jobCardRiderSummary(job: DeliveryJob): string {
  const riderName = job.allocatedRider?.name?.trim();
  if (riderName) {
    return `Rider: ${riderName}`;
  }

  const legCount = job.legs?.length ?? 0;
  if (job.isRelay && legCount > 0) {
    return `Relay · ${legCount} legs`;
  }

  if (job.isRelay) {
    return "Relay";
  }

  return "No rider assigned";
}

/**
 * The one thing on a job that still needs chasing, for the board card, or null
 * when nothing does. In priority order:
 * 1. "Mother not contacted": a milk job still waiting for its first call.
 * 2. "No rider allocated": a New job arranged for a time after `now` that has
 *    no rider yet (a scheduled milk job lands here once the mother is called).
 * Only New jobs ask for attention, so Allocated, Collected, Delivered and
 * Cancelled jobs never show a line. A relay leg never does (the relay's parent
 * is the one the controller chases). A relay parent follows the same rules as
 * any job: it has no rider of its own, but the API sets its status to the
 * least advanced of its active legs (`RelayJobStatusAggregator`), so it is New
 * exactly when a leg is still unallocated, and Allocated or later once every
 * active leg has a rider.
 *
 * `needsMotherContact` is only sent to roles that can create jobs. When the key
 * is absent (rider, driver, trustee, or an API that predates it) the same rule
 * the API uses is derived from fields every role gets: milk with a mother, New,
 * and no scheduled time. `now` is injectable so tests do not depend on the clock.
 */
export function jobAttentionLabel(
  job: Pick<
    DeliveryJob,
    | "jobType"
    | "hasMother"
    | "status"
    | "needsMotherContact"
    | "scheduledCollectionAt"
    | "allocatedRider"
    | "parentJobId"
    | "legNumber"
  >,
  now: Date = new Date(),
): string | null {
  if (job.status !== "New") {
    return null;
  }

  const isLeg =
    Boolean(job.parentJobId) ||
    (job.legNumber !== null && job.legNumber !== undefined);
  if (isLeg) {
    return null;
  }

  const unscheduledMilk =
    isMilkJob(job) && job.hasMother !== false && !job.scheduledCollectionAt;
  const mothersNotContacted =
    job.needsMotherContact === undefined
      ? unscheduledMilk
      : job.needsMotherContact && unscheduledMilk;
  if (mothersNotContacted) {
    return MOTHER_NOT_CONTACTED_LABEL;
  }

  if (job.allocatedRider || !job.scheduledCollectionAt) {
    return null;
  }

  const scheduledAt = new Date(job.scheduledCollectionAt).getTime();
  return scheduledAt > now.getTime() ? NO_RIDER_ALLOCATED_LABEL : null;
}

/** Local calendar day as `YYYY-MM-DD` for `<input type="date">`. */
export function todayDateInput(now: Date = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

/**
 * True when `value` falls on a local calendar day after today.
 * Accepts `YYYY-MM-DD` or an ISO timestamp.
 */
export function isAfterToday(
  value: string | null | undefined,
  now: Date = new Date(),
): boolean {
  if (!value) {
    return false;
  }

  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  const day = dateOnly
    ? new Date(
        Number(dateOnly[1]),
        Number(dateOnly[2]) - 1,
        Number(dateOnly[3]),
      )
    : new Date(value);
  if (Number.isNaN(day.getTime())) {
    return false;
  }

  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const candidate = new Date(day.getFullYear(), day.getMonth(), day.getDate());
  return candidate.getTime() > today.getTime();
}

/** Current local time as an `<input type="time">` value (HH:mm). */
export function defaultTimeValue(): string {
  return toDateTimeLocalValue(new Date().toISOString()).slice(11);
}

/**
 * Combines the local calendar day of `dayIso` with a `HH:mm` time into an ISO
 * timestamp. Returns undefined when either part is missing or invalid.
 */
export function combineDayAndTime(
  dayIso: string | null | undefined,
  time: string,
): string | undefined {
  const match = /^(\d{2}):(\d{2})(?::\d{2})?$/.exec(time.trim());
  if (!dayIso || !match) {
    return undefined;
  }

  const day = new Date(dayIso);
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (Number.isNaN(day.getTime()) || hours > 23 || minutes > 59) {
    return undefined;
  }

  return new Date(
    day.getFullYear(),
    day.getMonth(),
    day.getDate(),
    hours,
    minutes,
  ).toISOString();
}

/** Human label for the fixed day, e.g. "Sat 29 Aug". */
export function formatJobDay(dayIso: string | null | undefined): string {
  if (!dayIso) {
    return "";
  }

  const day = new Date(dayIso);
  if (Number.isNaN(day.getTime())) {
    return "";
  }

  return day.toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}
