import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";

import { FieldError } from "~/components/field-error";
import { LocationActionCard } from "~/components/location-action-card";
import { LocationShareControl } from "~/components/location-share-control";
import { MapLocationPicker } from "~/components/map-location-picker";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import type { PlaceLocation } from "~/lib/jobs";
import { useMapPicker } from "~/lib/map-picker";
import { googlePlacesLookup, type PlacesLookup } from "~/lib/places";
import {
  addressWithPostcode,
  findUkPostcode,
  postcodeToShow,
} from "~/lib/postcode";
import { mostUsedLocations, recentLocations } from "~/lib/saved-locations";

const SUGGEST_DEBOUNCE_MS = 250;

/** Google autocomplete has no postcode, so details are fetched for this many suggestions at most. */
const SUGGESTION_POSTCODE_LIMIT = 5;

const OPTION_BUTTON_CLASS =
  "flex min-h-11 w-full rounded-lg px-3 py-2.5 text-left text-sm font-medium text-bb-gray-900 hover:bg-bb-gray-50 dark:text-bb-gray-100 dark:hover:bg-muted/50";

const SUGGESTION_PANEL_CLASS =
  "space-y-1 rounded-xl border border-bb-gray-200 bg-bb-white p-1 dark:border-bb-gray-700 dark:bg-card";

const SAVED_PANEL_CLASS =
  "space-y-4 rounded-xl border border-bb-gray-200 bg-bb-white p-3 dark:border-bb-gray-700 dark:bg-card";

type PlaceLocationFieldProps = {
  id: string;
  label: string;
  value: PlaceLocation | null;
  onChange: (value: PlaceLocation | null) => void;
  error?: string;
  lookup?: PlacesLookup;
  /** Collect from on new and edit job: offer a collector location link. */
  allowLocationShare?: boolean;
};

function OptionLabel({
  text,
  postcode,
}: {
  text: string;
  postcode: string | null;
}) {
  if (!postcode) {
    return text;
  }

  return (
    <span className="flex flex-col">
      <span>{text}</span>
      <span className="text-xs font-normal text-bb-gray-500 dark:text-bb-gray-400">
        {postcode}
      </span>
    </span>
  );
}

function SavedLocationList({
  heading,
  locations,
  onSelect,
}: {
  heading: string;
  locations: PlaceLocation[];
  onSelect: (location: PlaceLocation) => void;
}) {
  if (locations.length === 0) {
    return null;
  }

  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold tracking-wide text-bb-gray-500 uppercase dark:text-bb-gray-400">
        {heading}
      </p>
      <ul className="space-y-1">
        {locations.map((location) => (
          <li key={location.placeId}>
            <button
              type="button"
              className={OPTION_BUTTON_CLASS}
              onClick={() => onSelect(location)}
            >
              <span className="flex flex-col">
                <OptionLabel
                  text={location.address}
                  postcode={postcodeToShow(location.address, location.postcode)}
                />
                {location.what3words ? (
                  <span className="text-xs font-normal text-bb-gray-500 dark:text-bb-gray-400">
                    {`///${location.what3words}`}
                  </span>
                ) : null}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function PlaceLocationField({
  id,
  label,
  value,
  onChange,
  error,
  lookup = googlePlacesLookup,
  allowLocationShare = false,
}: PlaceLocationFieldProps) {
  const listboxId = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [focused, setFocused] = useState(false);
  const [suggestions, setSuggestions] = useState<
    { placeId: string; description: string }[]
  >([]);
  const [postcodes, setPostcodes] = useState<Record<string, string>>({});
  const [searchError, setSearchError] = useState<string | undefined>();
  const [resolving, setResolving] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [noMatches, setNoMatches] = useState(false);
  const mapPicker = useMapPicker();

  useEffect(() => {
    if (value) {
      setSuggestions([]);
      setNoMatches(false);
      return;
    }

    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      setNoMatches(false);
      return;
    }

    let cancelled = false;
    const handle = window.setTimeout(() => {
      void lookup
        .suggest(trimmed)
        .then((next) => {
          if (cancelled) {
            return;
          }

          setSuggestions(next);
          setNoMatches(next.length === 0);
          setSearchError(undefined);
        })
        .catch((caught: unknown) => {
          if (cancelled) {
            return;
          }

          setSuggestions([]);
          setNoMatches(true);
          if (caught instanceof Error && caught.message.length > 0) {
            setSearchError(caught.message);
            return;
          }
          setSearchError("Place search failed. Try again.");
        });
    }, SUGGEST_DEBOUNCE_MS);

    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [lookup, query, value]);

  // Fill in the postcode for the visible suggestions whose text has none. The
  // lookup caches details per place id, so each suggestion is fetched once.
  useEffect(() => {
    let cancelled = false;

    for (const suggestion of suggestions.slice(0, SUGGESTION_POSTCODE_LIMIT)) {
      if (findUkPostcode(suggestion.description)) {
        continue;
      }

      void lookup
        .details(suggestion.placeId)
        .then((location) => {
          const postcode = location.postcode?.trim();
          if (cancelled || !postcode) {
            return;
          }

          setPostcodes((current) =>
            current[suggestion.placeId] === postcode
              ? current
              : { ...current, [suggestion.placeId]: postcode },
          );
        })
        .catch(() => {
          // The option simply shows no postcode; choosing it reports any error.
        });
    }

    return () => {
      cancelled = true;
    };
  }, [lookup, suggestions]);

  async function selectSuggestion(placeId: string, description: string) {
    setResolving(true);
    setSearchError(undefined);
    try {
      const location = await lookup.details(placeId);
      // Keep the autocomplete label so hospitals show their name, not only the street.
      const postcode = location.postcode?.trim() || findUkPostcode(description);
      onChange({
        ...location,
        address: description,
        ...(postcode ? { postcode } : {}),
      });
      setQuery("");
      setSuggestions([]);
    } catch (caught: unknown) {
      if (caught instanceof Error && caught.message.length > 0) {
        setSearchError(caught.message);
        return;
      }
      setSearchError(`Could not load ${description}. Try another.`);
    } finally {
      setResolving(false);
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") {
      return;
    }

    event.preventDefault();
    const first = suggestions[0];
    if (!first || resolving) {
      return;
    }

    void selectSuggestion(first.placeId, first.description);
  }

  const recent = recentLocations();
  const recentIds = new Set(recent.map((location) => location.placeId));
  const mostUsed = mostUsedLocations().filter(
    (location) => !recentIds.has(location.placeId),
  );
  const hasSaved = recent.length > 0 || mostUsed.length > 0;
  const showSaved =
    focused && !value && query.trim().length === 0 && !resolving && hasSaved;
  const showSuggestions = !value && suggestions.length > 0;
  const fieldError = error ?? searchError;

  useEffect(() => {
    if (!showSuggestions && !showSaved) {
      return;
    }

    listRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [showSuggestions, showSaved]);

  if (value) {
    return (
      <div className="space-y-2">
        <Label htmlFor={id} className="text-bb-gray-700 dark:text-bb-gray-300">
          {label}
        </Label>
        <div className="flex items-start gap-2">
          <Input
            id={id}
            readOnly
            value={addressWithPostcode(value.address, value.postcode)}
            aria-invalid={!!error}
            className="h-11 flex-1 px-3 text-base dark:bg-input/30"
          />
          <Button
            type="button"
            variant="outline"
            className="h-11 shrink-0 rounded-bb-button px-4 text-sm font-semibold"
            onClick={() => onChange(null)}
          >
            Change
          </Button>
        </div>
        {value.what3words ? (
          <p className="text-sm text-bb-gray-600 dark:text-bb-gray-300">
            {`///${value.what3words}`}
          </p>
        ) : null}
        {mapPicker ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-bb-gray-300 bg-bb-gray-50 px-3.5 py-2.5 dark:border-bb-gray-700 dark:bg-bb-gray-900/40">
            <div className="space-y-0.5">
              <p className="text-sm font-medium text-bb-gray-800 dark:text-bb-gray-100">
                Need to be more specific?{" "}
                <span className="font-normal text-bb-gray-500 dark:text-bb-gray-400">
                  (optional)
                </span>
              </p>
              <p className="text-xs text-bb-gray-600 dark:text-bb-gray-300">
                {value.what3words
                  ? "Adjust the exact pin on the map."
                  : "Pin the exact entrance or drop-off point on the map."}
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              className="min-h-11 shrink-0 bg-bb-white dark:bg-card"
              aria-label={`what3words: ${label}`}
              onClick={() => setPickerOpen(true)}
            >
              <span aria-hidden="true" className="mr-1 font-bold text-bb-cta">
                {"///"}
              </span>
              what3words
            </Button>
          </div>
        ) : null}
        {mapPicker && pickerOpen ? (
          <MapLocationPicker
            open={pickerOpen}
            onOpenChange={setPickerOpen}
            label={label}
            initialLocation={value}
            initialQuery=""
            services={mapPicker}
            onConfirm={(next) => {
              onChange(next);
              setQuery("");
              setSuggestions([]);
            }}
          />
        ) : null}
        <FieldError message={error} />
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <Label htmlFor={id} className="text-bb-gray-700 dark:text-bb-gray-300">
        {label}
      </Label>
      <Input
        id={id}
        role="combobox"
        aria-expanded={showSuggestions || showSaved}
        aria-controls={listboxId}
        aria-autocomplete="list"
        aria-invalid={!!fieldError}
        autoComplete="off"
        value={query}
        disabled={resolving}
        placeholder="Search for a hospital or address…"
        className="h-11 px-3 text-base dark:bg-input/30"
        onChange={(event) => {
          setQuery(event.target.value);
          setSearchError(undefined);
          setNoMatches(false);
        }}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          window.setTimeout(() => setFocused(false), 150);
        }}
        onKeyDown={handleKeyDown}
      />
      {showSuggestions ? (
        <div
          ref={listRef}
          id={listboxId}
          role="listbox"
          className={SUGGESTION_PANEL_CLASS}
        >
          {suggestions.map((suggestion) => (
            <button
              key={suggestion.placeId}
              type="button"
              role="option"
              className={OPTION_BUTTON_CLASS}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() =>
                void selectSuggestion(
                  suggestion.placeId,
                  suggestion.description,
                )
              }
            >
              <OptionLabel
                text={suggestion.description}
                postcode={postcodeToShow(
                  suggestion.description,
                  postcodes[suggestion.placeId],
                )}
              />
            </button>
          ))}
          <p className="px-3 py-1.5 text-right text-xs text-bb-gray-500 dark:text-bb-gray-400">
            Powered by Google
          </p>
        </div>
      ) : null}
      {showSaved ? (
        <div ref={listRef} id={listboxId} className={SAVED_PANEL_CLASS}>
          <SavedLocationList
            heading="Recent"
            locations={recent}
            onSelect={onChange}
          />
          <SavedLocationList
            heading="Most used"
            locations={mostUsed}
            onSelect={onChange}
          />
        </div>
      ) : null}
      {mapPicker ? (
        <div
          className={
            allowLocationShare
              ? "grid grid-cols-1 gap-3 md:grid-cols-2"
              : undefined
          }
          data-testid={allowLocationShare ? "location-action-cards" : undefined}
        >
          <LocationActionCard
            title="Unable to find an address?"
            description="Pin the exact spot on the map."
            action={
              <Button
                type="button"
                variant={noMatches ? "default" : "outline"}
                className={
                  noMatches
                    ? "min-h-11 w-full"
                    : "min-h-11 w-full bg-bb-white dark:bg-card"
                }
                aria-label={`Choose on map: ${label}`}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => setPickerOpen(true)}
              >
                {noMatches ? null : (
                  <span
                    aria-hidden="true"
                    className="mr-1 font-bold text-bb-cta"
                  >
                    {"///"}
                  </span>
                )}
                Choose on map
              </Button>
            }
          />
          {allowLocationShare ? (
            <LocationShareControl onChange={onChange} />
          ) : null}
        </div>
      ) : null}
      {mapPicker && pickerOpen ? (
        <MapLocationPicker
          open={pickerOpen}
          onOpenChange={setPickerOpen}
          label={label}
          initialLocation={null}
          initialQuery={query}
          services={mapPicker}
          onConfirm={(next) => {
            onChange(next);
            setQuery("");
            setSuggestions([]);
          }}
        />
      ) : null}
      <FieldError message={fieldError} />
    </div>
  );
}
