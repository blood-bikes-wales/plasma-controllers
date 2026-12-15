import { ApiError, apiFetch } from "~/lib/api-client";
import type { JobMother, JobSender, JobType, PlaceLocation } from "~/lib/jobs";

/** A recurring run's weekday/weekend/bank-holiday/single-date combination. */
export type ScheduleRecurrence = {
  weekdays: boolean;
  saturday: boolean;
  sunday: boolean;
  bankHolidays: boolean;
  /** A single extra date (YYYY-MM-DD), combinable with the flags above. */
  onDate: string | null;
};

export type ScheduleLocation = PlaceLocation & {
  notes?: string | null;
  bloodBikeGroupId?: string | null;
};

/** One fixed job under a schedule: the same facts as a standard/milk job, plus a pickup time. */
export type ScheduleJob = {
  id?: string;
  jobType: JobType;
  pickupTime?: string | null;
  sender: JobSender;
  mother?: JobMother | null;
  milkMillilitres?: number | null;
  isBereavement?: boolean;
  collection: ScheduleLocation;
  delivery: ScheduleLocation;
  contents: string;
  otherContents?: string | null;
};

export type ScheduledJobSchedule = {
  id: string;
  name: string;
  active: boolean;
  recurrence: ScheduleRecurrence;
  /** Placeholder free-text rota title; Three Rings matching lands in a later ticket. */
  rotaTitle: string | null;
  serviceAreas: string[];
  jobs: ScheduleJob[];
  createdAt: string | null;
};

export type ScheduledJobSchedulePayload = {
  name: string;
  serviceAreas: string[];
  runsWeekdays?: boolean;
  runsSaturday?: boolean;
  runsSunday?: boolean;
  runsBankHolidays?: boolean;
  runsOnDate?: string | null;
  rotaTitle?: string | null;
  active?: boolean;
  jobs: ScheduleJob[];
};

type DataList<T> = { data: T[] };

export const NO_SCHEDULED_JOBS_MESSAGE =
  "No scheduled runs have been set up yet. Add one above.";

export async function fetchScheduledJobSchedules(): Promise<
  ScheduledJobSchedule[]
> {
  const body =
    await apiFetch<DataList<ScheduledJobSchedule>>("/jobs/recurring");
  return body.data;
}

export async function fetchScheduledJobSchedule(
  id: string,
): Promise<ScheduledJobSchedule> {
  return apiFetch<ScheduledJobSchedule>(`/jobs/recurring/${id}`);
}

export async function createScheduledJobSchedule(
  payload: ScheduledJobSchedulePayload,
): Promise<ScheduledJobSchedule> {
  return apiFetch<ScheduledJobSchedule>("/jobs/recurring", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateScheduledJobSchedule(
  id: string,
  payload: Partial<ScheduledJobSchedulePayload>,
): Promise<ScheduledJobSchedule> {
  return apiFetch<ScheduledJobSchedule>(`/jobs/recurring/${id}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function deleteScheduledJobSchedule(id: string): Promise<void> {
  await apiFetch<void>(`/jobs/recurring/${id}`, { method: "DELETE" });
}

/** True when at least one recurrence flag or a single date is set. */
export function hasAnyRecurrence(recurrence: ScheduleRecurrence): boolean {
  return (
    recurrence.weekdays ||
    recurrence.saturday ||
    recurrence.sunday ||
    recurrence.bankHolidays ||
    !!recurrence.onDate
  );
}

/** Short readable summary, e.g. "Weekdays, bank holidays" or "12 Dec 2026". */
export function describeRecurrence(recurrence: ScheduleRecurrence): string {
  const parts: string[] = [];
  if (recurrence.weekdays) {
    parts.push("Weekdays");
  }
  if (recurrence.saturday) {
    parts.push("Saturdays");
  }
  if (recurrence.sunday) {
    parts.push("Sundays");
  }
  if (recurrence.bankHolidays) {
    parts.push("Bank holidays");
  }
  if (recurrence.onDate) {
    parts.push(
      new Date(`${recurrence.onDate}T00:00:00`).toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
      }),
    );
  }

  return parts.length > 0 ? parts.join(", ") : "No recurrence set";
}

export function scheduledJobScheduleErrorMessage(
  error: unknown,
  fallback: string,
): string {
  if (error instanceof ApiError && error.message.length > 0) {
    return error.message;
  }

  if (error instanceof Error && error.message.length > 0) {
    return error.message;
  }

  return fallback;
}
