import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { Role } from "~/lib/roles";

import { mockAuthUser, stubAuthenticatedFetch } from "./auth-fixtures";
import { stubBikesFetch } from "./bike-fixtures";
import { appRoutes } from "./routes-config";
import { renderWithRouter } from "./test-utils";

vi.mock("~/lib/google-sign-in", () => ({
  mountGoogleSignInButton: vi.fn(
    async (
      container: HTMLElement,
      options: {
        onCredential: (idToken: string) => void | Promise<void>;
      },
    ) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = "Sign in with Google";
      button.addEventListener("click", () => {
        void options.onCredential("fresh-google-id-token");
      });
      container.replaceChildren(button);
      return () => {
        container.replaceChildren();
      };
    },
  ),
}));

describe("routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("redirects / to /login when unauthenticated", async () => {
    const { router } = renderWithRouter(appRoutes, "/");

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/login");
    });
    expect(
      screen.getByRole("heading", { name: "Sign in to Plasma Controller" }),
    ).toBeInTheDocument();
  });

  it("redirects / to /jobs when authenticated", async () => {
    const { router } = renderWithRouter(appRoutes, "/", {
      authenticated: true,
    });

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/jobs");
    });
  });

  it("renders the public locate page without signing in", async () => {
    window.location.hash = "";
    renderWithRouter(appRoutes, "/locate");

    expect(
      await screen.findByRole("heading", { name: "Share your pickup" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("This link is no longer available."),
    ).toBeInTheDocument();
  });

  it("renders the login page at /login", async () => {
    renderWithRouter(appRoutes, "/login");

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: "Sign in to Plasma Controller" }),
      ).toBeInTheDocument();
    });
    expect(
      await screen.findByRole("button", { name: "Sign in with Google" }),
    ).toBeInTheDocument();
  });

  it("redirects unauthenticated /jobs to /login", async () => {
    const { router } = renderWithRouter(appRoutes, "/jobs");

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/login");
    });
  });

  it("renders the dashboard within the app layout at /dashboard", async () => {
    renderWithRouter(appRoutes, "/dashboard", { authenticated: true });

    await waitFor(() => {
      expect(screen.getByText("Plasma Controller")).toBeInTheDocument();
    });
    expect(
      screen.getByRole("heading", { name: "Dashboard" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Open user menu" }),
    ).toBeInTheDocument();
  });

  it("renders the jobs page within the app layout at /jobs", async () => {
    renderWithRouter(appRoutes, "/jobs", { authenticated: true });

    expect(
      await screen.findByRole("heading", { name: "Jobs" }, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "New job" })).toHaveAttribute(
      "href",
      "/jobs/new",
    );
    expect(
      await screen.findByText("JB-1042", {}, { timeout: 5000 }),
    ).toBeInTheDocument();
  });

  it("renders the shifts page within the app layout at /shifts", async () => {
    renderWithRouter(appRoutes, "/shifts", { authenticated: true });

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: "Shifts" }),
      ).toBeInTheDocument();
    });
    expect(
      screen.getByRole("button", { name: "Log on rider" }),
    ).toBeInTheDocument();
  });

  it("navigates between Jobs and Shifts using the primary nav", async () => {
    const user = userEvent.setup();
    const { router } = renderWithRouter(appRoutes, "/jobs", {
      authenticated: true,
    });

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Jobs" })).toBeInTheDocument();
    });

    await user.click(
      screen.getByRole("link", { name: "Shifts", current: false }),
    );

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/shifts");
      expect(
        screen.getByRole("heading", { name: "Shifts" }),
      ).toBeInTheDocument();
    });
  });

  it("renders the new job page at /jobs/new without the jobs board", async () => {
    renderWithRouter(appRoutes, "/jobs/new", { authenticated: true });

    expect(
      await screen.findByRole("heading", { name: "New job", level: 1 }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/Caller/i)).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Jobs", level: 1 }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("JB-1042")).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("opens the assign rider drawer at /jobs/new/assign without the jobs board", async () => {
    renderWithRouter(appRoutes, "/jobs/new/assign", { authenticated: true });

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: "Assign rider", level: 2 }),
      ).toBeInTheDocument();
    });
    expect(
      screen.queryByRole("heading", { name: "Jobs", level: 1 }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("JB-1042")).not.toBeInTheDocument();
  });

  it("navigates from login to jobs when signing in", async () => {
    const fetchMock = stubAuthenticatedFetch(mockAuthUser);
    const user = userEvent.setup();
    const { router } = renderWithRouter(appRoutes, "/login");

    // renderWithRouter stubs a 401 fetch for unauthenticated mounts; replace
    // it before sign-in so /me succeeds with the Google ID token.
    vi.stubGlobal("fetch", fetchMock);

    const button = await screen.findByRole("button", {
      name: "Sign in with Google",
    });
    await user.click(button);

    // Wait for the jobs UI, not only the router pathname — LoginForm renders
    // <Navigate /> first, so pathname can update a tick before Jobs mounts.
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/jobs");
      expect(screen.getByRole("heading", { name: "Jobs" })).toBeInTheDocument();
    });
    expect(screen.getByText("Plasma Controller")).toBeInTheDocument();
  });

  it("sends signed-in users with no Plasma roles to /no-access", async () => {
    const { router } = renderWithRouter(appRoutes, "/jobs", {
      authenticated: true,
      user: { ...mockAuthUser, roles: [] },
    });

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/no-access");
      expect(
        screen.getByRole("heading", {
          name: "You don’t have access to Plasma",
        }),
      ).toBeInTheDocument();
    });
    expect(
      screen.queryByRole("navigation", { name: "Primary" }),
    ).not.toBeInTheDocument();
  });

  it("asks multi-role users to choose a session role before the jobs board", async () => {
    const user = userEvent.setup();
    const { router } = renderWithRouter(appRoutes, "/jobs", {
      authenticated: true,
      user: {
        ...mockAuthUser,
        roles: [Role.Controller, Role.Trustee],
      },
    });

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/select-role");
      expect(
        screen.getByRole("heading", { name: "Choose your role" }),
      ).toBeInTheDocument();
    });

    await user.click(screen.getByRole("radio", { name: "Trustee" }));
    await user.click(screen.getByRole("button", { name: "Continue" }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/jobs");
      expect(screen.getByRole("heading", { name: "Jobs" })).toBeInTheDocument();
    });
    expect(screen.getByRole("link", { name: "Jobs" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Shifts" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Open user menu" }));
    await waitFor(() => {
      expect(screen.getByText("Trustee")).toBeInTheDocument();
    });
  });

  it("renders the bikes fleet page for trustees", async () => {
    renderWithRouter(appRoutes, "/bikes", {
      authenticated: true,
      user: { ...mockAuthUser, roles: [Role.Trustee] },
      fetchStub: stubBikesFetch({ ...mockAuthUser, roles: [Role.Trustee] }),
    });

    expect(
      await screen.findByRole("heading", { name: "Bikes" }),
    ).toBeInTheDocument();
    expect(await screen.findByText("CF12 ABC")).toBeInTheDocument();
  });

  it("shows bikes and not operations in nav for controllers", async () => {
    vi.stubGlobal("fetch", stubAuthenticatedFetch(mockAuthUser));

    renderWithRouter(appRoutes, "/jobs", {
      authenticated: true,
      user: mockAuthUser,
    });

    await waitFor(() => {
      expect(screen.getByRole("link", { name: "Jobs" })).toBeInTheDocument();
    });

    expect(screen.getByRole("link", { name: "Bikes" })).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Operations" }),
    ).not.toBeInTheDocument();
  });

  it("shows the audit log link for trustees", async () => {
    vi.stubGlobal(
      "fetch",
      stubAuthenticatedFetch({ ...mockAuthUser, roles: [Role.Trustee] }),
    );

    renderWithRouter(appRoutes, "/jobs", {
      authenticated: true,
      user: { ...mockAuthUser, roles: [Role.Trustee] },
    });

    expect(
      await screen.findByRole("link", { name: "Audit log" }),
    ).toHaveAttribute("href", "/audit");
  });

  it("redirects controllers away from the audit log", async () => {
    vi.stubGlobal("fetch", stubAuthenticatedFetch(mockAuthUser));

    const { router } = renderWithRouter(appRoutes, "/audit", {
      authenticated: true,
      user: mockAuthUser,
    });

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/jobs");
    });
  });

  it("redirects controllers away from operations", async () => {
    vi.stubGlobal("fetch", stubAuthenticatedFetch(mockAuthUser));

    const { router } = renderWithRouter(appRoutes, "/operations", {
      authenticated: true,
      user: mockAuthUser,
    });

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/jobs");
    });
  });

  it("lists the job contents link in the Operations header for trustees", async () => {
    vi.stubGlobal(
      "fetch",
      stubAuthenticatedFetch({ ...mockAuthUser, roles: [Role.Trustee] }),
    );

    renderWithRouter(appRoutes, "/operations/section-172", {
      authenticated: true,
      user: { ...mockAuthUser, roles: [Role.Trustee] },
    });

    expect(
      await screen.findByRole("link", { name: "Job contents" }),
    ).toHaveAttribute("href", "/operations/job-contents");
  });

  it("lists the blood bike groups link in the Operations header for trustees", async () => {
    vi.stubGlobal(
      "fetch",
      stubAuthenticatedFetch({ ...mockAuthUser, roles: [Role.Trustee] }),
    );

    renderWithRouter(appRoutes, "/operations/section-172", {
      authenticated: true,
      user: { ...mockAuthUser, roles: [Role.Trustee] },
    });

    expect(
      await screen.findByRole("link", { name: "Blood bike groups" }),
    ).toHaveAttribute("href", "/operations/blood-bike-groups");
  });

  it("renders the job contents page for trustees", async () => {
    vi.stubGlobal(
      "fetch",
      stubAuthenticatedFetch({ ...mockAuthUser, roles: [Role.Trustee] }),
    );

    renderWithRouter(appRoutes, "/operations/job-contents", {
      authenticated: true,
      user: { ...mockAuthUser, roles: [Role.Trustee] },
    });

    expect(
      await screen.findByRole("heading", { name: "Job contents" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("New contents")).toBeInTheDocument();
  });

  it("renders the blood bike groups page for trustees", async () => {
    vi.stubGlobal(
      "fetch",
      stubAuthenticatedFetch({ ...mockAuthUser, roles: [Role.Trustee] }),
    );

    renderWithRouter(appRoutes, "/operations/blood-bike-groups", {
      authenticated: true,
      user: { ...mockAuthUser, roles: [Role.Trustee] },
    });

    expect(
      await screen.findByRole("heading", { name: "Blood bike groups" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("New blood bike group")).toBeInTheDocument();
  });

  it("redirects controllers away from the job contents page", async () => {
    vi.stubGlobal("fetch", stubAuthenticatedFetch(mockAuthUser));

    const { router } = renderWithRouter(appRoutes, "/operations/job-contents", {
      authenticated: true,
      user: mockAuthUser,
    });

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/jobs");
    });
    expect(
      screen.queryByRole("heading", { name: "Job contents" }),
    ).not.toBeInTheDocument();
  });

  it("redirects controllers away from the blood bike groups page", async () => {
    vi.stubGlobal("fetch", stubAuthenticatedFetch(mockAuthUser));

    const { router } = renderWithRouter(
      appRoutes,
      "/operations/blood-bike-groups",
      {
        authenticated: true,
        user: mockAuthUser,
      },
    );

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/jobs");
    });
    expect(
      screen.queryByRole("heading", { name: "Blood bike groups" }),
    ).not.toBeInTheDocument();
  });

  it("shows operations child nav in the header for trustees", async () => {
    vi.stubGlobal(
      "fetch",
      stubAuthenticatedFetch({ ...mockAuthUser, roles: [Role.Trustee] }),
    );

    renderWithRouter(appRoutes, "/operations/section-172", {
      authenticated: true,
      user: { ...mockAuthUser, roles: [Role.Trustee] },
    });

    expect(
      await screen.findByRole("heading", { name: "Operations" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("navigation", { name: "Secondary" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Postcode areas" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Scheduled runs" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Section 172" }),
    ).toBeInTheDocument();
  });

  it("shows Schedule in the primary nav for trustees", async () => {
    vi.stubGlobal(
      "fetch",
      stubAuthenticatedFetch({ ...mockAuthUser, roles: [Role.Trustee] }),
    );

    renderWithRouter(appRoutes, "/jobs", {
      authenticated: true,
      user: { ...mockAuthUser, roles: [Role.Trustee] },
    });

    expect(
      await screen.findByRole("link", { name: "Schedule" }),
    ).toHaveAttribute("href", "/schedule");
  });

  it("redirects the old scheduled runs path to Schedule", async () => {
    vi.stubGlobal(
      "fetch",
      stubAuthenticatedFetch({ ...mockAuthUser, roles: [Role.Trustee] }),
    );

    const { router } = renderWithRouter(
      appRoutes,
      "/operations/scheduled-jobs",
      {
        authenticated: true,
        user: { ...mockAuthUser, roles: [Role.Trustee] },
      },
    );

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/schedule");
    });
    expect(
      await screen.findByRole("heading", { name: "Schedule" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("navigation", { name: "Secondary" }),
    ).not.toBeInTheDocument();
  });

  it("redirects controllers away from Schedule", async () => {
    vi.stubGlobal("fetch", stubAuthenticatedFetch(mockAuthUser));

    const { router } = renderWithRouter(appRoutes, "/schedule", {
      authenticated: true,
      user: mockAuthUser,
    });

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/jobs");
    });
  });
});
