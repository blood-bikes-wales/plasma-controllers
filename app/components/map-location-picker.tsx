import { useEffect, useId, useRef, useState } from "react";

import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "~/components/ui/sheet";
import type { PickerMap } from "~/lib/google-maps";
import type { PlaceLocation } from "~/lib/jobs";
import type { MapPickerServices } from "~/lib/map-picker";
import {
  isThreeWords,
  type LatLng,
  locationFromSquare,
  normaliseWords,
  type What3wordsSuggestion,
  what3wordsErrorMessage,
} from "~/lib/what3words";

const WALES_CENTER: LatLng = { lat: 52.35, lng: -3.75 };
const SUGGEST_DEBOUNCE_MS = 300;
const SELECT_ZOOM = 16;
const GRID_MIN_ZOOM = 18;

const SHEET_CONTENT_CLASS =
  "flex w-full max-w-full flex-col gap-0 bg-bb-gray-50 p-0 data-[side=right]:w-full data-[side=right]:max-w-full sm:max-w-3xl data-[side=right]:sm:max-w-3xl dark:bg-background";

type MapLocationPickerProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  label: string;
  initialLocation: PlaceLocation | null;
  initialQuery: string;
  services: MapPickerServices;
  onConfirm: (location: PlaceLocation) => void;
};

export function MapLocationPicker({
  open,
  onOpenChange,
  label,
  initialLocation,
  initialQuery,
  services,
  onConfirm,
}: MapLocationPickerProps) {
  const titleId = useId();
  const searchId = useId();
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const [map, setMap] = useState<PickerMap | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [mapType, setMapType] = useState<"roadmap" | "hybrid">("roadmap");
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<What3wordsSuggestion[]>([]);
  const [selection, setSelection] = useState<PlaceLocation | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const mapRef = useRef<PickerMap | null>(null);
  const tapRef = useRef<(point: LatLng) => void>(() => {});
  const requestIdRef = useRef(0);
  const gridRequestIdRef = useRef(0);
  const suggestIdRef = useRef(0);
  const movedByUserRef = useRef(false);
  const selectPointRef = useRef<(point: LatLng) => Promise<void>>(
    async () => {},
  );
  const refreshGridRef = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    if (!open) {
      return;
    }

    window.requestAnimationFrame(() => {
      document.getElementById(titleId)?.focus();
    });
  }, [open, titleId]);

  useEffect(() => {
    if (!open) {
      setQuery("");
      setSuggestions([]);
      setSelection(null);
      setStatus(null);
      setError(null);
      setBusy(false);
      setLoadError(false);
      setMapType("roadmap");
      movedByUserRef.current = false;
    }
  }, [open]);

  async function selectPoint(point: LatLng) {
    const current = mapRef.current;
    if (!current) {
      return;
    }

    const zoom = current.getZoom();
    if (zoom < SELECT_ZOOM) {
      current.setView(point, Math.min(zoom + 4, 18));
      return;
    }

    const requestId = ++requestIdRef.current;
    setBusy(true);
    setSelection(null);
    setError(null);
    setStatus(null);
    current.showSquare(null, "selected");

    try {
      const found = await services.what3words.convertToThreeWordAddress(point);
      if (requestId !== requestIdRef.current) {
        return;
      }

      current.showSquare(found.square, "selected");
      let labelResult = {
        address: null as string | null,
        postcode: null as string | null,
      };
      try {
        labelResult = await services.maps.reverseGeocode(found.coordinates);
      } catch {
        labelResult = { address: null, postcode: null };
      }

      if (requestId !== requestIdRef.current) {
        return;
      }

      const next = locationFromSquare(found, labelResult);
      setSelection(next);
      setStatus(
        labelResult.address
          ? `///${found.words}, ${labelResult.address}`
          : found.nearestPlace
            ? `///${found.words}, ${found.nearestPlace}`
            : `///${found.words}`,
      );
    } catch (caught: unknown) {
      if (requestId !== requestIdRef.current) {
        return;
      }

      setError(what3wordsErrorMessage(caught));
    } finally {
      if (requestId === requestIdRef.current) {
        setBusy(false);
      }
    }
  }

  async function refreshGrid() {
    const current = mapRef.current;
    if (!current) {
      return;
    }

    if (current.getZoom() < GRID_MIN_ZOOM) {
      gridRequestIdRef.current++;
      current.setGridLines([]);
      return;
    }

    const bounds = current.getBounds();
    if (!bounds) {
      return;
    }

    const requestId = ++gridRequestIdRef.current;
    try {
      const lines = await services.what3words.gridSection(bounds);
      if (
        requestId === gridRequestIdRef.current &&
        mapRef.current === current
      ) {
        current.setGridLines(lines);
      }
    } catch {
      if (
        requestId === gridRequestIdRef.current &&
        mapRef.current === current
      ) {
        current.setGridLines([]);
      }
    }
  }

  selectPointRef.current = selectPoint;
  refreshGridRef.current = refreshGrid;
  tapRef.current = (point) => {
    movedByUserRef.current = true;
    void selectPointRef.current(point);
  };

  useEffect(() => {
    if (!open || !container) {
      return;
    }

    void loadAttempt;

    let cancelled = false;
    let created: PickerMap | null = null;
    const startCenter = initialLocation
      ? { lat: initialLocation.latitude, lng: initialLocation.longitude }
      : WALES_CENTER;
    const startZoom = initialLocation ? 18 : 8;

    void services.maps
      .createMap(container, {
        center: startCenter,
        zoom: startZoom,
        onTap: (point) => tapRef.current(point),
        onIdle: () => void refreshGridRef.current(),
      })
      .then(async (createdMap) => {
        if (cancelled) {
          createdMap.destroy();
          return;
        }

        created = createdMap;
        mapRef.current = createdMap;
        setMap(createdMap);
        setLoadError(false);

        if (initialLocation?.what3words) {
          try {
            const found = await services.what3words.convertToThreeWordAddress({
              lat: initialLocation.latitude,
              lng: initialLocation.longitude,
            });
            if (!cancelled) {
              createdMap.showSquare(found.square, "selected");
            }
          } catch {
            // Highlighting the existing square is optional.
          }
        } else if (!initialLocation && initialQuery.trim() !== "") {
          try {
            const point = await services.maps.geocodeAddress(
              initialQuery.trim(),
            );
            if (!cancelled && !movedByUserRef.current && point) {
              createdMap.setView(point, 17);
            }
          } catch {
            // Keep the Wales overview if the query cannot be geocoded.
          }
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLoadError(true);
        }
      });

    return () => {
      cancelled = true;
      created?.destroy();
      mapRef.current = null;
      setMap(null);
    };
  }, [container, initialLocation, initialQuery, loadAttempt, open, services]);

  useEffect(() => {
    map?.setMapType(mapType);
  }, [map, mapType]);

  useEffect(() => {
    if (!open) {
      return;
    }

    const trimmed = query.trim();
    if (!isThreeWords(trimmed)) {
      setSuggestions([]);
      return;
    }

    const handle = window.setTimeout(() => {
      const requestId = ++suggestIdRef.current;
      const focus = mapRef.current?.getCenter() ?? null;
      void services.what3words
        .autosuggest(normaliseWords(trimmed), focus)
        .then((next) => {
          if (requestId === suggestIdRef.current) {
            setSuggestions(next);
          }
        })
        .catch((caught: unknown) => {
          if (requestId === suggestIdRef.current) {
            setSuggestions([]);
            setError(what3wordsErrorMessage(caught));
          }
        });
    }, SUGGEST_DEBOUNCE_MS);

    return () => window.clearTimeout(handle);
  }, [open, query, services]);

  async function pickSuggestion(suggestion: What3wordsSuggestion) {
    const current = mapRef.current;
    if (!current) {
      return;
    }

    movedByUserRef.current = true;
    setSuggestions([]);
    setQuery(`///${suggestion.words}`);
    setBusy(true);
    setError(null);

    try {
      const found = await services.what3words.convertToCoordinates(
        suggestion.words,
      );
      current.setView(found.coordinates, 20);
      current.showSquare(found.square, "suggested");
      setSelection(null);
      setStatus("Tap the outlined square to select it.");
    } catch (caught: unknown) {
      setError(what3wordsErrorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className={SHEET_CONTENT_CLASS}>
        <SheetHeader>
          <SheetTitle id={titleId} tabIndex={-1}>
            {`Choose on map: ${label}`}
          </SheetTitle>
          <SheetDescription>
            Tap the exact spot. Tap again to move it.
          </SheetDescription>
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pb-4">
          <div className="space-y-2">
            <Label htmlFor={searchId}>what3words address (optional)</Label>
            <Input
              id={searchId}
              value={query}
              className="h-11 min-h-11 px-3 text-base"
              autoComplete="off"
              onChange={(event) => {
                setQuery(event.target.value);
                setError(null);
              }}
              onKeyDown={(event) => {
                if (event.key !== "Enter") {
                  return;
                }

                event.preventDefault();
                const first = suggestions[0];
                if (first) {
                  void pickSuggestion(first);
                }
              }}
            />
            {suggestions.length > 0 ? (
              <ul className="space-y-1 rounded-xl border border-bb-gray-200 bg-bb-white p-1 dark:border-bb-gray-700 dark:bg-card">
                {suggestions.map((suggestion) => (
                  <li key={suggestion.words}>
                    <button
                      type="button"
                      className="flex min-h-11 w-full rounded-lg px-3 py-2.5 text-left text-sm font-medium"
                      onClick={() => void pickSuggestion(suggestion)}
                    >
                      {suggestion.nearestPlace
                        ? `///${suggestion.words}, ${suggestion.nearestPlace}`
                        : `///${suggestion.words}`}
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
          <div className="flex gap-2">
            <Button
              type="button"
              variant={mapType === "roadmap" ? "default" : "outline"}
              aria-pressed={mapType === "roadmap"}
              className="min-h-11"
              onClick={() => setMapType("roadmap")}
            >
              Map
            </Button>
            <Button
              type="button"
              variant={mapType === "hybrid" ? "default" : "outline"}
              aria-pressed={mapType === "hybrid"}
              className="min-h-11"
              onClick={() => setMapType("hybrid")}
            >
              Satellite
            </Button>
          </div>
          {loadError ? (
            <div className="space-y-2">
              <p role="alert">Couldn't load the map.</p>
              <Button
                type="button"
                className="min-h-11"
                onClick={() => {
                  setLoadError(false);
                  setLoadAttempt((current) => current + 1);
                }}
              >
                Retry
              </Button>
            </div>
          ) : (
            <div className="relative min-h-72 flex-1 overflow-hidden rounded-xl border border-bb-gray-200 dark:border-bb-gray-700">
              <div
                ref={setContainer}
                className="h-72 w-full sm:h-96"
                data-testid="map-canvas"
              />
            </div>
          )}
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={!map || busy}
            onClick={() => {
              const current = mapRef.current;
              if (!current) {
                return;
              }

              movedByUserRef.current = true;
              void selectPoint(current.getCenter());
            }}
          >
            Select centre of map
          </Button>
          <div aria-live="polite" className="min-h-11 text-sm">
            {error ? <p role="alert">{error}</p> : null}
            {!error && status ? <p>{status}</p> : null}
            {!error && selection ? <p>{selection.address}</p> : null}
          </div>
        </div>
        <SheetFooter>
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            className="min-h-11"
            disabled={!selection || busy}
            onClick={() => {
              if (!selection) {
                return;
              }

              onConfirm(selection);
              onOpenChange(false);
            }}
          >
            Use this location
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
