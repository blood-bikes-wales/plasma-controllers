import { useEffect, useRef, useState } from "react";

import { Button } from "~/components/ui/button";
import { ApiError } from "~/lib/api-client";
import {
  googleMapServices,
  type MapServices,
  type PickerMap,
} from "~/lib/google-maps";
import {
  getPublicLocationShare,
  submitLocationSharePin,
  tokenFromLocationHash,
} from "~/lib/location-shares";

import type { Route } from "./+types/locate";

const WALES_CENTRE = { lat: 52.13, lng: -3.78 };
const GPS_ZOOM = 17;
const WALES_ZOOM = 7;

type LocatePhase = "loading" | "ready" | "unavailable" | "submitted" | "error";

export function meta(_args: Route.MetaArgs) {
  return [{ title: "Share pickup location — Plasma Controller" }];
}

export default function LocatePage() {
  const [attempt, setAttempt] = useState(0);

  return (
    <LocateView
      key={attempt}
      maps={googleMapServices}
      onRetry={() => {
        setAttempt((value) => value + 1);
      }}
    />
  );
}

export function LocateView({
  maps,
  onRetry,
}: {
  maps: MapServices;
  onRetry?: () => void;
}) {
  const mapElementRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<PickerMap | null>(null);
  const [phase, setPhase] = useState<LocatePhase>("loading");
  const [token, setToken] = useState<string | null>(null);
  const [locationNote, setLocationNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const nextToken = tokenFromLocationHash(window.location.hash);
    setToken(nextToken);
    if (!nextToken) {
      setPhase("unavailable");
      return;
    }

    let cancelled = false;
    setPhase("loading");
    setError(null);

    void getPublicLocationShare(nextToken)
      .then(() => {
        if (!cancelled) {
          setPhase("ready");
        }
      })
      .catch((caught: unknown) => {
        if (cancelled) {
          return;
        }
        if (caught instanceof ApiError && caught.status === 404) {
          setPhase("unavailable");
          return;
        }
        setPhase("error");
        setError("Could not open this location link. Try again.");
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (phase !== "ready" || !mapElementRef.current) {
      return;
    }

    let cancelled = false;
    const element = mapElementRef.current;

    void maps
      .createMap(element, {
        center: WALES_CENTRE,
        zoom: WALES_ZOOM,
        onTap: () => undefined,
      })
      .then((map) => {
        if (cancelled) {
          map.destroy();
          return;
        }
        mapRef.current = map;
        requestDeviceLocation(map, setLocationNote);
      })
      .catch(() => {
        if (!cancelled) {
          setPhase("error");
          setError("Could not load the map. Try again.");
        }
      });

    return () => {
      cancelled = true;
      mapRef.current?.destroy();
      mapRef.current = null;
    };
  }, [maps, phase]);

  async function confirmLocation(): Promise<void> {
    if (!token || !mapRef.current) {
      return;
    }
    setSubmitting(true);
    setError(null);
    const centre = mapRef.current.getCenter();
    try {
      await submitLocationSharePin(token, centre.lat, centre.lng);
      setPhase("submitted");
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 404) {
        setPhase("unavailable");
        setSubmitting(false);
        return;
      }
      setError(
        caught instanceof ApiError
          ? caught.message
          : "Could not send this location. Try again.",
      );
    }
    setSubmitting(false);
  }

  return (
    <div className="flex min-h-svh flex-col bg-bb-gray-50 text-bb-gray-900">
      <header className="border-b border-bb-gray-100 bg-white px-4 py-4">
        <p className="text-sm font-semibold text-bb-primary">
          Blood Bikes Wales
        </p>
        <h1 className="text-xl font-bold text-bb-navy">Share your pickup</h1>
      </header>

      <main className="flex flex-1 flex-col gap-4 p-4">
        {phase === "loading" ? (
          <p className="text-sm text-bb-gray-700">Checking this link…</p>
        ) : null}

        {phase === "unavailable" ? <UnavailableMessage /> : null}

        {phase === "error" ? (
          <div className="space-y-3">
            <p className="text-sm text-bb-error" role="alert">
              {error}
            </p>
            <Button
              type="button"
              onClick={() => {
                onRetry?.();
              }}
            >
              Try again
            </Button>
          </div>
        ) : null}

        {phase === "submitted" ? (
          <div className="space-y-2">
            <p className="text-base font-medium text-bb-navy">
              Thank you. Your location has been sent.
            </p>
            <p className="text-sm text-bb-gray-700">You can close this page.</p>
          </div>
        ) : null}

        {phase === "ready" ? (
          <>
            <p className="text-sm text-bb-gray-700">
              Move the map so the pin sits on the place a rider should collect
              from, then tap Confirm pickup location.
            </p>
            {locationNote ? (
              <p className="text-sm text-bb-gray-600">{locationNote}</p>
            ) : null}
            <div className="relative h-[55vh] min-h-72 overflow-hidden rounded-xl border border-bb-gray-200">
              <div ref={mapElementRef} className="h-full w-full" />
              <div
                aria-hidden
                className="pointer-events-none absolute top-1/2 left-1/2 h-8 w-8 -translate-x-1/2 -translate-y-full rounded-full border-4 border-white bg-bb-primary shadow"
              />
            </div>
            {error ? (
              <p className="text-sm text-bb-error" role="alert">
                {error}
              </p>
            ) : null}
            <Button
              type="button"
              className="w-full"
              disabled={submitting}
              onClick={() => {
                void confirmLocation();
              }}
            >
              Confirm pickup location
            </Button>
          </>
        ) : null}
      </main>
    </div>
  );
}

function UnavailableMessage() {
  return (
    <div className="space-y-2">
      <p className="text-base font-medium text-bb-navy">
        This link is no longer available.
      </p>
      <p className="text-sm text-bb-gray-700">
        Ask the Blood Bikes Wales controller for a new link if you still need to
        share a pickup location.
      </p>
    </div>
  );
}

function requestDeviceLocation(
  map: PickerMap,
  setLocationNote: (note: string | null) => void,
): void {
  if (!navigator.geolocation) {
    setLocationNote(
      "We could not use this device's location. Move the map to the pickup.",
    );
    return;
  }

  navigator.geolocation.getCurrentPosition(
    (position) => {
      map.setView(
        {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        },
        GPS_ZOOM,
      );
      setLocationNote("Map centred on this device. Move it if the pin is off.");
    },
    () => {
      setLocationNote(
        "We could not use this device's location. Move the map to the pickup.",
      );
    },
    { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
  );
}
