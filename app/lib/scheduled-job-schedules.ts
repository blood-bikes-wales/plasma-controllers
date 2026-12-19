import { ApiError, apiFetch } from "~/lib/api-client";
import type { JobMother, JobSender, JobType, PlaceLocation } from "~/lib/jobs";

/** ISO weekday slugs accepted by the recurring-run API (monday…sunday). */
export const WEEKDAY_SLUGS = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
] as const;

export type WeekdaySlug = (typeof WEEKDAY_SLUGS)[number];

const WEEKDAY_LABELS: Record<WeekdaySlug, string> = {
  monday: "Mondays",
  tuesday: "Tuesdays",
  wednesday: "Wednesdays",
  thursday: "Thursdays",
  friday: "Fridays",
  saturday: "Saturdays",
  sunday: "Sundays",
};

const WEEKDAY_SET = new Set<string>(WEEKDAY_SLUGS);

/** A recurring run's chosen weekdays / bank-holiday / single-date combination. */
export type ScheduleRecurrence = {
  /** Ordered monday…sunday subset. Empty when the run is bank-holiday or single-date only. */
  days: WeekdaySlug[];
  bankHolidays: boolean;
  /** A single extra date (YYYY-MM-DD), combinable with the days above. */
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
  /** London time of day, `HH:mm`. Applied to the run date when the job is created. */
  pickupTime: string;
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
  /** Three Rings rota name the nightly run looks for, ignoring case and extra spaces. */
  rotaTitle: string | null;
  serviceAreas: string[];
  jobs: ScheduleJob[];
  createdAt: string | null;
};

export type ScheduledJobSchedulePayload = {
  name: string;
  serviceAreas: string[];
  runsDays?: WeekdaySlug[];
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

export function isWeekdaySlug(value: string): value is WeekdaySlug {
  return WEEKDAY_SET.has(value);
}

/** Keep API day order (monday…sunday) and drop unknowns. */
export function normaliseWeekdaySlugs(days: readonly string[]): WeekdaySlug[] {
  const chosen = new Set(days.filter(isWeekdaySlug));
  return WEEKDAY_SLUGS.filter((day) => chosen.has(day));
}

/** True when at least one weekday, bank holiday, or single date is set. */
export function hasAnyRecurrence(recurrence: ScheduleRecurrence): boolean {
  return (
    recurrence.days.length > 0 || recurrence.bankHolidays || !!recurrence.onDate
  );
}

function isWeekdaysOnly(days: readonly WeekdaySlug[]): boolean {
  if (days.length !== 5) {
    return false;
  }

  return (
    days[0] === "monday" &&
    days[1] === "tuesday" &&
    days[2] === "wednesday" &&
    days[3] === "thursday" &&
    days[4] === "friday"
  );
}

function describeChosenDays(days: readonly WeekdaySlug[]): string[] {
  if (days.length === 7) {
    return ["Every day"];
  }
  if (isWeekdaysOnly(days)) {
    return ["Weekdays"];
  }

  return days.map((day) => WEEKDAY_LABELS[day]);
}

/** Short readable summary, e.g. "Weekdays, bank holidays" or "Mondays, Sundays". */
export function describeRecurrence(recurrence: ScheduleRecurrence): string {
  const parts: string[] = [
    ...describeChosenDays(normaliseWeekdaySlugs(recurrence.days)),
  ];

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
