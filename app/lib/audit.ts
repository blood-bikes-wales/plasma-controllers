import { ApiError, apiFetch } from "~/lib/api-client";
import { isRole, type Role, roleLabel } from "~/lib/roles";

export const AUDIT_UNAVAILABLE_MESSAGE = "The audit log is not available yet.";

export type AuditEntityType = "job" | "shift" | "bike";

export type AuditUser = {
  id: string | null;
  name: string | null;
  roles: string[];
};

export type AuditEntity = {
  type: string;
  id: string;
};

export type AuditEntry = {
  id: string;
  occurredAt: string;
  action: string;
  user: AuditUser;
  description: string;
  entity: AuditEntity | null;
  operationId: string;
  details: Record<string, unknown>;
};

export type AuditPage = {
  data: AuditEntry[];
  meta: { nextCursor: string | null };
};

export type AuditFilters = {
  entityType?: AuditEntityType;
  from?: string;
  to?: string;
  cursor?: string;
  limit?: number;
};

const LOCAL_DATE = /^\d{4}-\d{2}-\d{2}$/;

const ENTITY_LABELS: Record<AuditEntityType, string> = {
  job: "Job",
  shift: "Shift",
  bike: "Bike",
};

function buildQuery(params: Record<string, string | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (!value?.trim()) {
      continue;
    }
    search.set(key, value.trim());
  }

  const query = search.toString();
  if (!query) {
    return "";
  }

  return `?${query}`;
}

/** Path for `GET /audit`, omitting blank filters. */
export function auditRequestPath(filters: AuditFilters = {}): string {
  return `/audit${buildQuery({
    limit: filters.limit === undefined ? undefined : String(filters.limit),
    cursor: filters.cursor,
    entityType: filters.entityType,
    from: filters.from,
    to: filters.to,
  })}`;
}

function isAuditPage(body: unknown): body is AuditPage {
  if (typeof body !== "object" || body === null) {
    return false;
  }

  const page = body as { data?: unknown; meta?: { nextCursor?: unknown } };
  return (
    Array.isArray(page.data) &&
    typeof page.meta === "object" &&
    page.meta !== null &&
    (page.meta.nextCursor === null || typeof page.meta.nextCursor === "string")
  );
}

export async function fetchAuditPage(
  filters: AuditFilters = {},
): Promise<AuditPage> {
  const body = await apiFetch<unknown>(auditRequestPath(filters));
  if (!isAuditPage(body)) {
    throw new Error("The audit log response was not valid.");
  }

  return body;
}

export function auditErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError && error.status === 404) {
    return AUDIT_UNAVAILABLE_MESSAGE;
  }

  if (error instanceof ApiError && error.message.length > 0) {
    return error.message;
  }

  if (error instanceof Error && error.message.length > 0) {
    return error.message;
  }

  return fallback;
}

/**
 * Parse an audit timestamp. Some browsers reject more than three fractional
 * digits, so fall back to milliseconds when the full value is invalid.
 */
export function parseAuditTimestamp(value: string): Date {
  const parsed = new Date(value);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed;
  }

  const trimmed = value.replace(
    /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})\.(\d{3})\d+(Z|[+-]\d{2}:\d{2})$/,
    "$1.$2$3",
  );
  return new Date(trimmed);
}

/** Local date and time, including the year, for an audit entry. */
export function formatAuditOccurredAt(value: string): string {
  const date = parseAuditTimestamp(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function localDateParts(
  date: string,
): { year: number; month: number; day: number } | null {
  if (!LOCAL_DATE.test(date)) {
    return null;
  }

  const [year, month, day] = date.split("-").map(Number);
  const start = new Date(year, month - 1, day);
  if (
    start.getFullYear() !== year ||
    start.getMonth() !== month - 1 ||
    start.getDate() !== day
  ) {
    return null;
  }

  return { year, month, day };
}

/** Start of a local calendar day, as a UTC ISO instant. */
export function startOfLocalDayIso(date: string): string | null {
  const parts = localDateParts(date);
  if (!parts) {
    return null;
  }

  return new Date(parts.year, parts.month - 1, parts.day).toISOString();
}

/** Start of the following local calendar day, as a UTC ISO instant. */
export function startOfNextLocalDayIso(date: string): string | null {
  const parts = localDateParts(date);
  if (!parts) {
    return null;
  }

  return new Date(parts.year, parts.month - 1, parts.day + 1).toISOString();
}

export function auditDateRangeProblem(
  fromDate: string,
  toDate: string,
): string | null {
  if (fromDate && !localDateParts(fromDate)) {
    return "Enter a valid from date.";
  }

  if (toDate && !localDateParts(toDate)) {
    return "Enter a valid to date.";
  }

  if (fromDate && toDate && toDate < fromDate) {
    return "The to date must be on or after the from date.";
  }

  return null;
}

export function auditEntityLabel(type: string): string {
  if (type === "job" || type === "shift" || type === "bike") {
    return ENTITY_LABELS[type];
  }

  return type;
}

export function auditUserName(name: string | null | undefined): string {
  const trimmed = name?.trim();
  return trimmed ? trimmed : "Unknown user";
}

export function auditRoleLabels(roles: readonly string[]): string[] {
  return roles.filter(isRole).map((role: Role) => roleLabel(role));
}
