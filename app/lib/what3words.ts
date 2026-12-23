import { ApiError, apiFetch } from "~/lib/api-client";
import type { PlaceLocation } from "~/lib/jobs";

export type LatLng = {
  lat: number;
  lng: number;
};

export type MapSquare = {
  southwest: LatLng;
  northeast: LatLng;
};

export type What3wordsSquare = {
  words: string;
  square: MapSquare;
  coordinates: LatLng;
  nearestPlace: string | null;
  country: string | null;
  language: string | null;
};

export type What3wordsSuggestion = {
  words: string;
  nearestPlace: string | null;
  country: string | null;
  rank: number;
  distanceToFocusKm: number | null;
};

export type What3wordsGridLine = {
  start: LatLng;
  end: LatLng;
};

export type What3wordsClient = {
  status: () => Promise<{ enabled: boolean }>;
  convertToThreeWordAddress: (point: LatLng) => Promise<What3wordsSquare>;
  autosuggest: (
    input: string,
    focus: LatLng | null,
  ) => Promise<What3wordsSuggestion[]>;
  convertToCoordinates: (words: string) => Promise<What3wordsSquare>;
  gridSection: (bounds: MapSquare) => Promise<What3wordsGridLine[]>;
};

const THREE_WORDS = /^[\p{L}\p{M}]+\.[\p{L}\p{M}]+\.[\p{L}\p{M}]+$/u;

let statusPromise: Promise<{ enabled: boolean }> | null = null;

export function normaliseWords(value: string): string {
  return value.trim().replace(/^\/+/, "").toLowerCase();
}

export function isThreeWords(value: string): boolean {
  return THREE_WORDS.test(normaliseWords(value));
}

export function what3wordsUrl(words: string): string {
  return `https://w3w.co/${encodeURIComponent(normaliseWords(words))}`;
}

function errorCode(caught: unknown): string | null {
  if (!(caught instanceof ApiError) || typeof caught.body !== "object") {
    return null;
  }

  if (caught.body === null || !("code" in caught.body)) {
    return null;
  }

  return typeof caught.body.code === "string" ? caught.body.code : null;
}

export function what3wordsErrorMessage(caught: unknown): string {
  const code = errorCode(caught);
  if (code === "what3words_plan_required") {
    return "what3words refused this lookup for our account. Use the place search and tell an administrator.";
  }

  if (
    code === "what3words_not_configured" ||
    code === "what3words_key_rejected"
  ) {
    return "what3words isn't set up correctly. Use the place search and tell an administrator.";
  }

  if (code === "what3words_rate_limited") {
    return "Too many lookups. Wait a minute and try again.";
  }

  if (code === "what3words_invalid_input" && caught instanceof ApiError) {
    return caught.message;
  }

  return "Couldn't reach what3words. Try again.";
}

export function locationFromSquare(
  square: What3wordsSquare,
  label: { address: string | null; postcode: string | null },
): PlaceLocation {
  const words = square.words;
  const nearestPlace = square.nearestPlace?.trim() || null;
  const labelledAddress = label.address?.trim() || null;
  const address = (
    labelledAddress
      ? `Near ${labelledAddress}`
      : nearestPlace
        ? `///${words}, near ${nearestPlace}`
        : `///${words}`
  ).slice(0, 255);

  return {
    placeId: `w3w:${words}`,
    address,
    ...(labelledAddress && label.postcode?.trim()
      ? { postcode: label.postcode.trim() }
      : {}),
    latitude: square.coordinates.lat,
    longitude: square.coordinates.lng,
    what3words: words,
  };
}

function query(params: Record<string, string>): string {
  return new URLSearchParams(params).toString();
}

async function cachedStatus(): Promise<{ enabled: boolean }> {
  if (!statusPromise) {
    statusPromise = apiFetch<{ enabled: boolean }>("/what3words/status").catch(
      (caught: unknown) => {
        statusPromise = null;
        throw caught;
      },
    );
  }

  return statusPromise;
}

export const what3wordsApiClient: What3wordsClient = {
  status: cachedStatus,
  convertToThreeWordAddress: (point) =>
    apiFetch<What3wordsSquare>(
      `/what3words/convert-to-3wa?${query({
        lat: String(point.lat),
        lng: String(point.lng),
      })}`,
    ),
  autosuggest: async (input, focus) => {
    const params: Record<string, string> = { input: normaliseWords(input) };
    if (focus) {
      params.focus = `${focus.lat},${focus.lng}`;
    }

    const body = await apiFetch<{ suggestions: What3wordsSuggestion[] }>(
      `/what3words/autosuggest?${query(params)}`,
    );
    return body.suggestions;
  },
  convertToCoordinates: (words) =>
    apiFetch<What3wordsSquare>(
      `/what3words/convert-to-coordinates?${query({
        words: normaliseWords(words),
      })}`,
    ),
  gridSection: async (bounds) => {
    const body = await apiFetch<{ lines: What3wordsGridLine[] }>(
      `/what3words/grid-section?${query({
        south: String(bounds.southwest.lat),
        west: String(bounds.southwest.lng),
        north: String(bounds.northeast.lat),
        east: String(bounds.northeast.lng),
      })}`,
    );
    return body.lines;
  },
};

export function clearWhat3wordsStatusCache(): void {
  statusPromise = null;
}
