import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import { createMemoryRouter, Outlet, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearActiveRole, setActiveRole } from "~/lib/active-role";
import { AuthProvider } from "~/lib/auth";
import { clearAuthToken, setAuthToken } from "~/lib/auth-token";
import { Role } from "~/lib/roles";

import { mockAuthUser } from "../../tests/auth-fixtures";
import {
  mockActiveJobs,
  mockCompletedJobs,
  stubJobsFetch,
} from "../../tests/job-fixtures";
import JobsPage, { meta } from "./jobs";
import JobsNewRoute from "./jobs-new";
import JobsNewAssignRoute from "./jobs-new-assign";

afterEach(() => {
  clearAuthToken();
  clearActiveRole();
  vi.unstubAllGlobals();
});

function withAuth(element: ReactElement) {
  return <AuthProvider>{element}</AuthProvider>;
}

function renderJobsPage(
  initialPath = "/jobs",
  {
    roles = [Role.Controller],
    fetchImpl,
  }: {
    roles?: Role[];
    fetchImpl?: ReturnType<typeof stubJobsFetch>;
  } = {},
) {
  setAuthToken("test-google-id-token");
  setActiveRole(roles[0]);
  vi.stubGlobal(
    "fetch",
    fetchImpl ?? stubJobsFetch({ ...mockAuthUser, roles }),
  );

  const router = createMemoryRouter(
    [
      {
        path: "/jobs/new/assign",
        element: withAuth(<JobsNewAssignRoute />),
      },
      {
        path: "/jobs/new",
        element: withAuth(<JobsNewRoute />),
      },
      {
        path: "/jobs",
        element: withAuth(<JobsPage />),
      },
    ],
    { initialEntries: [initialPath] },
  );

  return {
    router,
    ...render(<RouterProvider router={router} />),
  };
}

async function waitForJobsLoaded() {
  await screen.findByText("JB-1042", {}, { timeout: 8000 });
}

function jobCard(reference: RegExp | string) {
  return screen.getByRole("article", { name: reference });
}

describe("JobsPage", () => {
  it("exports page meta", () => {
    expect(meta({} as Parameters<typeof meta>[0])).toEqual([
      { title: "Jobs — Plasma Controller" },
    ]);
  });

  it("renders the page heading", async () => {
    renderJobsPage();
    await waitForJobsLoaded();

    expect(
      screen.getByRole("heading", { name: "Jobs", level: 1 }),
    ).toBeInTheDocument();
  });

  it("renders the new job link for a coordinator", async () => {
    renderJobsPage();
    await waitForJobsLoaded();

    const newJobLink = await screen.findByRole("button", { name: "New job" });
    expect(newJobLink).toHaveAttribute("href", "/jobs/new");
  });

  it("hides the new job control for a rider", async () => {
    renderJobsPage("/jobs", { roles: [Role.Rider] });
    await waitForJobsLoaded();

    expect(
      screen.queryByRole("button", { name: "New job" }),
    ).not.toBeInTheDocument();
  });

  it("renders active job cards with status badges", async () => {
    renderJobsPage();
    await waitForJobsLoaded();

    expect(screen.getByText("JB-1038")).toBeInTheDocument();
    expect(
      screen.getByText("See what needs doing and keep each job moving."),
    ).toBeInTheDocument();
    expect(within(jobCard(/JB-1042/i)).getByText("New")).toBeInTheDocument();
    expect(
      within(jobCard(/JB-1038/i)).getByText("Allocated"),
    ).toBeInTheDocument();
    expect(
      within(jobCard(/JB-1042/i)).getByText("Collect from"),
    ).toBeInTheDocument();
    expect(
      within(jobCard(/JB-1042/i)).getByText("Deliver to"),
    ).toBeInTheDocument();
    expect(screen.getByText("Royal Glamorgan Hospital")).toBeInTheDocument();
    expect(
      within(jobCard(/JB-1042/i)).getByText("Contents:"),
    ).toBeInTheDocument();
    expect(
      within(jobCard(/JB-1042/i)).getByText("Blood samples"),
    ).toBeInTheDocument();
    expect(
      within(jobCard(/JB-1042/i)).getByText("No rider assigned"),
    ).toBeInTheDocument();
    expect(
      within(jobCard(/JB-1038/i)).getByText("Rider: Alex Morgan"),
    ).toBeInTheDocument();
    expect(
      within(jobCard(/JB-1042/i)).getByRole("link", { name: "Assign rider" }),
    ).toBeInTheDocument();
    expect(
      within(jobCard(/JB-1038/i)).getByRole("link", {
        name: "Record collection",
      }),
    ).toBeInTheDocument();
  });

  it("shows the Milk label with litres on a milk job card only", async () => {
    const [standard, other] = mockActiveJobs;
    renderJobsPage("/jobs", {
      fetchImpl: stubJobsFetch(
        { ...mockAuthUser, roles: [Role.Controller] },
        {
          active: [
            { ...standard, jobType: "standard", milkMillilitres: null },
            {
              ...other,
              id: "99999999-9999-9999-9999-999999999991",
              reference: "JB-2001",
              jobType: "milk",
              milkMillilitres: 2500,
            },
            {
              ...other,
              id: "99999999-9999-9999-9999-999999999992",
              reference: "JB-2002",
              jobType: "milk",
              milkMillilitres: 2000,
            },
          ],
        },
      ),
    });
    await waitForJobsLoaded();

    const milkCard = jobCard(/JB-2001/);
    expect(within(milkCard).getByText("Milk")).toBeInTheDocument();
    expect(within(milkCard).getByText("2.5 L")).toBeInTheDocument();
    expect(within(jobCard(/JB-2002/)).getByText("2 L")).toBeInTheDocument();
    expect(
      within(jobCard(/JB-1042/)).queryByText("Milk"),
    ).not.toBeInTheDocument();
  });

  describe("arranged collection time", () => {
    // Local time (no "Z") so the label is the same in any timezone.
    const scheduledCollectionAt = "2026-08-29T14:30:00";

    it("shows the arranged time on a scheduled New or Allocated job only", async () => {
      const [first, second] = mockActiveJobs;
      renderJobsPage("/jobs", {
        fetchImpl: stubJobsFetch(
          { ...mockAuthUser, roles: [Role.Controller] },
          {
            active: [
              { ...first, scheduledCollectionAt },
              { ...second, scheduledCollectionAt },
              {
                ...first,
                id: "99999999-9999-9999-9999-999999999991",
                reference: "JB-2001",
                scheduledCollectionAt: null,
              },
              {
                ...first,
                id: "99999999-9999-9999-9999-999999999992",
                reference: "JB-2002",
                status: "Collected",
                scheduledCollectionAt,
              },
            ],
          },
        ),
      });
      await waitForJobsLoaded();

      for (const reference of [/JB-1042/, /JB-1038/]) {
        expect(
          within(jobCard(reference)).getByText(
            "Arranged collection: Sat 29 Aug, 14:30",
          ),
        ).toBeInTheDocument();
      }
      for (const reference of [/JB-2001/, /JB-2002/]) {
        expect(
          within(jobCard(reference)).queryByText(/^Arranged collection:/),
        ).not.toBeInTheDocument();
      }
    });

    it("shows no arranged time on a delivered job", async () => {
      const user = userEvent.setup();
      const [delivered] = mockCompletedJobs;
      renderJobsPage("/jobs", {
        fetchImpl: stubJobsFetch(
          { ...mockAuthUser, roles: [Role.Controller] },
          { completed: [{ ...delivered, scheduledCollectionAt }] },
        ),
      });
      await waitForJobsLoaded();

      await user.click(screen.getByRole("tab", { name: /Completed/ }));

      const card = await screen.findByRole("article", {
        name: new RegExp(delivered.reference),
      });
      expect(
        within(card).queryByText(/^Arranged collection:/),
      ).not.toBeInTheDocument();
    });
  });

  describe("future jobs", () => {
    // Only Date is faked (userEvent and waitFor keep their real timers), and
    // the clock is pinned mid-day so no test depends on when it really runs.
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date(2026, 10, 20, 12, 0));
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    // Local calendar parts, so "today" and "next week" mean the same in any timezone.
    const at = (daysAhead: number, hours: number, minutes = 0) => {
      const today = new Date();
      return new Date(
        today.getFullYear(),
        today.getMonth(),
        today.getDate() + daysAhead,
        hours,
        minutes,
      ).toISOString();
    };
    const [first, second] = mockActiveJobs;
    const make = (
      reference: string,
      overrides: Partial<(typeof mockActiveJobs)[number]> = {},
    ) => ({
      ...first,
      id: `99999999-9999-9999-9999-${reference.replace(/\D/g, "").padStart(12, "0")}`,
      reference,
      ...overrides,
    });

    function renderWithFutureJobs() {
      return renderJobsPage("/jobs", {
        fetchImpl: stubJobsFetch(
          { ...mockAuthUser, roles: [Role.Controller] },
          {
            active: [
              // Payload order matches the API Sort by order (kept as-is).
              make("JB-3001", { scheduledCollectionAt: at(7, 10) }),
              { ...first, scheduledCollectionAt: at(0, 23, 30) },
              make("JB-3002", { scheduledCollectionAt: at(2, 9, 15) }),
              { ...second, scheduledCollectionAt: null },
              make("JB-3003", {
                status: "Allocated",
                scheduledCollectionAt: at(0, 0, 5),
              }),
            ],
          },
        ),
      });
    }

    function listedReferences() {
      return within(screen.getByRole("region", { name: /Current jobs/ }))
        .getAllByRole("article")
        .map((article) => /JB-\d+/.exec(article.textContent ?? "")?.[0]);
    }

    it("lists future jobs under All and New with their date and time, without any filter", async () => {
      const user = userEvent.setup();
      renderWithFutureJobs();
      await waitForJobsLoaded();

      const label = (iso: string) => {
        const date = new Date(iso);
        const day = date.toLocaleDateString("en-GB", {
          weekday: "short",
          day: "numeric",
          month: "short",
        });
        const time = date.toLocaleTimeString("en-GB", {
          hour: "2-digit",
          minute: "2-digit",
        });
        return `Arranged collection: ${day}, ${time}`;
      };

      const card = jobCard(/JB-3001/);
      expect(within(card).getByText(label(at(7, 10)))).toBeInTheDocument();
      expect(
        within(card).getByRole("link", { name: "Assign rider" }),
      ).toBeInTheDocument();
      expect(within(card).queryByText(/Today|Created/)).not.toBeInTheDocument();

      await user.selectOptions(screen.getByLabelText("Job status"), "New");

      expect(jobCard(/JB-3001/)).toBeInTheDocument();
      expect(jobCard(/JB-3002/)).toBeInTheDocument();
      expect(
        screen.queryByRole("article", { name: /JB-3003/ }),
      ).not.toBeInTheDocument();

      await user.selectOptions(
        screen.getByLabelText("Job status"),
        "Allocated",
      );
      expect(jobCard(/JB-3003/)).toBeInTheDocument();
    });

    it("keeps the API order, including later-day jobs earlier in the list", async () => {
      renderWithFutureJobs();
      await waitForJobsLoaded();

      expect(listedReferences()).toEqual([
        "JB-3001", // next week (API first)
        "JB-1042", // scheduled later today
        "JB-3002", // in two days
        "JB-1038", // unscheduled
        "JB-3003", // scheduled for early today
      ]);
    });

    it("finds a future job by search, and keeps the API order", async () => {
      const user = userEvent.setup();
      renderWithFutureJobs();
      await waitForJobsLoaded();

      await user.type(
        screen.getByRole("searchbox", {
          name: /search by job reference or location/i,
        }),
        "JB-300",
      );

      expect(listedReferences()).toEqual(["JB-3001", "JB-3002", "JB-3003"]);

      await user.clear(screen.getByRole("searchbox"));
      await user.type(screen.getByRole("searchbox"), "JB-3001");
      expect(listedReferences()).toEqual(["JB-3001"]);
    });

    it("leaves the Completed list in the order the API sent", async () => {
      const user = userEvent.setup();
      const [delivered, cancelled] = mockCompletedJobs;
      renderJobsPage("/jobs", {
        fetchImpl: stubJobsFetch(
          { ...mockAuthUser, roles: [Role.Controller] },
          {
            completed: [
              { ...cancelled, scheduledCollectionAt: at(0, 9) },
              { ...delivered, scheduledCollectionAt: at(7, 9) },
            ],
          },
        ),
      });
      await waitForJobsLoaded();

      await user.click(screen.getByRole("tab", { name: /Completed/ }));

      const articles = within(
        screen.getByRole("region", { name: /Completed jobs/ }),
      ).getAllByRole("article");
      expect(articles[0]).toHaveTextContent(cancelled.reference);
      expect(articles[1]).toHaveTextContent(delivered.reference);
    });

    it("keeps the created time when the arranged time cannot be read", async () => {
      renderJobsPage("/jobs", {
        fetchImpl: stubJobsFetch(
          { ...mockAuthUser, roles: [Role.Controller] },
          {
            active: [{ ...first, scheduledCollectionAt: "not a date" }],
          },
        ),
      });
      await waitForJobsLoaded();

      const card = jobCard(/JB-1042/);
      expect(
        within(card).queryByText(/^Arranged collection:/),
      ).not.toBeInTheDocument();
      expect(
        within(card).getByText(/Created: \d{1,2} \w{3}, \d\d:\d\d/),
      ).toBeInTheDocument();
    });

    it("keeps the created time on a job with no arranged time", async () => {
      renderWithFutureJobs();
      await waitForJobsLoaded();

      const card = jobCard(/JB-1038/);
      expect(
        within(card).getByText(/Created: (Today, |\d{1,2} \w{3}, )\d\d:\d\d/),
      ).toBeInTheDocument();
    });
  });

  describe("attention line", () => {
    // Only Date is faked, and the clock is pinned, so nothing depends on the real time.
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2026-11-20T12:00:00Z"));
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    const future = "2026-11-27T10:00:00Z";
    const past = "2026-11-19T10:00:00Z";
    const [newJob, allocatedJob] = mockActiveJobs;
    const make = (
      reference: string,
      overrides: Partial<(typeof mockActiveJobs)[number]> = {},
    ) => ({
      ...newJob,
      id: `99999999-9999-9999-9999-${reference.replace(/\D/g, "").padStart(12, "0")}`,
      reference,
      ...overrides,
    });
    const card = (reference: RegExp) => jobCard(reference);

    it("shows the right line on each active card, and none where nothing needs chasing", async () => {
      renderJobsPage("/jobs", {
        fetchImpl: stubJobsFetch(
          { ...mockAuthUser, roles: [Role.Controller] },
          {
            active: [
              newJob,
              allocatedJob,
              make("JB-4001", {
                jobType: "milk",
                needsMotherContact: true,
                scheduledCollectionAt: null,
              }),
              make("JB-4002", { scheduledCollectionAt: future }),
              make("JB-4003", {
                jobType: "milk",
                needsMotherContact: false,
                scheduledCollectionAt: future,
              }),
              make("JB-4004", { scheduledCollectionAt: past }),
              make("JB-4005", {
                status: "Allocated",
                scheduledCollectionAt: future,
                allocatedRider: allocatedJob.allocatedRider,
              }),
              // A relay parent is New while a leg is still unallocated; once all have riders it is Allocated.
              make("JB-4006", {
                isRelay: true,
                scheduledCollectionAt: future,
              }),
              make("JB-4007", {
                isRelay: true,
                status: "Allocated",
                scheduledCollectionAt: future,
              }),
              make("JB-4008", {
                isRelay: true,
                jobType: "milk",
                needsMotherContact: true,
                scheduledCollectionAt: null,
              }),
            ],
          },
        ),
      });
      await waitForJobsLoaded();

      expect(
        within(card(/JB-4001/)).getByText("Mother not contacted"),
      ).toBeInTheDocument();
      expect(
        within(card(/JB-4002/)).getByText("No rider allocated"),
      ).toBeInTheDocument();
      expect(
        within(card(/JB-4003/)).getByText("No rider allocated"),
      ).toBeInTheDocument();
      expect(
        within(card(/JB-4006/)).getByText("No rider allocated"),
      ).toBeInTheDocument();
      expect(
        within(card(/JB-4008/)).getByText("Mother not contacted"),
      ).toBeInTheDocument();
      expect(
        within(card(/JB-4001/)).queryByText("No rider allocated"),
      ).not.toBeInTheDocument();
      for (const reference of [
        /JB-1042/,
        /JB-1038/,
        /JB-4004/,
        /JB-4005/,
        /JB-4007/,
      ]) {
        expect(
          within(card(reference)).queryByText(
            /Mother not contacted|No rider allocated/,
          ),
        ).not.toBeInTheDocument();
      }
    });

    it("keeps the line's icon out of the accessibility tree", async () => {
      renderJobsPage("/jobs", {
        fetchImpl: stubJobsFetch(
          { ...mockAuthUser, roles: [Role.Controller] },
          { active: [make("JB-4002", { scheduledCollectionAt: future })] },
        ),
      });
      await screen.findByRole("article", { name: /JB-4002/ });

      const line = screen.getByText("No rider allocated").closest("p");
      expect(line?.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
      expect(line?.textContent).toBe("No rider allocated");
    });

    it.each([
      Role.Rider,
      Role.Driver,
      Role.Trustee,
    ])("derives 'Mother not contacted' for a %s, who is not sent the flag", async (role) => {
      renderJobsPage("/jobs", {
        fetchImpl: stubJobsFetch(
          { ...mockAuthUser, roles: [role] },
          {
            // As the API sends it to this role: no needsMotherContact key.
            active: [
              make("JB-4001", { jobType: "milk", scheduledCollectionAt: null }),
              make("JB-4003", {
                jobType: "milk",
                scheduledCollectionAt: future,
              }),
              make("JB-4004", { jobType: "standard" }),
            ],
          },
        ),
      });
      await screen.findByRole("article", { name: /JB-4001/ });

      expect(
        within(card(/JB-4001/)).getByText("Mother not contacted"),
      ).toBeInTheDocument();
      expect(
        within(card(/JB-4003/)).getByText("No rider allocated"),
      ).toBeInTheDocument();
      expect(
        within(card(/JB-4004/)).queryByText(
          /Mother not contacted|No rider allocated/,
        ),
      ).not.toBeInTheDocument();
    });

    it("shows no line on the Completed tab, even for a future time", async () => {
      const user = userEvent.setup();
      const [delivered, cancelled] = mockCompletedJobs;
      renderJobsPage("/jobs", {
        fetchImpl: stubJobsFetch(
          { ...mockAuthUser, roles: [Role.Controller] },
          {
            active: [newJob],
            completed: [
              { ...delivered, scheduledCollectionAt: future },
              {
                ...cancelled,
                jobType: "milk",
                needsMotherContact: true,
                scheduledCollectionAt: null,
              },
            ],
          },
        ),
      });
      await waitForJobsLoaded();

      await user.click(screen.getByRole("tab", { name: /Completed/ }));
      await screen.findByRole("article", { name: /JB-1020/ });

      expect(
        screen.queryByText(/Mother not contacted|No rider allocated/),
      ).not.toBeInTheDocument();
    });
  });

  it("shows the Bereavement badge only on jobs flagged as a bereavement", async () => {
    const [standard, other] = mockActiveJobs;
    renderJobsPage("/jobs", {
      fetchImpl: stubJobsFetch(
        { ...mockAuthUser, roles: [Role.Controller] },
        {
          active: [
            standard,
            {
              ...other,
              id: "99999999-9999-9999-9999-999999999991",
              reference: "JB-2001",
              jobType: "milk",
              milkMillilitres: 2500,
              isBereavement: true,
            },
            {
              ...other,
              id: "99999999-9999-9999-9999-999999999992",
              reference: "JB-2002",
              jobType: "milk",
              milkMillilitres: 2000,
              isBereavement: false,
            },
          ],
        },
      ),
    });
    await waitForJobsLoaded();

    expect(
      within(jobCard(/JB-2001/)).getByText("Bereavement"),
    ).toBeInTheDocument();
    expect(
      within(jobCard(/JB-2002/)).queryByText("Bereavement"),
    ).not.toBeInTheDocument();
    expect(
      within(jobCard(/JB-1042/)).queryByText("Bereavement"),
    ).not.toBeInTheDocument();
  });

  it("does not show the mother's contact on the board", async () => {
    const [standard, other] = mockActiveJobs;
    renderJobsPage("/jobs", {
      fetchImpl: stubJobsFetch(
        { ...mockAuthUser, roles: [Role.Controller] },
        {
          active: [
            standard,
            {
              ...other,
              id: "99999999-9999-9999-9999-999999999991",
              reference: "JB-2001",
              jobType: "milk",
              milkMillilitres: 2500,
              mother: {
                name: "Megan Evans",
                phone: "07700 900101",
                secondaryPhone: "029 2018 0000",
              },
            },
          ],
        },
      ),
    });
    await waitForJobsLoaded();

    expect(jobCard(/JB-2001/)).toBeInTheDocument();
    expect(screen.queryByText(/Megan Evans/)).not.toBeInTheDocument();
    expect(screen.queryByText(/07700 900101/)).not.toBeInTheDocument();
    expect(screen.queryByText(/029 2018 0000/)).not.toBeInTheDocument();
  });

  it("filters jobs when searching", async () => {
    const user = userEvent.setup();
    renderJobsPage();
    await waitForJobsLoaded();

    await user.type(
      screen.getByRole("searchbox", {
        name: /search by job reference or location/i,
      }),
      "Glamorgan",
    );

    expect(screen.getByText("JB-1042")).toBeInTheDocument();
    expect(screen.queryByText("JB-1038")).not.toBeInTheDocument();
  });

  it("switches to completed jobs when the Completed tab is active", async () => {
    const user = userEvent.setup();
    renderJobsPage();
    await waitForJobsLoaded();

    await user.click(screen.getByRole("tab", { name: /Completed/ }));

    expect(screen.getByText("JB-1020")).toBeInTheDocument();
    expect(
      within(jobCard(/JB-1020/)).getByText("Delivered"),
    ).toBeInTheDocument();
    expect(
      within(jobCard(/JB-1012/)).getByText("Cancelled"),
    ).toBeInTheDocument();
    expect(
      screen.getAllByRole("link", { name: "View job" }).length,
    ).toBeGreaterThan(0);
    expect(screen.queryByText("JB-1042")).not.toBeInTheDocument();
  });

  it("filters active jobs by status", async () => {
    const user = userEvent.setup();
    renderJobsPage();
    await waitForJobsLoaded();

    await user.selectOptions(screen.getByLabelText("Job status"), "New");

    expect(screen.getByText("JB-1042")).toBeInTheDocument();
    expect(screen.queryByText("JB-1038")).not.toBeInTheDocument();
  });

  it("shows an empty state when there are no active jobs", async () => {
    renderJobsPage("/jobs", {
      fetchImpl: stubJobsFetch(mockAuthUser, { active: [], completed: [] }),
    });

    await waitFor(() => {
      expect(screen.getByText("No active jobs.")).toBeInTheDocument();
    });
  });

  it("shows an error when the jobs list cannot be loaded", async () => {
    setAuthToken("test-google-id-token");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/me")) {
          return new Response(JSON.stringify(mockAuthUser), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        return new Response(JSON.stringify({ message: "Server error" }), {
          status: 500,
          headers: { "Content-Type": "application/json" },
        });
      }),
    );

    const router = createMemoryRouter(
      [
        {
          path: "/jobs",
          element: (
            <AuthProvider>
              <JobsPage />
            </AuthProvider>
          ),
        },
      ],
      { initialEntries: ["/jobs"] },
    );
    render(<RouterProvider router={router} />);

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Server error");
    });
  });

  it("renders the new job page at /jobs/new without the jobs board", async () => {
    renderJobsPage("/jobs/new");

    expect(
      await screen.findByRole("heading", { name: "New job", level: 1 }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/Caller/i)).toBeInTheDocument();
    expect(screen.getByLabelText("Collect from")).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Jobs", level: 1 }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("JB-1042")).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("redirects riders away from /jobs/new", async () => {
    const { router } = renderJobsPage("/jobs/new", { roles: [Role.Rider] });

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/jobs");
    });
    expect(
      screen.queryByRole("heading", { name: "New job", level: 1 }),
    ).not.toBeInTheDocument();
  });

  it("opens the assign rider drawer at /jobs/new/assign without the jobs board", async () => {
    renderJobsPage("/jobs/new/assign");

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: "Assign rider", level: 2 }),
      ).toBeInTheDocument();
    });
    expect(screen.getByText("Available riders")).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Jobs", level: 1 }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("JB-1042")).not.toBeInTheDocument();
  });

  it("links job cards to their detail pages", async () => {
    renderJobsPage();
    await waitForJobsLoaded();

    const jobLink = within(jobCard(/JB-1042/i)).getByRole("link", {
      name: "Assign rider",
    });
    expect(jobLink).toHaveAttribute(
      "href",
      "/jobs/11111111-1111-1111-1111-111111111111",
    );
  });

  it("shows an estimate in the card footer when present", async () => {
    const collection = new Date();
    collection.setHours(9, 30, 0, 0);
    const [first, ...rest] = mockActiveJobs;
    renderJobsPage("/jobs", {
      fetchImpl: stubJobsFetch(
        { ...mockAuthUser, roles: [Role.Controller] },
        {
          active: [
            {
              ...first,
              estimatedCollectionAt: collection.toISOString(),
              estimatedDeliveryAt: null,
            },
            ...rest,
          ],
        },
      ),
    });
    await waitForJobsLoaded();

    const card = within(jobCard(/JB-1042/i));
    expect(card.getByText(first.collection.address)).toBeInTheDocument();
    expect(
      card.getByText("Estimated collection: Today, 09:30"),
    ).toBeInTheDocument();
    expect(card.queryByText(/Estimated delivery/)).not.toBeInTheDocument();
  });

  it("shows blood bike group handovers on list cards", async () => {
    const [first, ...rest] = mockActiveJobs;
    renderJobsPage("/jobs", {
      fetchImpl: stubJobsFetch(
        { ...mockAuthUser, roles: [Role.Controller] },
        {
          active: [
            {
              ...first,
              collection: {
                ...first.collection,
                bloodBikeGroup: { id: "group-1", name: "Freewheelers" },
              },
              delivery: {
                ...first.delivery,
                bloodBikeGroup: { id: "group-2", name: "Northumbria" },
              },
            },
            ...rest,
          ],
        },
      ),
    });
    await waitForJobsLoaded();

    const card = within(jobCard(/JB-1042/i));
    expect(card.getByText("Handover with Freewheelers")).toBeInTheDocument();
    expect(card.getByText("Handover with Northumbria")).toBeInTheDocument();
  });

  it("shows a planned rider when nobody is allocated yet", async () => {
    const [first, ...rest] = mockActiveJobs;
    renderJobsPage("/jobs", {
      fetchImpl: stubJobsFetch(
        { ...mockAuthUser, roles: [Role.Controller] },
        {
          active: [
            {
              ...first,
              plannedRider: { id: "200002", name: "Sam Rees" },
            },
            ...rest,
          ],
        },
      ),
    });
    await waitForJobsLoaded();

    expect(
      within(jobCard(/JB-1042/i)).getByText("Assigned to Sam Rees"),
    ).toBeInTheDocument();
  });

  it("shows the rota for a job a scheduled run created", async () => {
    const [first, ...rest] = mockActiveJobs;
    renderJobsPage("/jobs", {
      fetchImpl: stubJobsFetch(
        { ...mockAuthUser, roles: [Role.Controller] },
        {
          active: [
            {
              ...first,
              plannedRider: { id: "200002", name: "Sam Rees" },
              scheduledRun: {
                runDate: "2026-12-14",
                scheduleName: "Cardiff samples run",
                rotaTitle: "Cardiff Run",
              },
            },
            ...rest,
          ],
        },
      ),
    });
    await waitForJobsLoaded();

    expect(
      within(jobCard(/JB-1042/i)).getByText("Rota: Cardiff Run"),
    ).toBeInTheDocument();
    expect(screen.getAllByText(/^Rota: /)).toHaveLength(1);
  });

  it("shows the free-text note beside Other contents", async () => {
    const [first, ...rest] = mockActiveJobs;
    renderJobsPage("/jobs", {
      fetchImpl: stubJobsFetch(
        { ...mockAuthUser, roles: [Role.Controller] },
        {
          active: [
            {
              ...first,
              contents: "Other",
              otherContents: "Unlabelled box",
            },
            ...rest,
          ],
        },
      ),
    });
    await waitForJobsLoaded();

    expect(
      within(jobCard(/JB-1042/i)).getByText("Other — Unlabelled box"),
    ).toBeInTheDocument();
  });

  it("shows no estimate lines when a job has none", async () => {
    renderJobsPage();
    await waitForJobsLoaded();

    expect(screen.queryByText(/Estimated collection/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Estimated delivery/)).not.toBeInTheDocument();
  });

  it("shows each postcode after its address, and not twice when the address has it", async () => {
    const [first, ...rest] = mockActiveJobs;
    renderJobsPage("/jobs", {
      fetchImpl: stubJobsFetch(
        { ...mockAuthUser, roles: [Role.Controller] },
        {
          active: [
            {
              ...first,
              collection: { ...first.collection, postcode: "CF72 8XR" },
              delivery: {
                ...first.delivery,
                address: "University Hospital of Wales, Cardiff CF14 4XW, UK",
                postcode: "cf144xw",
              },
            },
            ...rest,
          ],
        },
      ),
    });
    await waitForJobsLoaded();

    const card = within(jobCard(/JB-1042/i));
    expect(
      card.getByText(`${first.collection.address}, CF72 8XR`),
    ).toBeInTheDocument();
    expect(
      card.getByText("University Hospital of Wales, Cardiff CF14 4XW, UK"),
    ).toBeInTheDocument();
    expect(card.queryByText(/cf144xw/i)).not.toBeInTheDocument();
  });

  it("shows just the address when the place has no postcode", async () => {
    const [first, ...rest] = mockActiveJobs;
    renderJobsPage("/jobs", {
      fetchImpl: stubJobsFetch(
        { ...mockAuthUser, roles: [Role.Controller] },
        {
          active: [
            {
              ...first,
              collection: { ...first.collection, postcode: null },
            },
            ...rest,
          ],
        },
      ),
    });
    await waitForJobsLoaded();

    const card = within(jobCard(/JB-1042/i));
    expect(card.getByText(first.collection.address)).toBeInTheDocument();
  });

  it("labels Arrange collection on a milk job that still needs scheduling", async () => {
    const [first, ...rest] = mockActiveJobs;
    renderJobsPage("/jobs", {
      fetchImpl: stubJobsFetch(
        { ...mockAuthUser, roles: [Role.Controller] },
        {
          active: [
            {
              ...first,
              jobType: "milk",
              milkMillilitres: 2000,
              needsMotherContact: true,
              scheduledCollectionAt: null,
            },
            ...rest,
          ],
        },
      ),
    });

    const card = within(
      await screen.findByRole(
        "article",
        { name: /JB-1042/i },
        { timeout: 5000 },
      ),
    );
    expect(
      card.getByRole("link", { name: "Arrange collection" }),
    ).toHaveAttribute("href", "/jobs/11111111-1111-1111-1111-111111111111");
  });
});

describe("Show all previous jobs", () => {
  const [recentJob] = mockCompletedJobs;
  const olderJob = {
    ...mockCompletedJobs[1],
    id: "10410410-1111-1111-1111-111111111104",
    reference: "JB-0900",
  };
  const SWITCH_NAME = "Show all previous jobs";

  function fetchWithOlderJob(
    options: { showCompletedJobs?: boolean; failSettingsSave?: boolean } = {},
  ) {
    return stubJobsFetch(
      {
        ...mockAuthUser,
        settings: {
          showCompletedJobs: options.showCompletedJobs ?? false,
          jobListSort: "createdAt",
          jobListSortDirection: "newest",
          jobListLayout: "list",
          fontScale: "default",
        },
      },
      {
        completed: [recentJob],
        olderCompleted: [olderJob],
        failSettingsSave: options.failSettingsSave,
      },
    );
  }

  async function openCompletedTab() {
    const user = userEvent.setup();
    await waitForJobsLoaded();
    await user.click(screen.getByRole("tab", { name: /Completed/ }));
    await screen.findByRole("switch", { name: SWITCH_NAME });
    return user;
  }

  function requestsTo(
    fetchImpl: ReturnType<typeof stubJobsFetch>,
    method: string,
    pathEnd: string,
  ) {
    return fetchImpl.mock.calls.filter(
      ([url, init]) =>
        String(url).endsWith(pathEnd) &&
        (init?.method?.toUpperCase() ?? "GET") === method,
    );
  }

  it("only appears on the Completed tab", async () => {
    renderJobsPage("/jobs", { fetchImpl: fetchWithOlderJob() });
    await waitForJobsLoaded();

    expect(
      screen.queryByRole("switch", { name: SWITCH_NAME }),
    ).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("tab", { name: /Completed/ }));

    expect(screen.getByRole("switch", { name: SWITCH_NAME })).toBeVisible();
  });

  it("is off by default and lists only what the API returns", async () => {
    renderJobsPage("/jobs", { fetchImpl: fetchWithOlderJob() });
    await openCompletedTab();

    await waitFor(() => {
      expect(
        screen.getByRole("switch", { name: SWITCH_NAME }),
      ).not.toBeChecked();
    });
    expect(screen.getByText("JB-1020")).toBeInTheDocument();
    expect(screen.queryByText("JB-0900")).not.toBeInTheDocument();
  });

  it("starts on when the signed-in user has saved it, and shows the older jobs", async () => {
    renderJobsPage("/jobs", {
      fetchImpl: fetchWithOlderJob({ showCompletedJobs: true }),
    });
    await openCompletedTab();

    await waitFor(() => {
      expect(screen.getByRole("switch", { name: SWITCH_NAME })).toBeChecked();
    });
    expect(await screen.findByText("JB-0900")).toBeInTheDocument();
  });

  it("saves through PATCH /me, then refetches the completed list and shows the older jobs", async () => {
    const fetchImpl = fetchWithOlderJob();
    renderJobsPage("/jobs", { fetchImpl });
    const user = await openCompletedTab();
    const completedBefore = requestsTo(
      fetchImpl,
      "GET",
      "/jobs/completed",
    ).length;

    await user.click(screen.getByRole("switch", { name: SWITCH_NAME }));

    expect(await screen.findByText("JB-0900")).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: SWITCH_NAME })).toBeChecked();

    const patches = requestsTo(fetchImpl, "PATCH", "/me");
    expect(patches).toHaveLength(1);
    expect(JSON.parse(String(patches[0][1]?.body))).toEqual({
      showCompletedJobs: true,
    });
    expect(requestsTo(fetchImpl, "GET", "/jobs/completed")).toHaveLength(
      completedBefore + 1,
    );

    // The saved write comes first, so the refetch sees the new setting.
    const order = fetchImpl.mock.calls.map(
      ([url, init]) => `${init?.method ?? "GET"} ${String(url)}`,
    );
    const patchAt = order.findIndex((call) => call.startsWith("PATCH"));
    expect(
      order.slice(patchAt + 1).some((call) => call.endsWith("/jobs/completed")),
    ).toBe(true);
  });

  it("hides the older jobs again when it is turned off", async () => {
    renderJobsPage("/jobs", {
      fetchImpl: fetchWithOlderJob({ showCompletedJobs: true }),
    });
    const user = await openCompletedTab();
    expect(screen.getByText("JB-0900")).toBeInTheDocument();

    await user.click(screen.getByRole("switch", { name: SWITCH_NAME }));

    await waitFor(() => {
      expect(screen.queryByText("JB-0900")).not.toBeInTheDocument();
    });
    expect(screen.getByRole("switch", { name: SWITCH_NAME })).not.toBeChecked();
    expect(screen.getByText("JB-1020")).toBeInTheDocument();
  });

  it("goes back and shows an error when the save fails", async () => {
    const fetchImpl = fetchWithOlderJob({ failSettingsSave: true });
    renderJobsPage("/jobs", { fetchImpl });
    const user = await openCompletedTab();
    const completedBefore = requestsTo(
      fetchImpl,
      "GET",
      "/jobs/completed",
    ).length;

    await user.click(screen.getByRole("switch", { name: SWITCH_NAME }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not save your setting.",
    );
    expect(screen.getByRole("switch", { name: SWITCH_NAME })).not.toBeChecked();
    expect(screen.getByRole("switch", { name: SWITCH_NAME })).toBeEnabled();
    expect(screen.queryByText("JB-0900")).not.toBeInTheDocument();
    expect(requestsTo(fetchImpl, "GET", "/jobs/completed")).toHaveLength(
      completedBefore,
    );
  });

  it("survives a remount with the same signed-in user", async () => {
    const fetchImpl = fetchWithOlderJob();
    setAuthToken("test-google-id-token");
    vi.stubGlobal("fetch", fetchImpl);
    const router = createMemoryRouter(
      [
        {
          element: (
            <AuthProvider>
              <Outlet />
            </AuthProvider>
          ),
          children: [
            { path: "/jobs", element: <JobsPage /> },
            { path: "/elsewhere", element: <p>Somewhere else</p> },
          ],
        },
      ],
      { initialEntries: ["/jobs"] },
    );
    render(<RouterProvider router={router} />);
    const user = await openCompletedTab();
    await user.click(screen.getByRole("switch", { name: SWITCH_NAME }));
    expect(await screen.findByText("JB-0900")).toBeInTheDocument();

    await router.navigate("/elsewhere");
    expect(await screen.findByText("Somewhere else")).toBeInTheDocument();
    await router.navigate("/jobs");
    await waitForJobsLoaded();
    await user.click(screen.getByRole("tab", { name: /Completed/ }));

    expect(screen.getByRole("switch", { name: SWITCH_NAME })).toBeChecked();
    expect(await screen.findByText("JB-0900")).toBeInTheDocument();
    expect(requestsTo(fetchImpl, "PATCH", "/me")).toHaveLength(1);
  });

  it("is still on after signing in again, because the API holds it", async () => {
    const fetchImpl = fetchWithOlderJob();
    const first = renderJobsPage("/jobs", { fetchImpl });
    const user = await openCompletedTab();
    await user.click(screen.getByRole("switch", { name: SWITCH_NAME }));
    expect(await screen.findByText("JB-0900")).toBeInTheDocument();
    first.unmount();

    // A new session: nothing is carried over in the browser, only GET /me.
    renderJobsPage("/jobs", { fetchImpl });
    await openCompletedTab();

    expect(screen.getByRole("switch", { name: SWITCH_NAME })).toBeChecked();
    expect(await screen.findByText("JB-0900")).toBeInTheDocument();
  });

  it("does no age filtering of its own", async () => {
    // Completed long ago, yet listed because that is what the API returned.
    const ancient = {
      ...recentJob,
      id: "10510510-1111-1111-1111-111111111105",
      reference: "JB-0001",
      createdAt: "2020-01-01T00:00:00.000Z",
      deliveryRecord: {
        recipient: "Someone",
        noRecipient: false,
        deliveredAt: "2020-01-01T01:00:00.000Z",
      },
    };
    renderJobsPage("/jobs", {
      fetchImpl: stubJobsFetch(mockAuthUser, { completed: [ancient] }),
    });
    await openCompletedTab();

    expect(screen.getByText("JB-0001")).toBeInTheDocument();
  });

  it("keeps the setting out of localStorage and sessionStorage", async () => {
    const fetchImpl = fetchWithOlderJob();
    renderJobsPage("/jobs", { fetchImpl });
    const user = await openCompletedTab();
    const setItem = vi.spyOn(Storage.prototype, "setItem");

    await user.click(screen.getByRole("switch", { name: SWITCH_NAME }));
    expect(await screen.findByText("JB-0900")).toBeInTheDocument();

    const written = setItem.mock.calls.map(([key, value]) => `${key}=${value}`);
    expect(written.filter((entry) => /complet|show/i.test(entry))).toEqual([]);
    setItem.mockRestore();
  });

  it("does not crash when an older API sends no settings", async () => {
    setAuthToken("test-google-id-token");
    const stub = fetchWithOlderJob();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const response = await stub(input, init);
        if (String(input).endsWith("/me")) {
          const { settings: _settings, ...profile } = await response.json();
          return new Response(JSON.stringify(profile), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        return response;
      }),
    );
    const router = createMemoryRouter(
      [
        {
          path: "/jobs",
          element: (
            <AuthProvider>
              <JobsPage />
            </AuthProvider>
          ),
        },
      ],
      { initialEntries: ["/jobs"] },
    );
    render(<RouterProvider router={router} />);
    await openCompletedTab();

    expect(screen.getByRole("switch", { name: SWITCH_NAME })).not.toBeChecked();
    expect(screen.getByText("JB-1020")).toBeInTheDocument();
  });

  it("says when nothing was completed in the last 24 hours", async () => {
    renderJobsPage("/jobs", {
      fetchImpl: stubJobsFetch(mockAuthUser, { completed: [] }),
    });
    await waitFor(() => {
      expect(screen.getByRole("tab", { name: /Completed/ })).toBeVisible();
    });
    await userEvent.click(screen.getByRole("tab", { name: /Completed/ }));

    expect(
      screen.getByText("No jobs completed in the last 24 hours."),
    ).toBeInTheDocument();
  });
});

describe("Sort by", () => {
  function requestsTo(
    fetchImpl: ReturnType<typeof stubJobsFetch>,
    method: string,
    pathEnd: string,
  ) {
    return fetchImpl.mock.calls.filter(
      ([url, init]) =>
        String(url).endsWith(pathEnd) &&
        (init?.method?.toUpperCase() ?? "GET") === method,
    );
  }

  it("is visible on Active and Completed with the saved default", async () => {
    renderJobsPage("/jobs");
    await waitForJobsLoaded();

    const sort = screen.getByLabelText("Sort by");
    expect(sort).toHaveValue("createdAt");

    await userEvent.click(screen.getByRole("tab", { name: /Completed/ }));
    expect(screen.getByLabelText("Sort by")).toHaveValue("createdAt");
  });

  it("starts on last updated when the signed-in user has saved it", async () => {
    renderJobsPage("/jobs", {
      fetchImpl: stubJobsFetch({
        ...mockAuthUser,
        settings: {
          showCompletedJobs: false,
          jobListSort: "updatedAt",
          jobListSortDirection: "newest",
          jobListLayout: "list",
          fontScale: "default",
        },
      }),
    });
    await waitForJobsLoaded();

    expect(screen.getByLabelText("Sort by")).toHaveValue("updatedAt");
  });

  it("saves through PATCH /me, then refetches both job lists", async () => {
    const fetchImpl = stubJobsFetch(mockAuthUser);
    renderJobsPage("/jobs", { fetchImpl });
    await waitForJobsLoaded();
    const user = userEvent.setup();

    const activeBefore = requestsTo(fetchImpl, "GET", "/jobs/active").length;
    const completedBefore = requestsTo(
      fetchImpl,
      "GET",
      "/jobs/completed",
    ).length;

    await user.selectOptions(screen.getByLabelText("Sort by"), "updatedAt");

    await waitFor(() => {
      expect(screen.getByLabelText("Sort by")).toHaveValue("updatedAt");
    });
    expect(screen.getByLabelText("Sort by")).toBeEnabled();

    const patches = requestsTo(fetchImpl, "PATCH", "/me");
    expect(patches).toHaveLength(1);
    expect(JSON.parse(String(patches[0][1]?.body))).toEqual({
      jobListSort: "updatedAt",
    });
    expect(requestsTo(fetchImpl, "GET", "/jobs/active")).toHaveLength(
      activeBefore + 1,
    );
    expect(requestsTo(fetchImpl, "GET", "/jobs/completed")).toHaveLength(
      completedBefore + 1,
    );

    const order = fetchImpl.mock.calls.map(
      ([url, init]) => `${init?.method ?? "GET"} ${String(url)}`,
    );
    const patchAt = order.findIndex((call) => call.startsWith("PATCH"));
    expect(
      order.slice(patchAt + 1).some((call) => call.endsWith("/jobs/active")),
    ).toBe(true);
    expect(
      order.slice(patchAt + 1).some((call) => call.endsWith("/jobs/completed")),
    ).toBe(true);
  });

  it("goes back and shows an error when the save fails", async () => {
    const fetchImpl = stubJobsFetch(mockAuthUser, { failSettingsSave: true });
    renderJobsPage("/jobs", { fetchImpl });
    await waitForJobsLoaded();
    const user = userEvent.setup();
    const activeBefore = requestsTo(fetchImpl, "GET", "/jobs/active").length;

    await user.selectOptions(screen.getByLabelText("Sort by"), "updatedAt");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not save your setting.",
    );
    expect(screen.getByLabelText("Sort by")).toHaveValue("createdAt");
    expect(screen.getByLabelText("Sort by")).toBeEnabled();
    expect(requestsTo(fetchImpl, "GET", "/jobs/active")).toHaveLength(
      activeBefore,
    );
  });

  it("orders newest first until the user chooses oldest", async () => {
    renderJobsPage("/jobs");
    await waitForJobsLoaded();

    const order = screen.getByLabelText("Order");
    expect(order).toHaveValue("newest");

    await userEvent.click(screen.getByRole("tab", { name: /Completed/ }));
    expect(screen.getByLabelText("Order")).toHaveValue("newest");
  });

  it("starts on oldest first when the signed-in user has saved it", async () => {
    renderJobsPage("/jobs", {
      fetchImpl: stubJobsFetch({
        ...mockAuthUser,
        settings: {
          showCompletedJobs: false,
          jobListSort: "createdAt",
          jobListSortDirection: "oldest",
          jobListLayout: "list",
          fontScale: "default",
        },
      }),
    });
    await waitForJobsLoaded();

    expect(screen.getByLabelText("Order")).toHaveValue("oldest");
  });

  it("saves oldest first through PATCH /me, then refetches both job lists", async () => {
    const fetchImpl = stubJobsFetch(mockAuthUser);
    renderJobsPage("/jobs", { fetchImpl });
    await waitForJobsLoaded();
    const user = userEvent.setup();

    const activeBefore = requestsTo(fetchImpl, "GET", "/jobs/active").length;
    const completedBefore = requestsTo(
      fetchImpl,
      "GET",
      "/jobs/completed",
    ).length;

    await user.selectOptions(screen.getByLabelText("Order"), "oldest");

    await waitFor(() => {
      expect(screen.getByLabelText("Order")).toHaveValue("oldest");
    });
    expect(screen.getByLabelText("Order")).toBeEnabled();

    const patches = requestsTo(fetchImpl, "PATCH", "/me");
    expect(patches).toHaveLength(1);
    expect(JSON.parse(String(patches[0][1]?.body))).toEqual({
      jobListSortDirection: "oldest",
    });
    expect(requestsTo(fetchImpl, "GET", "/jobs/active")).toHaveLength(
      activeBefore + 1,
    );
    expect(requestsTo(fetchImpl, "GET", "/jobs/completed")).toHaveLength(
      completedBefore + 1,
    );

    const calls = fetchImpl.mock.calls.map(
      ([url, init]) => `${init?.method ?? "GET"} ${String(url)}`,
    );
    const patchAt = calls.findIndex((call) => call.startsWith("PATCH"));
    expect(
      calls.slice(patchAt + 1).some((call) => call.endsWith("/jobs/active")),
    ).toBe(true);
    expect(
      calls.slice(patchAt + 1).some((call) => call.endsWith("/jobs/completed")),
    ).toBe(true);
  });

  it("restores newest first when saving the order fails", async () => {
    const fetchImpl = stubJobsFetch(mockAuthUser, { failSettingsSave: true });
    renderJobsPage("/jobs", { fetchImpl });
    await waitForJobsLoaded();
    const user = userEvent.setup();
    const activeBefore = requestsTo(fetchImpl, "GET", "/jobs/active").length;

    await user.selectOptions(screen.getByLabelText("Order"), "oldest");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not save your setting.",
    );
    expect(screen.getByLabelText("Order")).toHaveValue("newest");
    expect(screen.getByLabelText("Order")).toBeEnabled();
    expect(requestsTo(fetchImpl, "GET", "/jobs/active")).toHaveLength(
      activeBefore,
    );
  });
});

describe("Job layout", () => {
  function requestsTo(
    fetchImpl: ReturnType<typeof stubJobsFetch>,
    method: string,
    pathEnd: string,
  ) {
    return fetchImpl.mock.calls.filter(
      ([url, init]) =>
        String(url).endsWith(pathEnd) &&
        (init?.method?.toUpperCase() ?? "GET") === method,
    );
  }

  function boardList() {
    return screen.getByTestId("jobs-board-list");
  }

  it("is visible on Active and Completed with list selected by default", async () => {
    renderJobsPage("/jobs");
    await waitForJobsLoaded();

    expect(screen.getByRole("button", { name: "List layout" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(
      screen.getByRole("button", { name: "Cards layout" }),
    ).toHaveAttribute("aria-pressed", "false");
    expect(boardList().className).toContain("flex-col");

    await userEvent.click(screen.getByRole("tab", { name: /Completed/ }));
    expect(screen.getByRole("button", { name: "List layout" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("starts on cards when the signed-in user has saved it", async () => {
    renderJobsPage("/jobs", {
      fetchImpl: stubJobsFetch({
        ...mockAuthUser,
        settings: {
          showCompletedJobs: false,
          jobListSort: "createdAt",
          jobListSortDirection: "newest",
          jobListLayout: "cards",
          fontScale: "default",
        },
      }),
    });
    await waitForJobsLoaded();

    expect(
      screen.getByRole("button", { name: "Cards layout" }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(boardList().className).toContain("grid-cols-1");
  });

  it("saves through PATCH /me and switches layout without refetching jobs", async () => {
    const fetchImpl = stubJobsFetch(mockAuthUser);
    renderJobsPage("/jobs", { fetchImpl });
    await waitForJobsLoaded();
    const user = userEvent.setup();

    const activeBefore = requestsTo(fetchImpl, "GET", "/jobs/active").length;
    const completedBefore = requestsTo(
      fetchImpl,
      "GET",
      "/jobs/completed",
    ).length;

    await user.click(screen.getByRole("button", { name: "Cards layout" }));

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: "Cards layout" }),
      ).toHaveAttribute("aria-pressed", "true");
    });
    expect(boardList().className).toContain("md:grid-cols-2");

    const patches = requestsTo(fetchImpl, "PATCH", "/me");
    expect(patches).toHaveLength(1);
    expect(JSON.parse(String(patches[0][1]?.body))).toEqual({
      jobListLayout: "cards",
    });
    expect(requestsTo(fetchImpl, "GET", "/jobs/active")).toHaveLength(
      activeBefore,
    );
    expect(requestsTo(fetchImpl, "GET", "/jobs/completed")).toHaveLength(
      completedBefore,
    );
  });

  it("goes back and shows an error when the save fails", async () => {
    const fetchImpl = stubJobsFetch(mockAuthUser, { failSettingsSave: true });
    renderJobsPage("/jobs", { fetchImpl });
    await waitForJobsLoaded();
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: "Cards layout" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not save your setting.",
    );
    expect(screen.getByRole("button", { name: "List layout" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(
      screen.getByRole("button", { name: "Cards layout" }),
    ).toHaveAttribute("aria-pressed", "false");
    expect(boardList().className).toContain("flex-col");
  });
});
