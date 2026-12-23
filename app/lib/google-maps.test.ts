import { afterEach, describe, expect, it, vi } from "vitest";

import { googleMapServices, mapLabelFromResults } from "~/lib/google-maps";

afterEach(() => {
  window.google = undefined;
  document.head.replaceChildren();
});

describe("mapLabelFromResults", () => {
  it("uses a street address and strips a trailing UK", () => {
    expect(
      mapLabelFromResults([
        {
          formatted_address: "St Mary Street, Cardiff CF10 1AA, UK",
          types: ["street_address"],
          address_components: [
            { long_name: "CF10 1AA", types: ["postal_code"] },
          ],
        },
      ]),
    ).toEqual({
      address: "St Mary Street, Cardiff CF10 1AA",
      postcode: "CF10 1AA",
    });
  });

  it("drops plus codes and country-only results", () => {
    expect(
      mapLabelFromResults([
        {
          formatted_address: "XHQQ+5X Cardiff, UK",
          types: ["plus_code"],
        },
        {
          formatted_address: "Wales, UK",
          types: ["country", "political"],
        },
      ]),
    ).toEqual({ address: null, postcode: null });
  });

  it("ignores a postcode longer than 10 characters", () => {
    expect(
      mapLabelFromResults([
        {
          formatted_address: "Cardiff, UK",
          types: ["locality"],
          address_components: [
            { long_name: "CF10 1AA EXTRA", types: ["postal_code"] },
          ],
        },
      ]),
    ).toEqual({ address: "Cardiff", postcode: null });
  });
});

describe("googleMapServices", () => {
  it("creates a map, reports taps and draws a square", async () => {
    const listeners: Array<
      (event: { latLng: { lat: () => number; lng: () => number } }) => void
    > = [];
    const rectangles: Array<Record<string, unknown>> = [];

    class FakeGoogleMap {
      addListener(
        _event: string,
        handler: (event: {
          latLng: { lat: () => number; lng: () => number };
        }) => void,
      ) {
        listeners.push(handler);
        return { remove: vi.fn() };
      }
      setCenter() {}
      setZoom() {}
      getCenter() {
        return { lat: () => 51.5, lng: () => -3.2 };
      }
      getZoom() {
        return 18;
      }
      setMapTypeId() {}
    }

    class Rectangle {
      constructor(options: Record<string, unknown>) {
        rectangles.push(options);
      }
      setMap() {}
    }

    class Geocoder {
      geocode(
        _request: unknown,
        callback: (results: unknown[], status: string) => void,
      ) {
        callback(
          [
            {
              formatted_address: "Cardiff, UK",
              types: ["locality"],
              geometry: { location: { lat: () => 51.48, lng: () => -3.18 } },
            },
          ],
          "OK",
        );
      }
    }

    window.google = {
      maps: {
        Map: FakeGoogleMap,
        Rectangle,
        Geocoder,
        places: {
          AutocompleteService: class {},
          PlacesService: class {},
        },
      },
    } as unknown as typeof window.google;

    const onTap = vi.fn();
    const map = await googleMapServices.createMap(
      document.createElement("div"),
      {
        center: { lat: 51.5, lng: -3.2 },
        zoom: 18,
        onTap,
      },
    );

    listeners[0]?.({ latLng: { lat: () => 51.51, lng: () => -3.21 } });
    expect(onTap).toHaveBeenCalledWith({ lat: 51.51, lng: -3.21 });

    map.showSquare(
      {
        southwest: { lat: 51.5, lng: -3.2 },
        northeast: { lat: 51.51, lng: -3.19 },
      },
      "selected",
    );
    expect(rectangles[0]).toMatchObject({
      clickable: false,
      fillOpacity: 0.35,
      strokeColor: "#b91c1c",
    });

    await expect(googleMapServices.geocodeAddress("Cardiff")).resolves.toEqual({
      lat: 51.48,
      lng: -3.18,
    });
  });
});
