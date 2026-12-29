import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { MapServices, PickerMap } from "~/lib/google-maps";

import { LocateView } from "./locate";

function stubMap(center = { lat: 51.5, lng: -3.2 }): {
  maps: MapServices;
  map: PickerMap;
} {
  const map: PickerMap = {
    setView: vi.fn(),
    getCenter: vi.fn(() => center),
    getZoom: vi.fn(() => 17),
    getBounds: vi.fn(() => null),
    setMapType: vi.fn(),
    showSquare: vi.fn(),
    setGridLines: vi.fn(),
    destroy: vi.fn(),
  };

  return {
    map,
    maps: {
      createMap: vi.fn(async () => map),
      geocodeAddress: vi.fn(async () => null),
      reverseGeocode: vi.fn(async () => ({ address: null, postcode: null })),
    },
  };
}

afterEach(() => {
  window.location.hash = "";
  vi.unstubAllGlobals();
});

describe("LocateView", () => {
  it("shows unavailable when the fragment has no token", async () => {
    window.location.hash = "";
    const { maps } = stubMap();

    render(<LocateView maps={maps} />);

    expect(
      await screen.findByText("This link is no longer available."),
    ).toBeInTheDocument();
    expect(maps.createMap).not.toHaveBeenCalled();
  });

  it("shows unavailable for a 404 without sending the user to login", async () => {
    window.location.hash = "#expired-token";
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        return new Response(
          JSON.stringify({
            message: "This link is no longer available.",
            code: "location_share_unavailable",
          }),
          { status: 404, headers: { "Content-Type": "application/json" } },
        );
      }),
    );
    const { maps } = stubMap();

    render(<LocateView maps={maps} />);

    expect(
      await screen.findByText("This link is no longer available."),
    ).toBeInTheDocument();
    expect(screen.queryByText("Sign in with Google")).not.toBeInTheDocument();
  });

  it("opens the map for a usable link and confirms the map centre", async () => {
    const user = userEvent.setup();
    window.location.hash = "#live-token";
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, _init?: RequestInit) => {
        const url = String(input);
        if (url.includes("/pin")) {
          return new Response(null, { status: 204 });
        }
        return new Response(
          JSON.stringify({ expiresAt: "2026-12-29T20:00:00Z" }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      },
    );
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("navigator", {
      ...navigator,
      geolocation: {
        getCurrentPosition: (
          success: (position: GeolocationPosition) => void,
        ) => {
          success({
            coords: { latitude: 51.48, longitude: -3.18 },
          } as GeolocationPosition);
        },
      },
    });
    const { maps, map } = stubMap({ lat: 51.48, lng: -3.18 });

    render(<LocateView maps={maps} onRetry={() => undefined} />);

    expect(
      await screen.findByRole("button", { name: "Confirm pickup location" }),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(maps.createMap).toHaveBeenCalled();
    });
    await waitFor(() => {
      expect(map.setView).toHaveBeenCalledWith({ lat: 51.48, lng: -3.18 }, 17);
    });

    await user.click(
      screen.getByRole("button", { name: "Confirm pickup location" }),
    );

    expect(
      await screen.findByText("Thank you. Your location has been sent."),
    ).toBeInTheDocument();

    const pinCall = fetchMock.mock.calls.find((call) =>
      String(call[0]).includes("/pin"),
    );
    const headers = new Headers(pinCall?.[1]?.headers);
    expect(headers.get("X-Location-Share-Token")).toBe("live-token");
    expect(headers.get("Authorization")).toBeNull();
  });
});
