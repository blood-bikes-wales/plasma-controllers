import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "~/lib/api-client";
import { clearAuthToken, setAuthToken } from "~/lib/auth-token";
import {
  DEFAULT_USER_SETTINGS,
  parseUserSettings,
  saveJobListLayout,
  saveJobListSort,
  saveJobListSortDirection,
  saveShowCompletedJobs,
} from "~/lib/user-settings";

afterEach(() => {
  clearAuthToken();
  vi.unstubAllGlobals();
});

describe("parseUserSettings", () => {
  it("reads the saved values", () => {
    expect(
      parseUserSettings({
        showCompletedJobs: true,
        jobListSort: "updatedAt",
        jobListSortDirection: "oldest",
        jobListLayout: "cards",
      }),
    ).toEqual({
      showCompletedJobs: true,
      jobListSort: "updatedAt",
      jobListSortDirection: "oldest",
      jobListLayout: "cards",
    });
    expect(
      parseUserSettings({
        showCompletedJobs: false,
        jobListSort: "createdAt",
        jobListSortDirection: "newest",
        jobListLayout: "list",
      }),
    ).toEqual({
      showCompletedJobs: false,
      jobListSort: "createdAt",
      jobListSortDirection: "newest",
      jobListLayout: "list",
    });
  });

  it.each([
    undefined,
    null,
    "yes",
    [],
    {},
    {
      showCompletedJobs: "true",
      jobListSort: "priority",
      jobListSortDirection: "asc",
      jobListLayout: "table",
    },
  ])("falls back to the defaults for %j", (value) => {
    expect(parseUserSettings(value)).toEqual(DEFAULT_USER_SETTINGS);
  });

  it("fills only the missing fields with defaults", () => {
    expect(parseUserSettings({ showCompletedJobs: true })).toEqual({
      showCompletedJobs: true,
      jobListSort: "createdAt",
      jobListSortDirection: "newest",
      jobListLayout: "list",
    });
    expect(parseUserSettings({ jobListSort: "updatedAt" })).toEqual({
      showCompletedJobs: false,
      jobListSort: "updatedAt",
      jobListSortDirection: "newest",
      jobListLayout: "list",
    });
    expect(parseUserSettings({ jobListSortDirection: "oldest" })).toEqual({
      showCompletedJobs: false,
      jobListSort: "createdAt",
      jobListSortDirection: "oldest",
      jobListLayout: "list",
    });
    expect(parseUserSettings({ jobListLayout: "cards" })).toEqual({
      showCompletedJobs: false,
      jobListSort: "createdAt",
      jobListSortDirection: "newest",
      jobListLayout: "cards",
    });
  });
});

describe("saveShowCompletedJobs", () => {
  it("PATCHes /me and returns the saved settings", async () => {
    setAuthToken("test-token");
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, _init?: RequestInit) =>
        new Response(
          JSON.stringify({
            id: "u1",
            settings: {
              showCompletedJobs: true,
              jobListSort: "createdAt",
              jobListSortDirection: "newest",
              jobListLayout: "list",
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(saveShowCompletedJobs(true)).resolves.toEqual({
      showCompletedJobs: true,
      jobListSort: "createdAt",
      jobListSortDirection: "newest",
      jobListLayout: "list",
    });

    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(String(url)).toMatch(/\/me$/);
    expect(init?.method).toBe("PATCH");
    expect(JSON.parse(String(init?.body))).toEqual({ showCompletedJobs: true });
  });

  it("rejects when the API refuses it", async () => {
    setAuthToken("test-token");
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ message: "Nope" }), {
            status: 422,
            headers: { "Content-Type": "application/json" },
          }),
      ),
    );

    await expect(saveShowCompletedJobs(true)).rejects.toBeInstanceOf(ApiError);
  });
});

describe("saveJobListSort", () => {
  it("PATCHes /me and returns the saved settings", async () => {
    setAuthToken("test-token");
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, _init?: RequestInit) =>
        new Response(
          JSON.stringify({
            id: "u1",
            settings: {
              showCompletedJobs: false,
              jobListSort: "updatedAt",
              jobListSortDirection: "newest",
              jobListLayout: "list",
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(saveJobListSort("updatedAt")).resolves.toEqual({
      showCompletedJobs: false,
      jobListSort: "updatedAt",
      jobListSortDirection: "newest",
      jobListLayout: "list",
    });

    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(String(url)).toMatch(/\/me$/);
    expect(init?.method).toBe("PATCH");
    expect(JSON.parse(String(init?.body))).toEqual({
      jobListSort: "updatedAt",
    });
  });
});

describe("saveJobListSortDirection", () => {
  it("PATCHes /me and returns the saved settings", async () => {
    setAuthToken("test-token");
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, _init?: RequestInit) =>
        new Response(
          JSON.stringify({
            id: "u1",
            settings: {
              showCompletedJobs: false,
              jobListSort: "createdAt",
              jobListSortDirection: "oldest",
              jobListLayout: "list",
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(saveJobListSortDirection("oldest")).resolves.toEqual({
      showCompletedJobs: false,
      jobListSort: "createdAt",
      jobListSortDirection: "oldest",
      jobListLayout: "list",
    });

    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(String(url)).toMatch(/\/me$/);
    expect(init?.method).toBe("PATCH");
    expect(JSON.parse(String(init?.body))).toEqual({
      jobListSortDirection: "oldest",
    });
  });
});

describe("saveJobListLayout", () => {
  it("PATCHes /me and returns the saved settings", async () => {
    setAuthToken("test-token");
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, _init?: RequestInit) =>
        new Response(
          JSON.stringify({
            id: "u1",
            settings: {
              showCompletedJobs: false,
              jobListSort: "createdAt",
              jobListSortDirection: "newest",
              jobListLayout: "cards",
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(saveJobListLayout("cards")).resolves.toEqual({
      showCompletedJobs: false,
      jobListSort: "createdAt",
      jobListSortDirection: "newest",
      jobListLayout: "cards",
    });

    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(String(url)).toMatch(/\/me$/);
    expect(init?.method).toBe("PATCH");
    expect(JSON.parse(String(init?.body))).toEqual({
      jobListLayout: "cards",
    });
  });
});
