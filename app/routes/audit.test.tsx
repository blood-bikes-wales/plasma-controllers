import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { formatAuditOccurredAt } from "~/lib/audit";
import { Role } from "~/lib/roles";
import AuditPage, { meta } from "~/routes/audit";

import {
  bikeAuditEntry,
  JOB_ID,
  newestAuditEntry,
  olderAuditEntry,
  shiftAuditEntry,
} from "../../tests/audit-fixtures";
import { mockAuthUser } from "../../tests/auth-fixtures";
import { renderWithRouter } from "../../tests/test-utils";

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function auditRoutes() {
  return [{ path: "/audit", Component: AuditPage }];
}

function stubAuditFetch(
  handler: (url: URL) => Response | Promise<Response>,
  roles: Role[] = [Role.Trustee],
) {
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input), "http://localhost");
    if (url.pathname.endsWith("/me")) {
      return jsonResponse({ ...mockAuthUser, roles });
    }
    if (url.pathname.endsWith("/audit")) {
      return handler(url);
    }
    return jsonResponse({ message: "Not found" }, 404);
  });
}

describe("AuditPage", () => {
  it("sets the page title", () => {
    expect(meta({} as never)).toEqual([
      { title: "Audit log — Plasma Controller" },
    ]);
  });

  it("lists entries newest first with the required fields", async () => {
    const fetchStub = stubAuditFetch(() =>
      jsonResponse({
        data: [newestAuditEntry, shiftAuditEntry, bikeAuditEntry],
        meta: { nextCursor: null },
      }),
    );

    renderWithRouter(auditRoutes(), "/audit", {
      authenticated: true,
      user: { ...mockAuthUser, roles: [Role.Trustee] },
      fetchStub,
    });

    expect(
      await screen.findByText("Cancelled job JN-2042 (Hospital cancelled)"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Audit log" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(formatAuditOccurredAt(newestAuditEntry.occurredAt)),
    ).toBeInTheDocument();
    expect(screen.getByText("Alex Controller")).toBeInTheDocument();
    expect(screen.getAllByText("Controller").length).toBeGreaterThan(0);
    expect(screen.getByText(`Job ${JOB_ID}`)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View job" })).toHaveAttribute(
      "href",
      `/jobs/${JOB_ID}`,
    );
    expect(screen.getByText("Unknown user")).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "View shift" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /edit|delete|export/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Load older entries" }),
    ).not.toBeInTheDocument();

    const descriptions = screen
      .getAllByRole("listitem")
      .map(
        (item) => within(item).getByText(/Cancelled|Logged|Added/).textContent,
      );
    expect(descriptions).toEqual([
      "Cancelled job JN-2042 (Hospital cancelled)",
      "Logged a rider on with bike CF12 ABC",
      "Added bike CF12 ABC",
    ]);
  });

  it("appends older entries from the next cursor", async () => {
    const user = userEvent.setup();
    const fetchStub = stubAuditFetch((url) => {
      if (url.searchParams.get("cursor") === "older") {
        return jsonResponse({
          data: [olderAuditEntry],
          meta: { nextCursor: null },
        });
      }

      return jsonResponse({
        data: [newestAuditEntry],
        meta: { nextCursor: "older" },
      });
    });

    renderWithRouter(auditRoutes(), "/audit", {
      authenticated: true,
      user: { ...mockAuthUser, roles: [Role.Trustee] },
      fetchStub,
    });

    expect(
      await screen.findByText("Cancelled job JN-2042 (Hospital cancelled)"),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: "Load older entries" }),
    );

    expect(await screen.findByText("Created job JN-2001")).toBeInTheDocument();
    expect(
      screen.getByText("Cancelled job JN-2042 (Hospital cancelled)"),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Load older entries" }),
    ).not.toBeInTheDocument();
  });

  it("reloads from the first page when a filter changes", async () => {
    const user = userEvent.setup();
    const fetchStub = stubAuditFetch((url) => {
      if (url.searchParams.get("entityType") === "bike") {
        return jsonResponse({
          data: [bikeAuditEntry],
          meta: { nextCursor: null },
        });
      }

      return jsonResponse({
        data: [newestAuditEntry],
        meta: { nextCursor: null },
      });
    });

    renderWithRouter(auditRoutes(), "/audit", {
      authenticated: true,
      user: { ...mockAuthUser, roles: [Role.Admin] },
      fetchStub,
    });

    expect(
      await screen.findByText("Cancelled job JN-2042 (Hospital cancelled)"),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Bikes" }));

    expect(await screen.findByText("Added bike CF12 ABC")).toBeInTheDocument();
    expect(
      screen.queryByText("Cancelled job JN-2042 (Hospital cancelled)"),
    ).not.toBeInTheDocument();

    await waitFor(() => {
      const auditCalls = fetchStub.mock.calls
        .map((call) => String(call[0]))
        .filter((url) => url.includes("/audit"));
      expect(auditCalls.some((url) => url.includes("entityType=bike"))).toBe(
        true,
      );
    });
  });

  it("sends an inclusive local date range", async () => {
    const user = userEvent.setup();
    const fetchStub = stubAuditFetch(() =>
      jsonResponse({ data: [], meta: { nextCursor: null } }),
    );

    renderWithRouter(auditRoutes(), "/audit", {
      authenticated: true,
      user: { ...mockAuthUser, roles: [Role.Trustee] },
      fetchStub,
    });

    await screen.findByText("No audit entries yet.");

    await user.type(screen.getByLabelText("From"), "2027-01-01");
    await user.type(screen.getByLabelText("To"), "2027-01-01");

    const from = new Date(2027, 0, 1).toISOString();
    const to = new Date(2027, 0, 2).toISOString();

    await waitFor(() => {
      const auditCalls = fetchStub.mock.calls
        .map((call) => String(call[0]))
        .filter((url) => url.includes("/audit?"));
      expect(
        auditCalls.some(
          (url) =>
            url.includes(`from=${encodeURIComponent(from)}`) &&
            url.includes(`to=${encodeURIComponent(to)}`),
        ),
      ).toBe(true);
    });
  });

  it("shows the empty state", async () => {
    renderWithRouter(auditRoutes(), "/audit", {
      authenticated: true,
      user: { ...mockAuthUser, roles: [Role.Trustee] },
      fetchStub: stubAuditFetch(() =>
        jsonResponse({ data: [], meta: { nextCursor: null } }),
      ),
    });

    expect(
      await screen.findByText("No audit entries yet."),
    ).toBeInTheDocument();
  });

  it("retries after a load error", async () => {
    const user = userEvent.setup();
    let attempts = 0;
    const fetchStub = stubAuditFetch(() => {
      attempts += 1;
      if (attempts === 1) {
        return jsonResponse({ message: "Server error." }, 500);
      }
      return jsonResponse({
        data: [newestAuditEntry],
        meta: { nextCursor: null },
      });
    });

    renderWithRouter(auditRoutes(), "/audit", {
      authenticated: true,
      user: { ...mockAuthUser, roles: [Role.Trustee] },
      fetchStub,
    });

    expect(await screen.findByRole("alert")).toHaveTextContent("Server error.");
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(
      await screen.findByText("Cancelled job JN-2042 (Hospital cancelled)"),
    ).toBeInTheDocument();
  });

  it("explains when the audit log is not available yet", async () => {
    renderWithRouter(auditRoutes(), "/audit", {
      authenticated: true,
      user: { ...mockAuthUser, roles: [Role.Trustee] },
      fetchStub: stubAuditFetch(() =>
        jsonResponse({ message: "Not found" }, 404),
      ),
    });

    expect(
      await screen.findByText("The audit log is not available yet."),
    ).toBeInTheDocument();
  });

  it("refuses the page for a controller", async () => {
    renderWithRouter(auditRoutes(), "/audit", {
      authenticated: true,
      user: { ...mockAuthUser, roles: [Role.Controller] },
      fetchStub: stubAuditFetch(
        () => jsonResponse({ data: [], meta: { nextCursor: null } }),
        [Role.Controller],
      ),
    });

    expect(
      await screen.findByText(
        "You do not have permission to view the audit log.",
      ),
    ).toBeInTheDocument();
  });
});
