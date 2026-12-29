import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { MapPickerContext } from "~/lib/map-picker";
import { stubMapPicker } from "../../tests/map-picker-fixtures";
import { LocationShareControl } from "./location-share-control";

const createLocationShare = vi.fn();
const getLocationShare = vi.fn();
const revokeLocationShare = vi.fn();

vi.mock("~/lib/location-shares", async () => {
  const actual = await vi.importActual<typeof import("~/lib/location-shares")>(
    "~/lib/location-shares",
  );
  return {
    ...actual,
    createLocationShare: (...args: unknown[]) => createLocationShare(...args),
    getLocationShare: (...args: unknown[]) => getLocationShare(...args),
    revokeLocationShare: (...args: unknown[]) => revokeLocationShare(...args),
  };
});

afterEach(() => {
  createLocationShare.mockReset();
  getLocationShare.mockReset();
  revokeLocationShare.mockReset();
});

describe("LocationShareControl", () => {
  it("creates a link, copies it, and fills the field from a submitted pin", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const stub = stubMapPicker();
    createLocationShare.mockResolvedValue({
      id: "share-1",
      token: "raw-token",
      expiresAt: "2026-12-29T20:00:00Z",
    });
    getLocationShare.mockResolvedValue({
      id: "share-1",
      status: "pending",
      expiresAt: "2026-12-29T20:00:00Z",
      pin: null,
    });
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });

    render(
      <MapPickerContext value={stub.services}>
        <LocationShareControl onChange={onChange} />
      </MapPickerContext>,
    );

    expect(
      await screen.findByText("Need them to pin the pickup?"),
    ).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", {
        name: "Ask them to share their location",
      }),
    );

    expect(
      await screen.findByText("Waiting for them to share a location"),
    ).toBeInTheDocument();
    expect(screen.getByDisplayValue(/\/locate#raw-token$/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Copy link" }));
    expect(writeText).toHaveBeenCalledWith(
      `${window.location.origin}/locate#raw-token`,
    );

    getLocationShare.mockResolvedValue({
      id: "share-1",
      status: "submitted",
      expiresAt: "2026-12-29T20:00:00Z",
      pin: {
        latitude: 51.52085,
        longitude: -3.19552,
        submittedAt: "2026-12-29T18:10:00Z",
      },
    });

    expect(
      await screen.findByText("Location received", {}, { timeout: 6000 }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Use this location" }));

    await waitFor(() => {
      expect(onChange).toHaveBeenCalledWith(
        expect.objectContaining({
          placeId: "w3w:filled.count.soap",
          what3words: "filled.count.soap",
        }),
      );
    });
  }, 10000);
});
