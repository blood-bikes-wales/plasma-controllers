import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "~/lib/api-client";
import {
  AUDIT_UNAVAILABLE_MESSAGE,
  auditDateRangeProblem,
  auditErrorMessage,
  auditRequestPath,
  auditRoleLabels,
  auditUserName,
  fetchAuditPage,
  formatAuditOccurredAt,
  parseAuditTimestamp,
  startOfLocalDayIso,
  startOfNextLocalDayIso,
} from "~/lib/audit";
import { setAuthToken } from "~/lib/auth-token";

import { newestAuditEntry } from "../../tests/audit-fixtures";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("auditRequestPath", () => {
  it("omits blank filters and includes the cursor", () => {
    expect(auditRequestPath()).toBe("/audit");
    expect(
      auditRequestPath({
        entityType: "job",
        from: "2027-01-01T00:00:00.000Z",
        to: "",
        cursor: "abc",
        limit: 50,
      }),
    ).toBe(
      "/audit?limit=50&cursor=abc&entityType=job&from=2027-01-01T00%3A00%3A00.000Z",
    );
  });
});

describe("local date bounds", () => {
  it("turns an inclusive local day into the API from and exclusive to", () => {
    expect(startOfLocalDayIso("2027-01-01")).toBe(
      new Date(2027, 0, 1).toISOString(),
    );
    expect(startOfNextLocalDayIso("2027-01-01")).toBe(
      new Date(2027, 0, 2).toISOString(),
    );
  });

  it("rejects a reversed or invalid range", () => {
    expect(auditDateRangeProblem("2027-01-02", "2027-01-01")).toBe(
      "The to date must be on or after the from date.",
    );
    expect(auditDateRangeProblem("2027-02-31", "")).toBe(
      "Enter a valid from date.",
    );
    expect(auditDateRangeProblem("2027-01-01", "2027-01-01")).toBeNull();
  });
});

describe("formatAuditOccurredAt", () => {
  it("shows the local date and time, including the year", () => {
    const expected = new Date("2027-01-01T12:00:00.123Z").toLocaleString(
      "en-GB",
      {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      },
    );

    expect(formatAuditOccurredAt("2027-01-01T12:00:00.123456Z")).toBe(expected);
    expect(expected).toContain("2027");
  });

  it("trims a six-digit fraction when the browser rejects it", () => {
    const OriginalDate = globalThis.Date;
    class DateRejectingMicroseconds extends OriginalDate {
      constructor(value?: string | number | Date) {
        if (typeof value === "string" && /\.\d{6}Z$/.test(value)) {
          super(Number.NaN);
          return;
        }
        super(value as string);
      }
    }

    vi.stubGlobal("Date", DateRejectingMicroseconds);
    const parsed = parseAuditTimestamp("2027-01-01T12:00:00.123456Z");
    expect(Number.isNaN(parsed.getTime())).toBe(false);
    expect(parsed.toISOString()).toBe("2027-01-01T12:00:00.123Z");
    vi.stubGlobal("Date", OriginalDate);
  });
});

describe("audit display helpers", () => {
  it("names a missing user and labels known roles", () => {
    expect(auditUserName(null)).toBe("Unknown user");
    expect(auditUserName("  ")).toBe("Unknown user");
    expect(auditRoleLabels(["controller", "unknown"])).toEqual(["Controller"]);
  });

  it("uses the unavailable message for a 404", () => {
    expect(
      auditErrorMessage(new ApiError(404, "Not found"), "Unable to load."),
    ).toBe(AUDIT_UNAVAILABLE_MESSAGE);
  });
});

describe("fetchAuditPage", () => {
  it("requests the audit trail with the stored token", async () => {
    setAuthToken("test-google-id-token");
    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          data: [newestAuditEntry],
          meta: { nextCursor: null },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const page = await fetchAuditPage({ entityType: "bike", cursor: "next" });

    expect(page.data).toHaveLength(1);
    expect(page.meta.nextCursor).toBeNull();
    const url = String(fetchMock.mock.calls[0]?.[0]);
    expect(url).toContain("/audit?cursor=next&entityType=bike");
  });
});
