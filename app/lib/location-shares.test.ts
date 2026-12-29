import { afterEach, describe, expect, it, vi } from "vitest";

import { clearAuthToken, setAuthToken } from "~/lib/auth-token";
import {
  getPublicLocationShare,
  locationShareUrl,
  submitLocationSharePin,
  tokenFromLocationHash,
} from "~/lib/location-shares";

afterEach(() => {
  clearAuthToken();
  vi.unstubAllGlobals();
});

describe("location share helpers", () => {
  it("reads a token from the URL fragment and ignores an empty hash", () => {
    expect(tokenFromLocationHash("#abc123")).toBe("abc123");
    expect(tokenFromLocationHash("")).toBeNull();
    expect(tokenFromLocationHash("#")).toBeNull();
  });

  it("builds a locate URL with the token in the fragment", () => {
    expect(locationShareUrl("share-token")).toBe(
      `${window.location.origin}/locate#share-token`,
    );
  });
});

describe("public location share calls", () => {
  it("sends the share token header and does not attach a Google session", async () => {
    setAuthToken("controller-session");
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, _init?: RequestInit) => {
        return new Response(
          JSON.stringify({ expiresAt: "2026-12-29T20:00:00Z" }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" },
          },
        );
      },
    );
    vi.stubGlobal("fetch", fetchMock);

    await getPublicLocationShare("share-token");

    const headers = new Headers(fetchMock.mock.calls[0]?.[1]?.headers);
    expect(headers.get("X-Location-Share-Token")).toBe("share-token");
    expect(headers.get("Authorization")).toBeNull();
  });

  it("posts a pin without a Google session", async () => {
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, _init?: RequestInit) =>
        new Response(null, { status: 204 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await submitLocationSharePin("share-token", 51.5, -3.2);

    const init = fetchMock.mock.calls[0]?.[1];
    const headers = new Headers(init?.headers);
    expect(init?.method).toBe("POST");
    expect(headers.get("X-Location-Share-Token")).toBe("share-token");
    expect(JSON.parse(String(init?.body))).toEqual({
      latitude: 51.5,
      longitude: -3.2,
    });
  });
});
