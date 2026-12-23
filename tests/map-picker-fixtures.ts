import { vi } from "vitest";

import type { PickerMap } from "~/lib/google-maps";
import type { MapPickerServices } from "~/lib/map-picker";
import type {
  LatLng,
  What3wordsSquare,
  What3wordsSuggestion,
} from "~/lib/what3words";

export const SAMPLE_SQUARE: What3wordsSquare = {
  words: "filled.count.soap",
  square: {
    southwest: { lat: 51.520833, lng: -3.195543 },
    northeast: { lat: 51.52086, lng: -3.195499 },
  },
  coordinates: { lat: 51.52085, lng: -3.19552 },
  nearestPlace: "Cardiff",
  country: "GB",
  language: "en",
};

export function stubMapPicker(
  overrides: {
    enabled?: boolean;
    convertToThreeWordAddress?: MapPickerServices["what3words"]["convertToThreeWordAddress"];
    convertToCoordinates?: MapPickerServices["what3words"]["convertToCoordinates"];
    autosuggest?: MapPickerServices["what3words"]["autosuggest"];
    reverseGeocode?: MapPickerServices["maps"]["reverseGeocode"];
    geocodeAddress?: MapPickerServices["maps"]["geocodeAddress"];
    createMap?: MapPickerServices["maps"]["createMap"];
    zoom?: number;
    center?: LatLng;
  } = {},
) {
  let tapHandler: ((point: LatLng) => void) | null = null;
  let zoom = overrides.zoom ?? 18;
  let center = overrides.center ?? { lat: 52.35, lng: -3.75 };

  const map: PickerMap = {
    setView: vi.fn((nextCenter: LatLng, nextZoom: number) => {
      center = nextCenter;
      zoom = nextZoom;
    }),
    getCenter: vi.fn(() => center),
    getZoom: vi.fn(() => zoom),
    setMapType: vi.fn(),
    showSquare: vi.fn(),
    destroy: vi.fn(),
  };

  const services: MapPickerServices = {
    what3words: {
      status: vi.fn(async () => ({ enabled: overrides.enabled ?? true })),
      convertToThreeWordAddress:
        overrides.convertToThreeWordAddress ?? vi.fn(async () => SAMPLE_SQUARE),
      convertToCoordinates:
        overrides.convertToCoordinates ?? vi.fn(async () => SAMPLE_SQUARE),
      autosuggest:
        overrides.autosuggest ??
        vi.fn(
          async (): Promise<What3wordsSuggestion[]> => [
            {
              words: "filled.count.soap",
              nearestPlace: "Cardiff",
              country: "GB",
              rank: 1,
              distanceToFocusKm: 1.2,
            },
          ],
        ),
    },
    maps: {
      createMap:
        overrides.createMap ??
        vi.fn(async (_element, options) => {
          tapHandler = options.onTap;
          center = options.center;
          zoom = options.zoom;
          return map;
        }),
      geocodeAddress: overrides.geocodeAddress ?? vi.fn(async () => null),
      reverseGeocode:
        overrides.reverseGeocode ??
        vi.fn(async () => ({
          address: "St Mary Street, Cardiff",
          postcode: "CF10 1AA",
        })),
    },
  };

  return {
    services,
    map,
    tap(point: LatLng) {
      tapHandler?.(point);
    },
    setZoom(next: number) {
      zoom = next;
    },
  };
}
