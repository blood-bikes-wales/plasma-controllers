import { render, screen, waitFor } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { clearActiveRole } from "~/lib/active-role";
import { AuthProvider, useAuth } from "~/lib/auth";
import { clearAuthToken, getAuthToken, setAuthToken } from "~/lib/auth-token";

import {
  mockAuthUser,
  stubAuthenticatedFetch,
} from "../../tests/auth-fixtures";

afterEach(() => {
  clearAuthToken();
  clearActiveRole();
  document.documentElement.style.removeProperty("--plasma-font-scale");
  vi.unstubAllGlobals();
});

function AuthProbe() {
  const {
    user,
    status,
    loginWithCredential,
    logout,
    setShowCompletedJobs,
    setJobListSort,
    setJobListSortDirection,
    setJobListLayout,
    setFontScale,
  } = useAuth();

  return (
    <div>
      <span data-testid="status">{status}</span>
      <span data-testid="name">{user?.name ?? ""}</span>
      <span data-testid="show-completed">
        {String(user?.settings.showCompletedJobs)}
      </span>
      <span data-testid="job-list-sort">
        {user?.settings.jobListSort ?? ""}
      </span>
      <span data-testid="job-list-order">
        {user?.settings.jobListSortDirection ?? ""}
      </span>
      <span data-testid="job-list-layout">
        {user?.settings.jobListLayout ?? ""}
      </span>
      <span data-testid="font-scale">{user?.settings.fontScale ?? ""}</span>
      <button type="button" onClick={() => void setShowCompletedJobs(true)}>
        Show all
      </button>
      <button type="button" onClick={() => void setJobListSort("updatedAt")}>
        Sort updated
      </button>
      <button
        type="button"
        onClick={() => void setJobListSortDirection("oldest")}
      >
        Order oldest
      </button>
      <button type="button" onClick={() => void setJobListLayout("cards")}>
        Layout cards
      </button>
      <button type="button" onClick={() => void setFontScale("large")}>
        Font large
      </button>
      <button
        type="button"
        onClick={() => void loginWithCredential("fresh-id-token")}
      >
        Login
      </button>
      <button type="button" onClick={logout}>
        Logout
      </button>
    </div>
  );
}

function renderAuth() {
  const router = createMemoryRouter(
    [
      {
        path: "/",
        element: (
          <AuthProvider>
            <AuthProbe />
          </AuthProvider>
        ),
      },
      { path: "/login", element: <div>Login page</div> },
    ],
    { initialEntries: ["/"] },
  );

  return render(<RouterProvider router={router} />);
}

describe("AuthProvider", () => {
  it("loads the profile from GET /me with the stored Bearer token", async () => {
    setAuthToken("stored-google-id-token");
    const fetchMock = stubAuthenticatedFetch(mockAuthUser);
    vi.stubGlobal("fetch", fetchMock);

    renderAuth();

    await waitFor(() => {
      expect(screen.getByTestId("status")).toHaveTextContent("authenticated");
    });
    expect(screen.getByTestId("name")).toHaveTextContent(mockAuthUser.name);

    const call = fetchMock.mock.calls[0];
    expect(String(call?.[0])).toContain("/me");
    expect(new Headers(call?.[1]?.headers).get("Authorization")).toBe(
      "Bearer stored-google-id-token",
    );
  });

  it("validates login via GET /me using the Google ID token as Bearer", async () => {
    const fetchMock = stubAuthenticatedFetch(mockAuthUser);
    vi.stubGlobal("fetch", fetchMock);

    renderAuth();

    await waitFor(() => {
      expect(screen.getByTestId("status")).toHaveTextContent("unauthenticated");
    });

    screen.getByRole("button", { name: "Login" }).click();

    await waitFor(() => {
      expect(screen.getByTestId("status")).toHaveTextContent("authenticated");
    });
    expect(screen.getByTestId("name")).toHaveTextContent(mockAuthUser.name);
    expect(getAuthToken()).toBe("fresh-id-token");

    const meCall = fetchMock.mock.calls.find((call) =>
      String(call[0]).includes("/me"),
    );
    expect(new Headers(meCall?.[1]?.headers).get("Authorization")).toBe(
      "Bearer fresh-id-token",
    );
  });

  it("clears the session when GET /me returns 401", async () => {
    setAuthToken("expired-token");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        return new Response(JSON.stringify({ message: "Unauthenticated." }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        });
      }),
    );

    renderAuth();

    await waitFor(() => {
      expect(screen.getByTestId("status")).toHaveTextContent("unauthenticated");
    });
    expect(getAuthToken()).toBeNull();
  });

  it("keeps the session when GET /me fails with a transient error", async () => {
    setAuthToken("stored-google-id-token");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        return new Response(JSON.stringify({ message: "Server error" }), {
          status: 500,
          headers: { "Content-Type": "application/json" },
        });
      }),
    );

    renderAuth();

    await waitFor(() => {
      expect(screen.getByTestId("status")).toHaveTextContent("authenticated");
    });
    expect(getAuthToken()).toBe("stored-google-id-token");
  });

  it("keeps an authenticated session when /me returns no Plasma roles", async () => {
    setAuthToken("stored-google-id-token");
    vi.stubGlobal(
      "fetch",
      stubAuthenticatedFetch({ ...mockAuthUser, roles: [] }),
    );

    renderAuth();

    await waitFor(() => {
      expect(screen.getByTestId("status")).toHaveTextContent("authenticated");
    });
    expect(screen.getByTestId("name")).toHaveTextContent(mockAuthUser.name);
    expect(getAuthToken()).toBe("stored-google-id-token");
  });

  it("exposes the saved settings from GET /me", async () => {
    setAuthToken("stored-google-id-token");
    vi.stubGlobal(
      "fetch",
      stubAuthenticatedFetch({
        ...mockAuthUser,
        settings: {
          showCompletedJobs: true,
          jobListSort: "updatedAt",
          jobListSortDirection: "oldest",
          jobListLayout: "cards",
          fontScale: "extraLarge",
        },
      }),
    );

    renderAuth();

    await waitFor(() => {
      expect(screen.getByTestId("show-completed")).toHaveTextContent("true");
    });
    expect(screen.getByTestId("job-list-sort")).toHaveTextContent("updatedAt");
    expect(screen.getByTestId("job-list-order")).toHaveTextContent("oldest");
    expect(screen.getByTestId("job-list-layout")).toHaveTextContent("cards");
    expect(screen.getByTestId("font-scale")).toHaveTextContent("extraLarge");
    expect(
      document.documentElement.style.getPropertyValue("--plasma-font-scale"),
    ).toBe("1.5");
  });

  it("falls back to the defaults when an older API sends no settings", async () => {
    setAuthToken("stored-google-id-token");
    const { settings: _settings, ...olderResponse } = mockAuthUser;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        return new Response(JSON.stringify(olderResponse), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }),
    );

    renderAuth();

    await waitFor(() => {
      expect(screen.getByTestId("status")).toHaveTextContent("authenticated");
    });
    expect(screen.getByTestId("name")).toHaveTextContent(mockAuthUser.name);
    expect(screen.getByTestId("show-completed")).toHaveTextContent("false");
    expect(screen.getByTestId("job-list-sort")).toHaveTextContent("createdAt");
    expect(screen.getByTestId("job-list-order")).toHaveTextContent("newest");
    expect(screen.getByTestId("job-list-layout")).toHaveTextContent("list");
    expect(screen.getByTestId("font-scale")).toHaveTextContent("default");
  });

  it("updates the user's settings once PATCH /me has saved them", async () => {
    setAuthToken("stored-google-id-token");
    let settings = {
      showCompletedJobs: false,
      jobListSort: "createdAt" as const,
      jobListSortDirection: "newest" as const,
      jobListLayout: "list" as const,
      fontScale: "default" as const,
    };
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, init?: RequestInit) => {
        const body = init?.body ? JSON.parse(String(init.body)) : {};
        settings = {
          showCompletedJobs:
            typeof body.showCompletedJobs === "boolean"
              ? body.showCompletedJobs
              : settings.showCompletedJobs,
          jobListSort:
            body.jobListSort === "updatedAt" || body.jobListSort === "createdAt"
              ? body.jobListSort
              : settings.jobListSort,
          jobListSortDirection:
            body.jobListSortDirection === "newest" ||
            body.jobListSortDirection === "oldest"
              ? body.jobListSortDirection
              : settings.jobListSortDirection,
          jobListLayout:
            body.jobListLayout === "list" || body.jobListLayout === "cards"
              ? body.jobListLayout
              : settings.jobListLayout,
          fontScale:
            body.fontScale === "small" ||
            body.fontScale === "default" ||
            body.fontScale === "large" ||
            body.fontScale === "extraLarge"
              ? body.fontScale
              : settings.fontScale,
        };
        return new Response(JSON.stringify({ ...mockAuthUser, settings }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      },
    );
    vi.stubGlobal("fetch", fetchMock);

    renderAuth();
    await waitFor(() => {
      expect(screen.getByTestId("show-completed")).toHaveTextContent("false");
    });

    screen.getByRole("button", { name: "Show all" }).click();

    await waitFor(() => {
      expect(screen.getByTestId("show-completed")).toHaveTextContent("true");
    });
    const showPatch = fetchMock.mock.calls.find(
      (call) => call[1]?.method === "PATCH",
    );
    expect(String(showPatch?.[0])).toMatch(/\/me$/);
    expect(JSON.parse(String(showPatch?.[1]?.body))).toEqual({
      showCompletedJobs: true,
    });

    screen.getByRole("button", { name: "Sort updated" }).click();

    await waitFor(() => {
      expect(screen.getByTestId("job-list-sort")).toHaveTextContent(
        "updatedAt",
      );
    });
    const sortPatch = fetchMock.mock.calls
      .filter((call) => call[1]?.method === "PATCH")
      .at(-1);
    expect(JSON.parse(String(sortPatch?.[1]?.body))).toEqual({
      jobListSort: "updatedAt",
    });

    screen.getByRole("button", { name: "Order oldest" }).click();

    await waitFor(() => {
      expect(screen.getByTestId("job-list-order")).toHaveTextContent("oldest");
    });
    const orderPatch = fetchMock.mock.calls
      .filter((call) => call[1]?.method === "PATCH")
      .at(-1);
    expect(JSON.parse(String(orderPatch?.[1]?.body))).toEqual({
      jobListSortDirection: "oldest",
    });

    screen.getByRole("button", { name: "Layout cards" }).click();

    await waitFor(() => {
      expect(screen.getByTestId("job-list-layout")).toHaveTextContent("cards");
    });
    const layoutPatch = fetchMock.mock.calls
      .filter((call) => call[1]?.method === "PATCH")
      .at(-1);
    expect(JSON.parse(String(layoutPatch?.[1]?.body))).toEqual({
      jobListLayout: "cards",
    });

    screen.getByRole("button", { name: "Font large" }).click();

    await waitFor(() => {
      expect(screen.getByTestId("font-scale")).toHaveTextContent("large");
    });
    const fontPatch = fetchMock.mock.calls
      .filter((call) => call[1]?.method === "PATCH")
      .at(-1);
    expect(JSON.parse(String(fontPatch?.[1]?.body))).toEqual({
      fontScale: "large",
    });
    expect(
      document.documentElement.style.getPropertyValue("--plasma-font-scale"),
    ).toBe("1.25");
  });
});
