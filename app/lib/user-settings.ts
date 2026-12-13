import { apiFetch } from "~/lib/api-client";

/**
 * Per-user preferences stored on the API (`settings` on GET/PATCH /me). They
 * follow the signed-in user across sessions and browsers, which is why they
 * are not kept in localStorage or sessionStorage.
 */
export type JobListSort = "createdAt" | "updatedAt";

export type JobListSortDirection = "newest" | "oldest";

export type JobListLayout = "list" | "cards";

export type UserSettings = {
  /** List completed jobs older than 24 hours on the Completed tab too. */
  showCompletedJobs: boolean;
  /** How GET /jobs/{scope} orders both Active and Completed lists. */
  jobListSort: JobListSort;
  /** Newest or oldest first for the chosen job list timestamp. */
  jobListSortDirection: JobListSortDirection;
  /** How the Jobs board presents each job (full-width rows vs grid cards). */
  jobListLayout: JobListLayout;
};

export const DEFAULT_USER_SETTINGS: UserSettings = {
  showCompletedJobs: false,
  jobListSort: "createdAt",
  jobListSortDirection: "newest",
  jobListLayout: "list",
};

function parseJobListSort(value: unknown): JobListSort {
  return value === "createdAt" || value === "updatedAt"
    ? value
    : DEFAULT_USER_SETTINGS.jobListSort;
}

function parseJobListSortDirection(value: unknown): JobListSortDirection {
  return value === "newest" || value === "oldest"
    ? value
    : DEFAULT_USER_SETTINGS.jobListSortDirection;
}

function parseJobListLayout(value: unknown): JobListLayout {
  return value === "list" || value === "cards"
    ? value
    : DEFAULT_USER_SETTINGS.jobListLayout;
}

/**
 * Read `settings` from a /me payload. An API that predates settings sends none
 * (and a user with no saved setting gets defaults), so anything unexpected falls
 * back to the defaults instead of crashing.
 */
export function parseUserSettings(value: unknown): UserSettings {
  if (typeof value !== "object" || value === null) {
    return { ...DEFAULT_USER_SETTINGS };
  }

  const {
    showCompletedJobs,
    jobListSort,
    jobListSortDirection,
    jobListLayout,
  } = value as Record<string, unknown>;

  return {
    showCompletedJobs:
      typeof showCompletedJobs === "boolean"
        ? showCompletedJobs
        : DEFAULT_USER_SETTINGS.showCompletedJobs,
    jobListSort: parseJobListSort(jobListSort),
    jobListSortDirection: parseJobListSortDirection(jobListSortDirection),
    jobListLayout: parseJobListLayout(jobListLayout),
  };
}

/** PATCH /me for the signed-in user; resolves to the settings the API saved. */
export async function saveShowCompletedJobs(
  showCompletedJobs: boolean,
): Promise<UserSettings> {
  const profile = await apiFetch<{ settings?: unknown }>("/me", {
    method: "PATCH",
    body: JSON.stringify({ showCompletedJobs }),
  });

  return parseUserSettings(profile?.settings);
}

/** PATCH /me with the preferred job list order. */
export async function saveJobListSort(
  jobListSort: JobListSort,
): Promise<UserSettings> {
  const profile = await apiFetch<{ settings?: unknown }>("/me", {
    method: "PATCH",
    body: JSON.stringify({ jobListSort }),
  });

  return parseUserSettings(profile?.settings);
}

/** PATCH /me with newest-first or oldest-first for the job list. */
export async function saveJobListSortDirection(
  jobListSortDirection: JobListSortDirection,
): Promise<UserSettings> {
  const profile = await apiFetch<{ settings?: unknown }>("/me", {
    method: "PATCH",
    body: JSON.stringify({ jobListSortDirection }),
  });

  return parseUserSettings(profile?.settings);
}

/** PATCH /me with the preferred Jobs board layout. */
export async function saveJobListLayout(
  jobListLayout: JobListLayout,
): Promise<UserSettings> {
  const profile = await apiFetch<{ settings?: unknown }>("/me", {
    method: "PATCH",
    body: JSON.stringify({ jobListLayout }),
  });

  return parseUserSettings(profile?.settings);
}
