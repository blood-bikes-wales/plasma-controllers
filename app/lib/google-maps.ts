import { loadMapsScript } from "~/lib/places";
import type { LatLng, MapSquare, What3wordsGridLine } from "~/lib/what3words";

export type MapPointLabel = {
  address: string | null;
  postcode: string | null;
};

export type PickerMap = {
  setView: (center: LatLng, zoom: number) => void;
  getCenter: () => LatLng;
  getZoom: () => number;
  getBounds: () => MapSquare | null;
  setMapType: (type: "roadmap" | "hybrid") => void;
  showSquare: (
    square: MapSquare | null,
    style: "selected" | "suggested",
  ) => void;
  setGridLines: (lines: What3wordsGridLine[]) => void;
  destroy: () => void;
};

export type MapServices = {
  createMap: (
    element: HTMLElement,
    options: {
      center: LatLng;
      zoom: number;
      onTap: (point: LatLng) => void;
      onIdle?: () => void;
    },
  ) => Promise<PickerMap>;
  geocodeAddress: (query: string) => Promise<LatLng | null>;
  reverseGeocode: (point: LatLng) => Promise<MapPointLabel>;
};

type GoogleLatLng = {
  lat: () => number;
  lng: () => number;
};

type GoogleLatLngBounds = {
  getSouthWest: () => GoogleLatLng;
  getNorthEast: () => GoogleLatLng;
};

type GoogleMap = {
  setCenter: (center: LatLng) => void;
  setZoom: (zoom: number) => void;
  getCenter: () => GoogleLatLng | undefined;
  getZoom: () => number | undefined;
  getBounds: () => GoogleLatLngBounds | undefined;
  setMapTypeId: (type: string) => void;
  addListener: (
    event: string,
    handler: (event: { latLng?: GoogleLatLng | null }) => void,
  ) => { remove: () => void };
};

type GoogleRectangle = {
  setMap: (map: GoogleMap | null) => void;
};

type GooglePolyline = {
  setMap: (map: GoogleMap | null) => void;
};

type GeocodeResult = {
  formatted_address?: string;
  types?: string[];
  address_components?: Array<{
    long_name: string;
    types: string[];
  }>;
  geometry?: {
    location?: GoogleLatLng;
  };
};

type GoogleGeocoder = {
  geocode: (
    request: Record<string, unknown>,
    callback: (results: GeocodeResult[] | null, status: string) => void,
  ) => void;
};

type MapsLibrary = {
  Map: new (
    element: HTMLElement,
    options: Record<string, unknown>,
  ) => GoogleMap;
  Rectangle: new (options: Record<string, unknown>) => GoogleRectangle;
  Polyline: new (options: Record<string, unknown>) => GooglePolyline;
};

type GeocodingLibrary = {
  Geocoder: new () => GoogleGeocoder;
};

const PREFERRED_TYPES = [
  "street_address",
  "premise",
  "route",
  "point_of_interest",
  "establishment",
  "neighborhood",
  "sublocality",
  "locality",
  "postal_town",
  "postal_code",
];

const PLUS_CODE_PREFIX = /^[23456789CFGHJMPQRVWX]{4,8}\+/;

function mapsApi(): Record<string, unknown> | null {
  const maps = window.google?.maps;
  if (!maps || typeof maps !== "object") {
    return null;
  }

  return maps as Record<string, unknown>;
}

async function loadLibrary(name: string): Promise<void> {
  const maps = mapsApi();
  const importLibrary = maps?.importLibrary;
  if (typeof importLibrary === "function") {
    await importLibrary(name);
  }
}

function mapsLibrary(): MapsLibrary {
  const maps = mapsApi();
  if (
    !maps ||
    typeof maps.Map !== "function" ||
    typeof maps.Rectangle !== "function"
  ) {
    throw new Error("Couldn't load the map.");
  }

  return maps as unknown as MapsLibrary;
}

function geocodingLibrary(): GeocodingLibrary {
  const maps = mapsApi();
  if (!maps || typeof maps.Geocoder !== "function") {
    throw new Error("Couldn't load the map.");
  }

  return maps as unknown as GeocodingLibrary;
}

function readLatLng(value: GoogleLatLng | LatLng | undefined): LatLng | null {
  if (!value) {
    return null;
  }

  const lat = typeof value.lat === "function" ? value.lat() : value.lat;
  const lng = typeof value.lng === "function" ? value.lng() : value.lng;
  if (typeof lat !== "number" || typeof lng !== "number") {
    return null;
  }

  return { lat, lng };
}

function stripUk(address: string): string {
  return address.replace(/, UK$/i, "").trim();
}

function postcodeFromResult(result: GeocodeResult): string | null {
  const component = result.address_components?.find((item) =>
    item.types.includes("postal_code"),
  );
  const postcode = component?.long_name.trim() ?? "";
  if (postcode === "" || postcode.length > 10) {
    return null;
  }

  return postcode;
}

export function mapLabelFromResults(
  results: GeocodeResult[] | null,
): MapPointLabel {
  const usable = (results ?? []).filter((result) => {
    if (result.types?.includes("plus_code")) {
      return false;
    }

    const formatted = result.formatted_address?.trim() ?? "";
    return formatted !== "" && !PLUS_CODE_PREFIX.test(formatted);
  });

  const chosen = usable.find((result) =>
    result.types?.some((type) => PREFERRED_TYPES.includes(type)),
  );
  if (!chosen?.formatted_address) {
    return { address: null, postcode: null };
  }

  return {
    address: stripUk(chosen.formatted_address) || null,
    postcode: postcodeFromResult(chosen),
  };
}

function geocode(
  geocoder: GoogleGeocoder,
  request: Record<string, unknown>,
): Promise<GeocodeResult[] | null> {
  return new Promise((resolve, reject) => {
    geocoder.geocode(request, (results, status) => {
      if (status === "ZERO_RESULTS") {
        resolve([]);
        return;
      }

      if (status !== "OK") {
        reject(new Error("Couldn't load the map."));
        return;
      }

      resolve(results);
    });
  });
}

async function ensureMaps(): Promise<{
  maps: MapsLibrary;
  geocoder: GoogleGeocoder;
}> {
  await loadMapsScript();
  await loadLibrary("maps");
  await loadLibrary("geocoding");
  const maps = mapsLibrary();
  const geocoder = new (geocodingLibrary().Geocoder)();
  return { maps, geocoder };
}

export const googleMapServices: MapServices = {
  async createMap(element, options) {
    const { maps } = await ensureMaps();
    const map = new maps.Map(element, {
      center: options.center,
      zoom: options.zoom,
      gestureHandling: "greedy",
      clickableIcons: false,
      mapTypeControl: false,
      streetViewControl: false,
      fullscreenControl: false,
      tilt: 0,
    });

    const listener = map.addListener("click", (event) => {
      const point = readLatLng(event.latLng ?? undefined);
      if (point) {
        options.onTap(point);
      }
    });

    const idleListener = map.addListener("idle", () => {
      options.onIdle?.();
    });

    let rectangle: GoogleRectangle | null = null;
    let gridPolylines: GooglePolyline[] = [];

    function clearGrid(): void {
      for (const polyline of gridPolylines) {
        polyline.setMap(null);
      }
      gridPolylines = [];
    }

    return {
      setView(center, zoom) {
        map.setCenter(center);
        map.setZoom(zoom);
      },
      getCenter() {
        return readLatLng(map.getCenter()) ?? options.center;
      },
      getZoom() {
        return map.getZoom() ?? options.zoom;
      },
      getBounds() {
        const bounds = map.getBounds();
        if (!bounds) {
          return null;
        }

        const southwest = readLatLng(bounds.getSouthWest());
        const northeast = readLatLng(bounds.getNorthEast());
        if (!southwest || !northeast) {
          return null;
        }

        return { southwest, northeast };
      },
      setMapType(type) {
        map.setMapTypeId(type);
      },
      showSquare(square, style) {
        rectangle?.setMap(null);
        rectangle = null;
        if (!square) {
          return;
        }

        rectangle = new maps.Rectangle({
          map,
          bounds: {
            south: square.southwest.lat,
            west: square.southwest.lng,
            north: square.northeast.lat,
            east: square.northeast.lng,
          },
          strokeColor: "#b91c1c",
          strokeWeight: 3,
          fillColor: "#b91c1c",
          fillOpacity: style === "selected" ? 0.35 : 0,
          clickable: false,
        });
      },
      setGridLines(lines) {
        clearGrid();
        if (typeof maps.Polyline !== "function") {
          return;
        }

        gridPolylines = lines.map(
          (line) =>
            new maps.Polyline({
              map,
              path: [line.start, line.end],
              strokeColor: "#777777",
              strokeOpacity: 0.5,
              strokeWeight: 1,
              clickable: false,
            }),
        );
      },
      destroy() {
        listener.remove();
        idleListener.remove();
        clearGrid();
        rectangle?.setMap(null);
        rectangle = null;
      },
    };
  },

  async geocodeAddress(query) {
    const { geocoder } = await ensureMaps();
    const results = await geocode(geocoder, {
      address: query,
      componentRestrictions: { country: "GB" },
    });
    return readLatLng(results?.[0]?.geometry?.location);
  },

  async reverseGeocode(point) {
    const { geocoder } = await ensureMaps();
    try {
      const results = await geocode(geocoder, { location: point });
      return mapLabelFromResults(results);
    } catch {
      return { address: null, postcode: null };
    }
  },
};
