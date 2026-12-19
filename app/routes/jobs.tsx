import {
  Clock,
  LayoutGrid,
  LayoutList,
  Package,
  Plus,
  Search,
  TriangleAlert,
} from "lucide-react";
import { useCallback, useEffect, useId, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { BereavementBadge } from "~/components/bereavement-badge";
import { JobTypeLabel } from "~/components/job-type-label";
import { RotaBadge } from "~/components/rota-badge";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Switch } from "~/components/ui/switch";
import { useAuth } from "~/lib/auth";
import { canCreateJobs } from "~/lib/capabilities";
import {
  jobStatusBadgeClass,
  jobStatusCardClass,
} from "~/lib/job-status-style";
import {
  type DeliveryJob,
  displayJobReference,
  fetchJobs,
  jobAttentionLabel,
  jobCardActionLabel,
  jobCardRelevantTime,
  jobCardRiderSummary,
  jobErrorMessage,
} from "~/lib/jobs";
import { addressWithPostcode } from "~/lib/postcode";
import type {
  JobListLayout,
  JobListSort,
  JobListSortDirection,
} from "~/lib/user-settings";
import { cn } from "~/lib/utils";

import type { Route } from "./+types/jobs";

type JobCreatedNotice = {
  id: string;
  reference: string;
};

type ListScope = "active" | "completed";

type StatusFilter =
  | "All"
  | "New"
  | "Allocated"
  | "Collected"
  | "Delivered"
  | "Cancelled";

const ACTIVE_STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: "All", label: "All statuses" },
  { value: "New", label: "New" },
  { value: "Allocated", label: "Allocated" },
  { value: "Collected", label: "Collected" },
];

const COMPLETED_STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: "All", label: "All statuses" },
  { value: "Delivered", label: "Delivered" },
  { value: "Cancelled", label: "Cancelled" },
];

function matchesStatusFilter(job: DeliveryJob, filter: StatusFilter) {
  if (filter === "All") {
    return true;
  }

  return job.status === filter;
}

function emptyMessage(
  scope: ListScope,
  hasSourceJobs: boolean,
  showAllCompleted: boolean,
) {
  if (scope === "completed" && !hasSourceJobs) {
    return showAllCompleted
      ? "No completed jobs."
      : "No jobs completed in the last 24 hours.";
  }

  if (scope === "completed") {
    return "No completed jobs match your search.";
  }

  if (!hasSourceJobs) {
    return "No active jobs.";
  }

  return "No jobs match the current filters.";
}

function matchesSearch(query: string, job: DeliveryJob) {
  if (!query.trim()) {
    return true;
  }

  const normalized = query.trim().toLowerCase();
  return (
    displayJobReference(job).toLowerCase().includes(normalized) ||
    job.collection.address.toLowerCase().includes(normalized) ||
    job.delivery.address.toLowerCase().includes(normalized)
  );
}

function JobStop({
  label,
  address,
  detail,
  reserveLines,
}: {
  label: string;
  address: string;
  /** Optional secondary line (e.g. blood bike group handoff). */
  detail?: string | null;
  /** Keep card rows aligned when addresses wrap to different lengths. */
  reserveLines?: number;
}) {
  return (
    <div className="min-w-0 flex-1 space-y-1">
      <p className="text-base font-medium text-bb-gray-700">{label}</p>
      <p
        className={cn(
          "text-lg leading-snug font-bold wrap-break-word text-bb-gray-900",
          // text-lg × leading-snug ≈ 1.55rem per line; three lines keeps rows even.
          reserveLines === 3 && "min-h-[4.65rem]",
        )}
      >
        {address}
      </p>
      {detail ? <p className="text-base text-bb-gray-600">{detail}</p> : null}
    </div>
  );
}

/**
 * The one thing still to chase on a job ("Mother not contacted" or "No rider
 * allocated"). Icon plus words, never colour alone; the icon is decorative.
 */
function AttentionLine({ job }: { job: DeliveryJob }) {
  const label = jobAttentionLabel(job);
  if (!label) {
    return null;
  }

  return (
    <p className="flex items-center gap-1.5 rounded-md border border-bb-warning-border bg-bb-warning-light px-2.5 py-1.5 text-base font-semibold text-amber-900">
      {/* amber-900, not text-bb-warning: #d97706 on the amber background is under 3:1. */}
      <TriangleAlert
        className="size-4 shrink-0 text-amber-900"
        aria-hidden="true"
      />
      <span>{label}</span>
    </p>
  );
}

function JobSummaryBody({
  job,
  layout,
}: {
  job: DeliveryJob;
  layout: JobListLayout;
}) {
  const reference = displayJobReference(job);
  const titleId = useId();
  const actionLabel = jobCardActionLabel(job);
  const contents = job.contents?.trim() || null;
  const time = jobCardRelevantTime(job);
  const collectionAddress = addressWithPostcode(
    job.collection.address,
    job.collection.postcode,
  );
  const deliveryAddress = addressWithPostcode(
    job.delivery.address,
    job.delivery.postcode,
  );
  const isCards = layout === "cards";

  return (
    <article
      aria-labelledby={titleId}
      className={cn("flex flex-col", isCards ? "h-full gap-3" : "gap-4")}
    >
      <div className="flex flex-wrap items-center gap-3">
        <h2
          id={titleId}
          className="text-xl font-bold tracking-tight text-bb-gray-900"
        >
          {reference}
        </h2>
        <Badge
          className={cn(
            "h-auto shrink-0 rounded-full px-3 py-1 text-base font-semibold",
            jobStatusBadgeClass(job.status),
          )}
        >
          {job.status}
        </Badge>
        {job.isRelay ? (
          <span className="text-base font-semibold text-bb-gray-700">
            Relay
          </span>
        ) : null}
      </div>

      <div className="flex min-h-7 flex-wrap items-center gap-3">
        <JobTypeLabel job={job} className="text-base" />
        <BereavementBadge job={job} className="h-auto px-2.5 py-1 text-base" />
      </div>

      <AttentionLine job={job} />

      <div
        className={cn(
          "flex flex-col gap-5",
          !isCards && "md:flex-row md:items-start md:gap-8",
        )}
      >
        {job.plannedRider && !job.allocatedRider ? (
          <p className="text-base text-bb-gray-700">
            Assigned to {job.plannedRider.name}
          </p>
        ) : null}
        <RotaBadge job={job} className="self-start" />
        <JobStop
          label="Collect from"
          address={collectionAddress}
          detail={
            job.collection.bloodBikeGroup?.name
              ? `Handover with ${job.collection.bloodBikeGroup.name}`
              : null
          }
          reserveLines={isCards ? 3 : undefined}
        />
        <JobStop
          label="Deliver to"
          address={deliveryAddress}
          detail={
            job.delivery.bloodBikeGroup?.name
              ? `Handover with ${job.delivery.bloodBikeGroup.name}`
              : null
          }
          reserveLines={isCards ? 3 : undefined}
        />
        {!isCards ? (
          <div className="flex min-w-[12rem] shrink-0 flex-col items-stretch gap-3 md:w-48 md:items-end">
            <p className="text-base text-bb-gray-700 md:text-right">
              {jobCardRiderSummary(job)}
            </p>
            <Link
              to={`/jobs/${job.id}`}
              className="inline-flex min-h-11 items-center justify-center rounded-bb-button border-[1.5px] border-bb-gray-300 bg-bb-white px-5 text-base font-semibold text-bb-gray-900 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-bb-navy-light"
            >
              {actionLabel}
            </Link>
          </div>
        ) : null}
      </div>

      <div className={cn("flex flex-col gap-3", isCards && "mt-auto")}>
        {isCards ? (
          <div className="flex flex-col items-stretch gap-3">
            <p className="min-h-6 text-base text-bb-gray-700">
              {jobCardRiderSummary(job)}
            </p>
            <Link
              to={`/jobs/${job.id}`}
              className="inline-flex min-h-11 items-center justify-center rounded-bb-button border-[1.5px] border-bb-gray-300 bg-bb-white px-5 text-base font-semibold text-bb-gray-900 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-bb-navy-light"
            >
              {actionLabel}
            </Link>
          </div>
        ) : null}

        {contents || time ? (
          <div
            className={cn(
              "flex flex-col gap-3 border-t border-bb-gray-200 pt-4",
              !isCards &&
                "sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-8 sm:gap-y-2",
            )}
          >
            {contents ? (
              <p className="flex items-start gap-2 text-base text-bb-gray-900">
                <Package
                  className="mt-0.5 size-4 shrink-0 text-bb-gray-700"
                  aria-hidden="true"
                />
                <span>
                  <span className="font-semibold">Contents: </span>
                  {contents}
                  {job.otherContents?.trim()
                    ? ` — ${job.otherContents.trim()}`
                    : ""}
                </span>
              </p>
            ) : null}
            {time ? (
              <p className="flex items-start gap-2 text-base text-bb-gray-900">
                <Clock
                  className="mt-0.5 size-4 shrink-0 text-bb-gray-700"
                  aria-hidden="true"
                />
                <span>
                  {time.meaning}: {time.value}
                </span>
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
    </article>
  );
}

function JobCard({ job, layout }: { job: DeliveryJob; layout: JobListLayout }) {
  const isCards = layout === "cards";

  return (
    <Card
      className={cn(
        "rounded-bb-card border-0 shadow-none ring-1",
        isCards ? "h-full py-4" : "py-5 sm:py-6",
        jobStatusCardClass(job.status),
      )}
    >
      <CardContent
        className={cn(isCards ? "flex h-full flex-col px-4" : "px-5 sm:px-6")}
      >
        <JobSummaryBody job={job} layout={layout} />
      </CardContent>
    </Card>
  );
}

function JobsBoard({
  isLoading,
  error,
  jobs,
  emptyMessage,
  sectionLabel,
  layout,
}: {
  isLoading: boolean;
  error: string | null;
  jobs: DeliveryJob[];
  emptyMessage: string;
  sectionLabel: string;
  layout: JobListLayout;
}) {
  if (isLoading) {
    return (
      <p className="py-12 text-center text-base text-bb-gray-500">
        Loading jobs…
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

  if (jobs.length === 0) {
    return (
      <section aria-label={sectionLabel}>
        <p className="py-12 text-center text-base text-bb-gray-500">
          {emptyMessage}
        </p>
      </section>
    );
  }

  return (
    <section aria-label={sectionLabel} className="space-y-4">
      <h2 className="text-lg font-bold text-bb-gray-900">
        {sectionLabel} ({jobs.length})
      </h2>
      <ul
        data-testid="jobs-board-list"
        className={cn(
          layout === "cards"
            ? "grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3"
            : "flex flex-col gap-4",
        )}
      >
        {jobs.map((job) => (
          <li
            key={job.id}
            className={layout === "cards" ? "h-full" : undefined}
          >
            <JobCard job={job} layout={layout} />
          </li>
        ))}
      </ul>
    </section>
  );
}

export function meta(_args: Route.MetaArgs) {
  return [{ title: "Jobs — Plasma Controller" }];
}

function jobCreatedFromState(state: unknown): JobCreatedNotice | null {
  if (!state || typeof state !== "object") {
    return null;
  }
  if (!("jobCreated" in state)) {
    return null;
  }
  const notice = (state as { jobCreated?: unknown }).jobCreated;
  if (!notice || typeof notice !== "object") {
    return null;
  }
  const id = "id" in notice ? notice.id : null;
  if (typeof id !== "string" || id === "") {
    return null;
  }
  const reference =
    "reference" in notice && typeof notice.reference === "string"
      ? notice.reference
      : "";
  return { id, reference };
}

export default function JobsPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const {
    status,
    activeRole,
    user,
    setShowCompletedJobs,
    setJobListSort,
    setJobListSortDirection,
    setJobListLayout,
  } = useAuth();
  const canCreate = canCreateJobs(activeRole);

  const [searchQuery, setSearchQuery] = useState("");
  const [listScope, setListScope] = useState<ListScope>("active");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("All");
  const [activeJobs, setActiveJobs] = useState<DeliveryJob[]>([]);
  const [completedJobs, setCompletedJobs] = useState<DeliveryJob[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // The saved choice is the signed-in user's (GET /me); this only holds the
  // value the user just picked while it is being saved, so the switch moves at
  // once and goes back on its own if the save fails.
  const [pendingShowAll, setPendingShowAll] = useState<boolean | null>(null);
  const [pendingJobListSort, setPendingJobListSort] =
    useState<JobListSort | null>(null);
  const [pendingJobListSortDirection, setPendingJobListSortDirection] =
    useState<JobListSortDirection | null>(null);
  const [pendingJobListLayout, setPendingJobListLayout] =
    useState<JobListLayout | null>(null);
  const [settingError, setSettingError] = useState<string | null>(null);
  const [createdNotice, setCreatedNotice] = useState<JobCreatedNotice | null>(
    () => jobCreatedFromState(location.state),
  );
  const showAllCompleted =
    pendingShowAll ?? user?.settings.showCompletedJobs ?? false;
  const jobListSort =
    pendingJobListSort ?? user?.settings.jobListSort ?? "createdAt";
  const jobListSortDirection =
    pendingJobListSortDirection ??
    user?.settings.jobListSortDirection ??
    "newest";
  const jobListLayout =
    pendingJobListLayout ?? user?.settings.jobListLayout ?? "list";

  const load = useCallback(async () => {
    const [nextActive, nextCompleted] = await Promise.all([
      fetchJobs("active"),
      fetchJobs("completed"),
    ]);
    setActiveJobs(nextActive);
    setCompletedJobs(nextCompleted);
  }, []);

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
          setError(jobErrorMessage(caught, "Unable to load jobs."));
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

  useEffect(() => {
    const notice = jobCreatedFromState(location.state);
    if (!notice) {
      return;
    }
    setCreatedNotice(notice);
    navigate(location.pathname, { replace: true, state: null });
  }, [location.pathname, location.state, navigate]);

  async function handleShowAllCompletedChange(next: boolean) {
    setSettingError(null);
    setPendingShowAll(next);
    try {
      await setShowCompletedJobs(next);
    } catch (caught: unknown) {
      setSettingError(jobErrorMessage(caught, "Unable to save this setting."));
      setPendingShowAll(null);
      return;
    }

    try {
      // The API applies the 24 hour rule from the saved setting, so ask it again.
      setCompletedJobs(await fetchJobs("completed"));
    } catch (caught: unknown) {
      setSettingError(
        jobErrorMessage(
          caught,
          "Saved, but unable to refresh the completed jobs.",
        ),
      );
    } finally {
      setPendingShowAll(null);
    }
  }

  async function handleJobListSortChange(next: JobListSort) {
    if (next === jobListSort) {
      return;
    }

    setSettingError(null);
    setPendingJobListSort(next);
    try {
      await setJobListSort(next);
    } catch (caught: unknown) {
      setSettingError(jobErrorMessage(caught, "Unable to save this setting."));
      setPendingJobListSort(null);
      return;
    }

    try {
      // Ordering is applied by the API from the saved setting.
      const [nextActive, nextCompleted] = await Promise.all([
        fetchJobs("active"),
        fetchJobs("completed"),
      ]);
      setActiveJobs(nextActive);
      setCompletedJobs(nextCompleted);
    } catch (caught: unknown) {
      setSettingError(
        jobErrorMessage(caught, "Saved, but unable to refresh the job lists."),
      );
    } finally {
      setPendingJobListSort(null);
    }
  }

  async function handleJobListSortDirectionChange(next: JobListSortDirection) {
    if (next === jobListSortDirection) {
      return;
    }

    setSettingError(null);
    setPendingJobListSortDirection(next);
    try {
      await setJobListSortDirection(next);
    } catch (caught: unknown) {
      setSettingError(jobErrorMessage(caught, "Unable to save this setting."));
      setPendingJobListSortDirection(null);
      return;
    }

    try {
      // Ordering is applied by the API from the saved setting.
      const [nextActive, nextCompleted] = await Promise.all([
        fetchJobs("active"),
        fetchJobs("completed"),
      ]);
      setActiveJobs(nextActive);
      setCompletedJobs(nextCompleted);
    } catch (caught: unknown) {
      setSettingError(
        jobErrorMessage(caught, "Saved, but unable to refresh the job lists."),
      );
    } finally {
      setPendingJobListSortDirection(null);
    }
  }

  async function handleJobListLayoutChange(next: JobListLayout) {
    if (next === jobListLayout) {
      return;
    }

    setSettingError(null);
    setPendingJobListLayout(next);
    try {
      await setJobListLayout(next);
    } catch (caught: unknown) {
      setSettingError(jobErrorMessage(caught, "Unable to save this setting."));
      setPendingJobListLayout(null);
      return;
    }

    setPendingJobListLayout(null);
  }

  function handleScopeChange(next: ListScope) {
    setListScope(next);
    setStatusFilter("All");
  }

  const createdLabel = createdNotice
    ? displayJobReference(createdNotice)
    : null;

  const sourceJobs = listScope === "completed" ? completedJobs : activeJobs;
  const visibleJobs = sourceJobs.filter(
    (job) =>
      matchesStatusFilter(job, statusFilter) && matchesSearch(searchQuery, job),
  );
  const statusOptions =
    listScope === "completed"
      ? COMPLETED_STATUS_OPTIONS
      : ACTIVE_STATUS_OPTIONS;
  const sectionLabel =
    listScope === "completed" ? "Completed jobs" : "Current jobs";

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-[1.75rem] font-extrabold text-bb-gray-900">
            Jobs
          </h1>
          <p className="text-base text-bb-gray-700">
            See what needs doing and keep each job moving.
          </p>
        </div>
        {canCreate && (
          <Button
            render={<Link to="/jobs/new" />}
            nativeButton={false}
            className="h-12 gap-2 rounded-bb-button px-5 text-base font-bold"
          >
            <Plus aria-hidden="true" />
            New job
          </Button>
        )}
      </header>

      {createdLabel ? (
        <div
          role="status"
          className="rounded-xl border border-bb-success bg-bb-success-light px-4 py-3 text-base text-bb-success"
        >
          Job {createdLabel} created.
        </div>
      ) : null}

      <div
        role="tablist"
        aria-label="Job list scope"
        className="flex gap-6 border-b border-bb-gray-200"
      >
        {(
          [
            {
              scope: "active" as const,
              label: `All active jobs (${activeJobs.length})`,
            },
            {
              scope: "completed" as const,
              label: `Completed (${completedJobs.length})`,
            },
          ] as const
        ).map((tab) => {
          const isActive = listScope === tab.scope;
          return (
            <button
              key={tab.scope}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => handleScopeChange(tab.scope)}
              className={cn(
                "-mb-px border-b-2 px-1 pb-3 text-base font-semibold transition-colors focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-bb-navy-light",
                isActive
                  ? "border-bb-cta text-bb-cta"
                  : "border-transparent text-bb-gray-700 hover:text-bb-gray-900",
              )}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div className="flex flex-col gap-4 lg:flex-row lg:items-end">
        <div className="min-w-0 flex-1 space-y-2">
          <Label
            htmlFor="job-search"
            className="text-base font-medium text-bb-gray-900"
          >
            Search by job reference or location
          </Label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-bb-gray-500"
              aria-hidden="true"
            />
            <Input
              id="job-search"
              type="search"
              placeholder="For example, JB-1041 or Morriston"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              className="h-12 border-bb-gray-300 bg-bb-white pl-10 text-base"
            />
          </div>
        </div>
        <div className="w-full space-y-2 lg:w-56">
          <Label
            htmlFor="job-status-filter"
            className="text-base font-medium text-bb-gray-900"
          >
            Job status
          </Label>
          <select
            id="job-status-filter"
            value={statusFilter}
            onChange={(event) =>
              setStatusFilter(event.target.value as StatusFilter)
            }
            className="flex h-12 w-full rounded-lg border border-bb-gray-300 bg-bb-white px-3 text-base text-bb-gray-900 outline-none focus-visible:border-bb-navy-light focus-visible:ring-3 focus-visible:ring-bb-navy-light"
          >
            {statusOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
        <div className="w-full space-y-2 lg:w-56">
          <Label
            htmlFor="job-list-sort"
            className="text-base font-medium text-bb-gray-900"
          >
            Sort by
          </Label>
          <select
            id="job-list-sort"
            value={jobListSort}
            disabled={pendingJobListSort !== null}
            onChange={(event) =>
              void handleJobListSortChange(event.target.value as JobListSort)
            }
            className="flex h-12 w-full rounded-lg border border-bb-gray-300 bg-bb-white px-3 text-base text-bb-gray-900 outline-none focus-visible:border-bb-navy-light focus-visible:ring-3 focus-visible:ring-bb-navy-light disabled:opacity-60"
          >
            <option value="createdAt">Date created</option>
            <option value="updatedAt">Last updated</option>
          </select>
        </div>
        <div className="w-full space-y-2 lg:w-56">
          <Label
            htmlFor="job-list-order"
            className="text-base font-medium text-bb-gray-900"
          >
            Order
          </Label>
          <select
            id="job-list-order"
            value={jobListSortDirection}
            disabled={pendingJobListSortDirection !== null}
            onChange={(event) =>
              void handleJobListSortDirectionChange(
                event.target.value as JobListSortDirection,
              )
            }
            className="flex h-12 w-full rounded-lg border border-bb-gray-300 bg-bb-white px-3 text-base text-bb-gray-900 outline-none focus-visible:border-bb-navy-light focus-visible:ring-3 focus-visible:ring-bb-navy-light disabled:opacity-60"
          >
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
          </select>
        </div>
        <div className="space-y-2">
          <p className="text-base font-medium text-bb-gray-900">Layout</p>
          <fieldset
            aria-label="Job layout"
            className="m-0 flex h-12 overflow-hidden rounded-lg border border-bb-gray-300 bg-bb-white p-0"
          >
            <button
              type="button"
              aria-label="List layout"
              aria-pressed={jobListLayout === "list"}
              disabled={pendingJobListLayout !== null}
              onClick={() => void handleJobListLayoutChange("list")}
              className={cn(
                "inline-flex min-w-12 flex-1 items-center justify-center border-r border-bb-gray-300 px-3 transition-colors focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-bb-navy-light focus-visible:ring-inset disabled:opacity-60",
                jobListLayout === "list"
                  ? "bg-bb-primary-light text-bb-cta"
                  : "text-bb-gray-500 hover:text-bb-gray-900",
              )}
            >
              <LayoutList className="size-5" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="Cards layout"
              aria-pressed={jobListLayout === "cards"}
              disabled={pendingJobListLayout !== null}
              onClick={() => void handleJobListLayoutChange("cards")}
              className={cn(
                "inline-flex min-w-12 flex-1 items-center justify-center px-3 transition-colors focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-bb-navy-light focus-visible:ring-inset disabled:opacity-60",
                jobListLayout === "cards"
                  ? "bg-bb-primary-light text-bb-cta"
                  : "text-bb-gray-500 hover:text-bb-gray-900",
              )}
            >
              <LayoutGrid className="size-5" aria-hidden="true" />
            </button>
          </fieldset>
        </div>
      </div>
      {settingError ? (
        <p role="alert" className="text-sm font-medium text-bb-error">
          {settingError}
        </p>
      ) : null}

      {listScope === "completed" ? (
        <div className="flex items-center justify-between gap-4 rounded-bb-card bg-bb-white px-4 py-3 ring-1 ring-bb-gray-200">
          <div className="space-y-0.5">
            <Label
              htmlFor="show-all-completed-jobs"
              className="text-bb-gray-700"
            >
              Show all previous jobs
            </Label>
            <p className="text-sm text-bb-gray-500">
              Completed jobs are hidden after 24 hours. This is saved for you
              only.
            </p>
          </div>
          <Switch
            id="show-all-completed-jobs"
            checked={showAllCompleted}
            disabled={pendingShowAll !== null}
            onCheckedChange={(checked) =>
              void handleShowAllCompletedChange(checked)
            }
          />
        </div>
      ) : null}

      <JobsBoard
        isLoading={isLoading}
        error={error}
        jobs={visibleJobs}
        emptyMessage={emptyMessage(
          listScope,
          sourceJobs.length > 0,
          showAllCompleted,
        )}
        sectionLabel={sectionLabel}
        layout={jobListLayout}
      />
    </div>
  );
}
