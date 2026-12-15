import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "~/lib/api-client";
import { clearAuthToken, setAuthToken } from "~/lib/auth-token";
import {
  applyFontScale,
  DEFAULT_USER_SETTINGS,
  FONT_SCALE_MULTIPLIERS,
  parseUserSettings,
  saveFontScale,
  saveJobListLayout,
  saveJobListSort,
  saveJobListSortDirection,
  saveShowCompletedJobs,
} from "~/lib/user-settings";

afterEach(() => {
  clearAuthToken();
  vi.unstubAllGlobals();
  document.documentElement.style.removeProperty("--plasma-font-scale");
});

describe("parseUserSettings", () => {
  it("reads the saved values", () => {
    expect(
      parseUserSettings({
        showCompletedJobs: true,
        jobListSort: "updatedAt",
        jobListSortDirection: "oldest",
        jobListLayout: "cards",
        fontScale: "large",
      }),
    ).toEqual({
      showCompletedJobs: true,
      jobListSort: "updatedAt",
      jobListSortDirection: "oldest",
      jobListLayout: "cards",
      fontScale: "large",
    });
    expect(
      parseUserSettings({
        showCompletedJobs: false,
        jobListSort: "createdAt",
        jobListSortDirection: "newest",
        jobListLayout: "list",
        fontScale: "default",
      }),
    ).toEqual({
      showCompletedJobs: false,
      jobListSort: "createdAt",
      jobListSortDirection: "newest",
      jobListLayout: "list",
      fontScale: "default",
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
      fontScale: "huge",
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
      fontScale: "default",
    });
    expect(parseUserSettings({ jobListSort: "updatedAt" })).toEqual({
      showCompletedJobs: false,
      jobListSort: "updatedAt",
      jobListSortDirection: "newest",
      jobListLayout: "list",
      fontScale: "default",
    });
    expect(parseUserSettings({ jobListSortDirection: "oldest" })).toEqual({
      showCompletedJobs: false,
      jobListSort: "createdAt",
      jobListSortDirection: "oldest",
      jobListLayout: "list",
      fontScale: "default",
    });
    expect(parseUserSettings({ jobListLayout: "cards" })).toEqual({
      showCompletedJobs: false,
      jobListSort: "createdAt",
      jobListSortDirection: "newest",
      jobListLayout: "cards",
      fontScale: "default",
    });
    expect(parseUserSettings({ fontScale: "extraLarge" })).toEqual({
      showCompletedJobs: false,
      jobListSort: "createdAt",
      jobListSortDirection: "newest",
      jobListLayout: "list",
      fontScale: "extraLarge",
    });
  });
});

describe("applyFontScale", () => {
  it("sets the root CSS variable from the scale multiplier", () => {
    applyFontScale("large");
    expect(
      document.documentElement.style.getPropertyValue("--plasma-font-scale"),
    ).toBe(String(FONT_SCALE_MULTIPLIERS.large));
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
              fontScale: "default",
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
      fontScale: "default",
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
              fontScale: "default",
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
      fontScale: "default",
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
              fontScale: "default",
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
      fontScale: "default",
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
              fontScale: "default",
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
      fontScale: "default",
    });

    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(String(url)).toMatch(/\/me$/);
    expect(init?.method).toBe("PATCH");
    expect(JSON.parse(String(init?.body))).toEqual({
      jobListLayout: "cards",
    });
  });
});

describe("saveFontScale", () => {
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
              jobListLayout: "list",
              fontScale: "extraLarge",
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(saveFontScale("extraLarge")).resolves.toEqual({
      showCompletedJobs: false,
      jobListSort: "createdAt",
      jobListSortDirection: "newest",
      jobListLayout: "list",
      fontScale: "extraLarge",
    });

    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(String(url)).toMatch(/\/me$/);
    expect(init?.method).toBe("PATCH");
    expect(JSON.parse(String(init?.body))).toEqual({
      fontScale: "extraLarge",
    });
  });
});
