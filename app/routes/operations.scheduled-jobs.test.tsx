import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AuthProvider } from "~/lib/auth";
import { clearAuthToken, setAuthToken } from "~/lib/auth-token";
import { Role } from "~/lib/roles";
import type { ScheduledJobSchedule } from "~/lib/scheduled-job-schedules";

import { mockAuthUser } from "../../tests/auth-fixtures";
import OperationsScheduledJobsPage, { meta } from "./operations.scheduled-jobs";

function sampleSchedule(
  overrides: Partial<ScheduledJobSchedule> = {},
): ScheduledJobSchedule {
  return {
    id: "s1",
    name: "Weekday milk run",
    active: true,
    recurrence: {
      days: ["monday", "tuesday", "wednesday", "thursday", "friday"],
      bankHolidays: false,
      onDate: null,
    },
    rotaTitle: null,
    serviceAreas: ["CF"],
    jobs: [
      {
        id: "j1",
        jobType: "standard",
        pickupTime: "09:00",
        sender: { name: "Milk Bank", phone: "02920747747", organisation: null },
        mother: null,
        milkMillilitres: null,
        isBereavement: false,
        collection: {
          placeId: "place-collect",
          address: "University Hospital Wales",
          postcode: "CF14 4XW",
          latitude: 51.5,
          longitude: -3.2,
          notes: null,
          bloodBikeGroupId: null,
        },
        delivery: {
          placeId: "place-deliver",
          address: "Milk Bank HQ",
          postcode: "CF10 1AA",
          latitude: 51.48,
          longitude: -3.18,
          notes: null,
          bloodBikeGroupId: null,
        },
        contents: "Samples - Bloods",
        otherContents: null,
      },
    ],
    createdAt: "2026-12-01T09:00:00Z",
    ...overrides,
  };
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/** An in-memory stand-in for the API's /jobs/recurring, /service-areas,
 * /job-contents and /blood-bike-groups endpoints. */
function stubFetch(
  roles: Role[] = [Role.Trustee],
  schedules: ScheduledJobSchedule[] = [sampleSchedule()],
) {
  const entries = [...schedules];

  const handler = vi.fn(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method?.toUpperCase() ?? "GET";

      if (url.includes("/me")) {
        return jsonResponse({ ...mockAuthUser, roles });
      }

      if (url.endsWith("/service-areas") && method === "GET") {
        return jsonResponse({
          data: [{ code: "CF", name: "Cardiff area" }],
        });
      }

      if (url.endsWith("/job-contents") && method === "GET") {
        return jsonResponse({
          data: [
            { id: "c1", name: "Samples - Bloods", active: true },
            { id: "c2", name: "Milk", active: true },
          ],
        });
      }

      if (url.endsWith("/blood-bike-groups") && method === "GET") {
        return jsonResponse({ data: [] });
      }

      if (url.endsWith("/jobs/recurring") && method === "GET") {
        return jsonResponse({ data: entries });
      }

      const match = url.match(/\/jobs\/recurring\/([\w-]+)$/);
      if (match && method === "PATCH") {
        const entry = entries.find((e) => e.id === match[1]);
        if (!entry) {
          return jsonResponse({ message: "Not found" }, 404);
        }
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        if ("active" in body) {
          entry.active = body.active as boolean;
        }
        if ("name" in body) {
          entry.name = body.name as string;
        }
        return jsonResponse(entry);
      }

      if (match && method === "DELETE") {
        const index = entries.findIndex((e) => e.id === match[1]);
        if (index !== -1) {
          entries.splice(index, 1);
        }
        return new Response(null, { status: 204 });
      }

      return jsonResponse({ message: "Not found" }, 404);
    },
  );

  return handler;
}

function renderPage() {
  const router = createMemoryRouter(
    [
      {
        path: "/operations/scheduled-jobs",
        element: (
          <AuthProvider>
            <OperationsScheduledJobsPage />
          </AuthProvider>
        ),
      },
    ],
    { initialEntries: ["/operations/scheduled-jobs"] },
  );

  return render(<RouterProvider router={router} />);
}

afterEach(() => {
  clearAuthToken();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("OperationsScheduledJobsPage", () => {
  it("exports page meta", () => {
    expect(meta({} as Parameters<typeof meta>[0])).toEqual([
      { title: "Scheduled runs — Plasma Controller" },
    ]);
  });

  it("denies controllers without loading the list", async () => {
    setAuthToken("test-google-id-token");
    const fetchStub = stubFetch([Role.Controller]);
    vi.stubGlobal("fetch", fetchStub);

    renderPage();

    expect(
      await screen.findByText(
        "You do not have permission to manage scheduled runs.",
      ),
    ).toBeInTheDocument();
    const urls = fetchStub.mock.calls.map(([input]) => String(input));
    expect(urls.some((url) => url.endsWith("/jobs/recurring"))).toBe(false);
  });

  it("lists a schedule with its recurrence, areas and job count", async () => {
    setAuthToken("test-google-id-token");
    vi.stubGlobal("fetch", stubFetch());

    renderPage();

    expect(await screen.findByText("Weekday milk run")).toBeInTheDocument();
    expect(screen.getByText("Weekdays")).toBeInTheDocument();
    expect(screen.getByText(/Cardiff area · 1 job/)).toBeInTheDocument();
  });

  it("also lets admins manage the list", async () => {
    setAuthToken("test-google-id-token");
    vi.stubGlobal("fetch", stubFetch([Role.Admin]));

    renderPage();

    expect(await screen.findByText("Weekday milk run")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Add scheduled run" }),
    ).toBeInTheDocument();
  });

  it("deactivates and reactivates a schedule", async () => {
    const user = userEvent.setup();
    setAuthToken("test-google-id-token");
    vi.stubGlobal("fetch", stubFetch());

    renderPage();
    await screen.findByText("Weekday milk run");

    await user.click(screen.getByRole("button", { name: "Deactivate" }));
    expect(
      await screen.findByText("Deactivated Weekday milk run."),
    ).toBeInTheDocument();
    expect(screen.getByText("Inactive")).toBeInTheDocument();

    await user.click(await screen.findByRole("button", { name: "Reactivate" }));
    expect(
      await screen.findByText("Reactivated Weekday milk run."),
    ).toBeInTheDocument();
  });

  it("deletes a schedule after confirming", async () => {
    const user = userEvent.setup();
    setAuthToken("test-google-id-token");
    vi.stubGlobal("fetch", stubFetch());
    vi.spyOn(window, "confirm").mockReturnValue(true);

    renderPage();
    await screen.findByText("Weekday milk run");

    await user.click(
      screen.getByRole("button", { name: "Delete Weekday milk run" }),
    );

    expect(
      await screen.findByText("Deleted Weekday milk run."),
    ).toBeInTheDocument();
    expect(screen.queryByText("Weekday milk run")).not.toBeInTheDocument();
  });

  it("does not delete when the confirmation is declined", async () => {
    const user = userEvent.setup();
    setAuthToken("test-google-id-token");
    const fetchStub = stubFetch();
    vi.stubGlobal("fetch", fetchStub);
    vi.spyOn(window, "confirm").mockReturnValue(false);

    renderPage();
    await screen.findByText("Weekday milk run");

    await user.click(
      screen.getByRole("button", { name: "Delete Weekday milk run" }),
    );

    expect(screen.getByText("Weekday milk run")).toBeInTheDocument();
    expect(
      fetchStub.mock.calls.some(([, init]) => init?.method === "DELETE"),
    ).toBe(false);
  });

  it("blocks saving an edit with a blank name", async () => {
    const user = userEvent.setup();
    setAuthToken("test-google-id-token");
    const fetchStub = stubFetch();
    vi.stubGlobal("fetch", fetchStub);

    renderPage();
    await screen.findByText("Weekday milk run");

    await user.click(screen.getByRole("button", { name: "Edit" }));
    const nameField = await screen.findByLabelText("Name");
    await user.clear(nameField);
    await user.click(
      screen.getByRole("button", { name: "Save scheduled run" }),
    );

    expect(
      await screen.findByText("Enter a name for the recurring run."),
    ).toBeInTheDocument();
    expect(
      fetchStub.mock.calls.some(([, init]) => init?.method === "PATCH"),
    ).toBe(false);
  });

  it("blocks saving a fixed job without a pickup time", async () => {
    const user = userEvent.setup();
    setAuthToken("test-google-id-token");
    const fetchStub = stubFetch();
    vi.stubGlobal("fetch", fetchStub);

    renderPage();
    await screen.findByText("Weekday milk run");

    await user.click(screen.getByRole("button", { name: "Edit" }));
    const pickup = await screen.findByLabelText("Pickup time");
    expect(pickup).toBeRequired();
    await user.clear(pickup);
    await user.click(
      screen.getByRole("button", { name: "Save scheduled run" }),
    );

    expect(
      await screen.findByText("Job 1: enter a pickup time."),
    ).toBeInTheDocument();
    expect(
      fetchStub.mock.calls.some(([, init]) => init?.method === "PATCH"),
    ).toBe(false);
  });

  it("asks for the Three Rings rota name the nightly run matches", async () => {
    const user = userEvent.setup();
    setAuthToken("test-google-id-token");
    vi.stubGlobal("fetch", stubFetch());

    renderPage();
    await screen.findByText("Weekday milk run");

    await user.click(screen.getByRole("button", { name: "Edit" }));
    const rota = await screen.findByLabelText(
      "Three Rings rota name (must match exactly, ignoring case)",
    );
    expect(rota).toHaveAccessibleDescription(
      /Without a rota name, the run is never created automatically\./,
    );
  });

  it("saves an edited schedule", async () => {
    const user = userEvent.setup();
    setAuthToken("test-google-id-token");
    const fetchStub = stubFetch();
    vi.stubGlobal("fetch", fetchStub);

    renderPage();
    await screen.findByText("Weekday milk run");

    await user.click(screen.getByRole("button", { name: "Edit" }));
    const nameField = await screen.findByLabelText("Name");
    await user.clear(nameField);
    await user.type(nameField, "Weekday and weekend milk run");
    await user.click(screen.getByLabelText("Saturdays"));
    await user.click(
      screen.getByRole("button", { name: "Save scheduled run" }),
    );

    expect(
      await screen.findByText("Saved Weekday and weekend milk run."),
    ).toBeInTheDocument();

    const patch = fetchStub.mock.calls.find(
      ([, init]) => init?.method === "PATCH",
    );
    expect(patch).toBeDefined();
    const body = JSON.parse(String(patch?.[1]?.body));
    expect(body.name).toBe("Weekday and weekend milk run");
    expect(body.runsDays).toEqual([
      "monday",
      "tuesday",
      "wednesday",
      "thursday",
      "friday",
      "saturday",
    ]);
    expect(body.jobs[0].pickupTime).toBe("09:00");
  });

  it("hides Milk on standard job rows and hides Contents on milk job rows", async () => {
    const user = userEvent.setup();
    setAuthToken("test-google-id-token");
    vi.stubGlobal("fetch", stubFetch());

    renderPage();
    await screen.findByText("Weekday milk run");

    await user.click(screen.getByRole("button", { name: "Edit" }));
    const contentsSelect = await screen.findByLabelText("Contents");
    const standardOptions = Array.from(
      contentsSelect.querySelectorAll("option"),
    ).map((opt) => opt.textContent);
    expect(standardOptions).not.toContain("Milk");

    await user.selectOptions(screen.getByLabelText("Job type"), "milk");
    expect(screen.queryByLabelText("Contents")).not.toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Job type"), "standard");
    const restoredSelect = screen.getByLabelText("Contents");
    expect(restoredSelect).toHaveValue("");
  });

  it("saves a milk job with no mother, and asks for one when Yes is chosen", async () => {
    const user = userEvent.setup();
    setAuthToken("test-google-id-token");
    const fetchStub = stubFetch();
    vi.stubGlobal("fetch", fetchStub);

    renderPage();
    await screen.findByText("Weekday milk run");

    await user.click(screen.getByRole("button", { name: "Edit" }));
    await user.selectOptions(await screen.findByLabelText("Job type"), "milk");
    await user.type(screen.getByLabelText("Milk amount (ml)"), "750");
    expect(screen.getByRole("radio", { name: "Yes" })).toBeChecked();

    await user.click(
      screen.getByRole("button", { name: "Save scheduled run" }),
    );
    expect(
      await screen.findByText("Job 1: enter the mother's name."),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("radio", { name: "No" }));
    expect(screen.queryByLabelText("Mother's name")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Bereavement job")).not.toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: "Save scheduled run" }),
    );

    await waitFor(() =>
      expect(
        fetchStub.mock.calls.find(([, init]) => init?.method === "PATCH"),
      ).toBeDefined(),
    );
    const patch = fetchStub.mock.calls.find(
      ([, init]) => init?.method === "PATCH",
    );
    const body = JSON.parse(String(patch?.[1]?.body));
    expect(body.jobs[0]).toMatchObject({
      jobType: "milk",
      contents: "Milk",
      milkMillilitres: 750,
      mother: null,
      isBereavement: false,
    });
  });
});
