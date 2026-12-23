import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "~/lib/api-client";
import {
  clearWhat3wordsStatusCache,
  isThreeWords,
  locationFromSquare,
  normaliseWords,
  what3wordsApiClient,
  what3wordsErrorMessage,
  what3wordsUrl,
} from "~/lib/what3words";

const square = {
  words: "filled.count.soap",
  square: {
    southwest: { lat: 51.52, lng: -3.19 },
    northeast: { lat: 51.53, lng: -3.18 },
  },
  coordinates: { lat: 51.52085, lng: -3.19552 },
  nearestPlace: "Cardiff",
  country: "GB",
  language: "en",
};

afterEach(() => {
  clearWhat3wordsStatusCache();
  vi.unstubAllGlobals();
});

describe("what3words helpers", () => {
  it("normalises slashes and case", () => {
    expect(normaliseWords("///Filled.Count.Soap")).toBe("filled.count.soap");
    expect(isThreeWords("///filled.count.soap")).toBe(true);
    expect(isThreeWords("filled.count")).toBe(false);
  });

  it("builds a w3w.co link without coordinates", () => {
    expect(what3wordsUrl("filled.count.soap")).toBe(
      "https://w3w.co/filled.count.soap",
    );
  });

  it("maps API error codes to picker messages", () => {
    expect(
      what3wordsErrorMessage(
        new ApiError(402, "no", { body: { code: "what3words_plan_required" } }),
      ),
    ).toMatch(/refused this lookup/);
    expect(
      what3wordsErrorMessage(
        new ApiError(503, "no", {
          body: { code: "what3words_not_configured" },
        }),
      ),
    ).toMatch(/isn't set up correctly/);
    expect(
      what3wordsErrorMessage(
        new ApiError(429, "no", { body: { code: "what3words_rate_limited" } }),
      ),
    ).toMatch(/Wait a minute/);
    expect(
      what3wordsErrorMessage(
        new ApiError(422, "That what3words address is not valid.", {
          body: { code: "what3words_invalid_input" },
        }),
      ),
    ).toBe("That what3words address is not valid.");
    expect(what3wordsErrorMessage(new Error("offline"))).toBe(
      "Couldn't reach what3words. Try again.",
    );
  });

  it("builds a map-picked place from a square and reverse-geocode label", () => {
    expect(
      locationFromSquare(square, {
        address: "St Mary Street, Cardiff",
        postcode: "CF10 1AA",
      }),
    ).toEqual({
      placeId: "w3w:filled.count.soap",
      address: "Near St Mary Street, Cardiff",
      postcode: "CF10 1AA",
      latitude: 51.52085,
      longitude: -3.19552,
      what3words: "filled.count.soap",
    });
  });

  it("falls back to nearest place and never adds a directions URL", () => {
    const location = locationFromSquare(square, {
      address: null,
      postcode: "CF10 1AA",
    });
    expect(location.address).toBe("///filled.count.soap, near Cardiff");
    expect(location).not.toHaveProperty("postcode");
    expect(location).not.toHaveProperty("directionsUrl");
  });
});

describe("what3wordsApiClient", () => {
  it("caches a successful status lookup", async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({ enabled: true }, { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(what3wordsApiClient.status()).resolves.toEqual({
      enabled: true,
    });
    await expect(what3wordsApiClient.status()).resolves.toEqual({
      enabled: true,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("forgets a failed status lookup so it can be retried", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({ message: "nope" }, { status: 500 }),
      )
      .mockResolvedValueOnce(
        Response.json({ enabled: false }, { status: 200 }),
      );
    vi.stubGlobal("fetch", fetchMock);

    await expect(what3wordsApiClient.status()).rejects.toBeInstanceOf(ApiError);
    await expect(what3wordsApiClient.status()).resolves.toEqual({
      enabled: false,
    });
  });
});
