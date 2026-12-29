import { useEffect, useRef, useState } from "react";

import { LocationActionCard } from "~/components/location-action-card";
import { Button } from "~/components/ui/button";
import { ApiError } from "~/lib/api-client";
import type { PlaceLocation } from "~/lib/jobs";
import {
  createLocationShare,
  getLocationShare,
  type LocationShare,
  locationShareUrl,
  type MintedLocationShare,
  revokeLocationShare,
} from "~/lib/location-shares";
import { useMapPicker } from "~/lib/map-picker";
import { locationFromSquare } from "~/lib/what3words";

const POLL_MS = 4000;

type LocationShareControlProps = {
  onChange: (value: PlaceLocation) => void;
};

export function LocationShareControl({ onChange }: LocationShareControlProps) {
  const mapPicker = useMapPicker();
  const [minted, setMinted] = useState<MintedLocationShare | null>(null);
  const [share, setShare] = useState<LocationShare | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mintedIdRef = useRef<string | null>(null);
  const statusRef = useRef<LocationShare["status"] | null>(null);

  mintedIdRef.current = minted?.id ?? null;
  statusRef.current = share?.status ?? (minted ? "pending" : null);

  useEffect(() => {
    return () => {
      const id = mintedIdRef.current;
      if (!id || statusRef.current !== "pending") {
        return;
      }
      void revokeLocationShare(id).catch(() => undefined);
    };
  }, []);

  useEffect(() => {
    if (!minted) {
      return;
    }

    const shareId = minted.id;
    let cancelled = false;
    let timer = 0;

    async function poll(): Promise<void> {
      try {
        const next = await getLocationShare(shareId);
        if (cancelled) {
          return;
        }
        setShare(next);
        if (next.status !== "pending") {
          window.clearInterval(timer);
        }
      } catch {
        if (!cancelled) {
          setError("Could not check whether they have shared a location.");
        }
      }
    }

    void poll();
    timer = window.setInterval(() => {
      void poll();
    }, POLL_MS);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [minted]);

  async function startShare(): Promise<void> {
    setBusy(true);
    setError(null);
    setCopied(false);
    try {
      const created = await createLocationShare();
      setMinted(created);
      setShare({
        id: created.id,
        status: "pending",
        expiresAt: created.expiresAt,
        pin: null,
      });
    } catch (caught) {
      setError(messageFrom(caught, "Could not create a location link."));
    }
    setBusy(false);
  }

  async function cancelShare(): Promise<void> {
    if (!minted) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await revokeLocationShare(minted.id);
      setMinted(null);
      setShare(null);
    } catch (caught) {
      setError(messageFrom(caught, "Could not cancel the location link."));
    }
    setBusy(false);
  }

  async function copyLink(): Promise<void> {
    if (!minted) {
      return;
    }
    try {
      await navigator.clipboard.writeText(locationShareUrl(minted.token));
      setCopied(true);
    } catch {
      setError("Could not copy the link. Copy it from the box instead.");
    }
  }

  async function applySharedLocation(): Promise<void> {
    if (!mapPicker || !share?.pin) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const point = {
        lat: share.pin.latitude,
        lng: share.pin.longitude,
      };
      const square =
        await mapPicker.what3words.convertToThreeWordAddress(point);
      const label = await mapPicker.maps.reverseGeocode(point);
      onChange(locationFromSquare(square, label));
    } catch (caught) {
      setError(
        messageFrom(caught, "Could not turn that pin into a pickup location."),
      );
    }
    setBusy(false);
  }

  if (!mapPicker) {
    return null;
  }

  return (
    <div className={minted ? "space-y-2 md:col-span-2" : "h-full"}>
      {!minted ? (
        <LocationActionCard
          title="Need them to pin the pickup?"
          description="Send a short-lived map link so they can share their location."
          action={
            <Button
              type="button"
              variant="outline"
              className="min-h-11 w-full bg-bb-white dark:bg-card"
              disabled={busy}
              onClick={() => {
                void startShare();
              }}
            >
              Ask them to share their location
            </Button>
          }
        />
      ) : null}

      {share?.status === "pending" && minted ? (
        <PendingShare
          url={locationShareUrl(minted.token)}
          copied={copied}
          busy={busy}
          onCopy={() => {
            void copyLink();
          }}
          onCancel={() => {
            void cancelShare();
          }}
        />
      ) : null}

      {share?.status === "submitted" ? (
        <SubmittedShare
          busy={busy}
          onUse={() => {
            void applySharedLocation();
          }}
          onAskAgain={() => {
            setMinted(null);
            setShare(null);
            void startShare();
          }}
        />
      ) : null}

      {share?.status === "expired" || share?.status === "revoked" ? (
        <ClosedShare
          status={share.status}
          busy={busy}
          onAskAgain={() => {
            setMinted(null);
            setShare(null);
            void startShare();
          }}
        />
      ) : null}

      {error ? (
        <p className="text-sm text-bb-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function PendingShare({
  url,
  copied,
  busy,
  onCopy,
  onCancel,
}: {
  url: string;
  copied: boolean;
  busy: boolean;
  onCopy: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="space-y-2 rounded-lg border border-bb-gray-200 bg-bb-gray-50 p-3 dark:border-bb-gray-700 dark:bg-bb-gray-900/40">
      <p className="text-sm font-medium text-bb-navy dark:text-bb-gray-100">
        Waiting for them to share a location
      </p>
      <label className="block text-xs text-bb-gray-600 dark:text-bb-gray-400">
        Location link
        <input
          readOnly
          value={url}
          className="mt-1 w-full rounded-md border border-bb-gray-200 bg-white px-2 py-1.5 text-sm text-bb-gray-900 dark:border-bb-gray-700 dark:bg-bb-gray-950 dark:text-bb-gray-100"
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" onClick={onCopy} disabled={busy}>
          {copied ? "Copied" : "Copy link"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onCancel}
          disabled={busy}
        >
          Cancel link
        </Button>
      </div>
    </div>
  );
}

function SubmittedShare({
  busy,
  onUse,
  onAskAgain,
}: {
  busy: boolean;
  onUse: () => void;
  onAskAgain: () => void;
}) {
  return (
    <div className="space-y-2 rounded-lg border border-bb-success/30 bg-bb-success-light p-3">
      <p className="text-sm font-medium text-bb-navy">Location received</p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" onClick={onUse} disabled={busy}>
          Use this location
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onAskAgain}
          disabled={busy}
        >
          Ask again
        </Button>
      </div>
    </div>
  );
}

function ClosedShare({
  status,
  busy,
  onAskAgain,
}: {
  status: "expired" | "revoked";
  busy: boolean;
  onAskAgain: () => void;
}) {
  return (
    <div className="space-y-2">
      <p className="text-sm text-bb-gray-700 dark:text-bb-gray-300">
        {status === "expired"
          ? "That location link has expired."
          : "That location link was cancelled."}
      </p>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={onAskAgain}
        disabled={busy}
      >
        Ask again
      </Button>
    </div>
  );
}

function messageFrom(caught: unknown, fallback: string): string {
  if (caught instanceof ApiError) {
    return caught.message;
  }
  return fallback;
}
