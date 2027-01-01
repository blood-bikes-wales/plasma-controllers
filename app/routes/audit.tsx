import { ScrollText } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";

import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import {
  type AuditEntityType,
  type AuditEntry,
  auditDateRangeProblem,
  auditEntityLabel,
  auditErrorMessage,
  auditRoleLabels,
  auditUserName,
  fetchAuditPage,
  formatAuditOccurredAt,
  startOfLocalDayIso,
  startOfNextLocalDayIso,
} from "~/lib/audit";
import { useAuth } from "~/lib/auth";
import { canViewAudit } from "~/lib/capabilities";
import { cn } from "~/lib/utils";

import type { Route } from "./+types/audit";

const ENTITY_FILTERS: { value: "" | AuditEntityType; label: string }[] = [
  { value: "", label: "All" },
  { value: "job", label: "Jobs" },
  { value: "shift", label: "Shifts" },
  { value: "bike", label: "Bikes" },
];

export function meta(_args: Route.MetaArgs) {
  return [{ title: "Audit log — Plasma Controller" }];
}

function filterTabClass(isActive: boolean) {
  if (isActive) {
    return "bg-bb-cta text-bb-white dark:bg-primary";
  }

  return "bg-bb-white text-bb-gray-700 ring-1 ring-bb-gray-200 hover:bg-bb-gray-50 dark:bg-card dark:text-bb-gray-300 dark:ring-bb-gray-700 dark:hover:bg-muted/50";
}

function requestFilters(
  entityType: "" | AuditEntityType,
  fromDate: string,
  toDate: string,
) {
  return {
    entityType: entityType || undefined,
    from: fromDate ? (startOfLocalDayIso(fromDate) ?? undefined) : undefined,
    to: toDate ? (startOfNextLocalDayIso(toDate) ?? undefined) : undefined,
  };
}

function AuditEntryCard({ entry }: { entry: AuditEntry }) {
  const roles = auditRoleLabels(entry.user.roles);
  const entity = entry.entity;

  return (
    <li className="rounded-bb-card bg-bb-white p-4 ring-1 ring-bb-gray-200 dark:bg-card dark:ring-bb-gray-700">
      <p className="text-sm text-bb-gray-500 dark:text-bb-gray-400">
        <time dateTime={entry.occurredAt}>
          {formatAuditOccurredAt(entry.occurredAt)}
        </time>
      </p>
      <p className="mt-1 text-base font-semibold text-bb-gray-900 dark:text-bb-gray-100">
        {entry.description}
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <p className="text-sm text-bb-gray-700 dark:text-bb-gray-300">
          {auditUserName(entry.user.name)}
        </p>
        {roles.map((role) => (
          <Badge key={role} variant="secondary">
            {role}
          </Badge>
        ))}
      </div>
      {entity ? (
        <div className="mt-2 flex flex-wrap items-center gap-3 text-sm text-bb-gray-600 dark:text-bb-gray-400">
          <p>
            {auditEntityLabel(entity.type)} {entity.id}
          </p>
          {entity.type === "job" ? (
            <Link
              to={`/jobs/${entity.id}`}
              className="font-semibold text-bb-cta hover:underline dark:text-primary"
            >
              View job
            </Link>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

export default function AuditPage() {
  const { activeRole } = useAuth();
  const canView = canViewAudit(activeRole);

  const [entityType, setEntityType] = useState<"" | AuditEntityType>("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const rangeProblem = auditDateRangeProblem(fromDate, toDate);

  // biome-ignore lint/correctness/useExhaustiveDependencies: reloadKey only exists to re-run this fetch ("Try again").
  useEffect(() => {
    if (!canView || rangeProblem) {
      setIsLoading(false);
      setEntries([]);
      setNextCursor(null);
      return;
    }

    let cancelled = false;
    setIsLoading(true);
    setEntries([]);
    setNextCursor(null);
    setLoadError(null);
    setLoadMoreError(null);

    void fetchAuditPage(requestFilters(entityType, fromDate, toDate))
      .then((page) => {
        if (!cancelled) {
          setEntries(page.data);
          setNextCursor(page.meta.nextCursor);
          setLoadError(null);
        }
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setEntries([]);
          setNextCursor(null);
          setLoadError(
            auditErrorMessage(caught, "Unable to load the audit log."),
          );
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
  }, [canView, entityType, fromDate, toDate, rangeProblem, reloadKey]);

  async function loadOlderEntries() {
    if (!nextCursor || isLoadingMore) {
      return;
    }

    setIsLoadingMore(true);
    setLoadMoreError(null);

    try {
      const page = await fetchAuditPage({
        ...requestFilters(entityType, fromDate, toDate),
        cursor: nextCursor,
      });
      setEntries((current) => [...current, ...page.data]);
      setNextCursor(page.meta.nextCursor);
    } catch (caught: unknown) {
      setLoadMoreError(
        auditErrorMessage(caught, "Unable to load older audit entries."),
      );
    } finally {
      setIsLoadingMore(false);
    }
  }

  if (!canView) {
    return (
      <div className="space-y-4 px-5 py-6">
        <h1 className="text-2xl font-extrabold text-bb-gray-900 dark:text-bb-gray-100">
          Audit log
        </h1>
        <p className="text-sm text-bb-gray-600 dark:text-bb-gray-300">
          You do not have permission to view the audit log.
        </p>
      </div>
    );
  }

  const filtersActive = entityType !== "" || fromDate !== "" || toDate !== "";

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="space-y-4 px-5 pb-5 pt-6">
        <div>
          <div className="flex items-center gap-2">
            <ScrollText className="size-6 text-bb-cta dark:text-primary" />
            <h1 className="text-2xl font-extrabold text-bb-gray-900 dark:text-bb-gray-100">
              Audit log
            </h1>
          </div>
          <p className="mt-1 text-sm text-bb-gray-500 dark:text-bb-gray-400">
            A read-only trail of job, shift, and bike actions, newest first.
            Entries are kept for six months.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {ENTITY_FILTERS.map((filter) => (
            <button
              key={filter.label}
              type="button"
              aria-pressed={entityType === filter.value}
              className={cn(
                "rounded-full px-4 py-2 text-sm font-semibold transition-opacity",
                filterTabClass(entityType === filter.value),
              )}
              onClick={() => setEntityType(filter.value)}
            >
              {filter.label}
            </button>
          ))}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-2">
            <Label
              htmlFor="audit-from-date"
              className="text-bb-gray-700 dark:text-bb-gray-300"
            >
              From
            </Label>
            <Input
              id="audit-from-date"
              type="date"
              value={fromDate}
              onChange={(event) => setFromDate(event.target.value)}
              className="h-11 text-base dark:bg-input/30"
            />
          </div>
          <div className="space-y-2">
            <Label
              htmlFor="audit-to-date"
              className="text-bb-gray-700 dark:text-bb-gray-300"
            >
              To
            </Label>
            <Input
              id="audit-to-date"
              type="date"
              value={toDate}
              onChange={(event) => setToDate(event.target.value)}
              className="h-11 text-base dark:bg-input/30"
            />
          </div>
        </div>

        {rangeProblem ? (
          <p role="alert" className="text-sm font-medium text-bb-error">
            {rangeProblem}
          </p>
        ) : null}

        {loadError ? (
          <div className="flex flex-wrap items-center gap-3">
            <p role="alert" className="text-sm font-medium text-bb-error">
              {loadError}
            </p>
            <Button
              type="button"
              variant="outline"
              className="h-11 rounded-bb-button px-4"
              disabled={isLoading}
              onClick={() => setReloadKey((count) => count + 1)}
            >
              Try again
            </Button>
          </div>
        ) : null}

        {isLoading ? (
          <p className="text-sm text-bb-gray-500 dark:text-bb-gray-400">
            Loading audit entries…
          </p>
        ) : null}

        {!isLoading && !loadError && !rangeProblem && entries.length === 0 ? (
          <p className="text-sm text-bb-gray-500 dark:text-bb-gray-400">
            {filtersActive
              ? "No audit entries match the current filters."
              : "No audit entries yet."}
          </p>
        ) : null}

        {entries.length > 0 ? (
          <ol className="space-y-3">
            {entries.map((entry) => (
              <AuditEntryCard key={entry.id} entry={entry} />
            ))}
          </ol>
        ) : null}

        {loadMoreError ? (
          <div className="flex flex-wrap items-center gap-3">
            <p role="alert" className="text-sm font-medium text-bb-error">
              {loadMoreError}
            </p>
            <Button
              type="button"
              variant="outline"
              className="h-11 rounded-bb-button px-4"
              disabled={isLoadingMore}
              onClick={() => void loadOlderEntries()}
            >
              Try again
            </Button>
          </div>
        ) : null}

        {nextCursor && !loadError ? (
          <Button
            type="button"
            variant="outline"
            className="h-11 rounded-bb-button px-4"
            disabled={isLoading || isLoadingMore}
            onClick={() => void loadOlderEntries()}
          >
            {isLoadingMore ? "Loading older entries…" : "Load older entries"}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
