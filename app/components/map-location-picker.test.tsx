import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { ApiError } from "~/lib/api-client";
import { stubMapPicker } from "../../tests/map-picker-fixtures";
import { MapLocationPicker } from "./map-location-picker";

async function openPicker(
  stub: ReturnType<typeof stubMapPicker>,
  props: Partial<{
    initialLocation: {
      placeId: string;
      address: string;
      latitude: number;
      longitude: number;
      what3words?: string;
    } | null;
    initialQuery: string;
  }> = {},
) {
  const onConfirm = vi.fn();
  render(
    <MapLocationPicker
      open
      onOpenChange={vi.fn()}
      label="Collect from"
      initialLocation={props.initialLocation ?? null}
      initialQuery={props.initialQuery ?? ""}
      services={stub.services}
      onConfirm={onConfirm}
    />,
  );

  await waitFor(() => {
    expect(stub.services.maps.createMap).toHaveBeenCalled();
  });
  await waitFor(() => {
    expect(
      screen.getByRole("button", { name: "Select centre of map" }),
    ).toBeEnabled();
  });
  await waitFor(() => {
    expect(
      screen.getByRole("heading", { name: "Choose on map: Collect from" }),
    ).toHaveFocus();
  });

  return { onConfirm };
}

describe("MapLocationPicker", () => {
  it("starts on the existing location at zoom 18", async () => {
    const stub = stubMapPicker();
    await openPicker(stub, {
      initialLocation: {
        placeId: "ChIJ-uhw",
        address: "University Hospital of Wales",
        latitude: 51.506,
        longitude: -3.191,
      },
    });

    expect(stub.services.maps.createMap).toHaveBeenCalledWith(
      expect.any(HTMLElement),
      expect.objectContaining({
        center: { lat: 51.506, lng: -3.191 },
        zoom: 18,
      }),
    );
  });

  it("geocodes a non-empty query after showing Wales", async () => {
    const stub = stubMapPicker({
      geocodeAddress: vi.fn(async () => ({ lat: 51.48, lng: -3.18 })),
    });
    await openPicker(stub, { initialQuery: "Cardiff" });

    expect(stub.services.maps.createMap).toHaveBeenCalledWith(
      expect.any(HTMLElement),
      expect.objectContaining({
        center: { lat: 52.35, lng: -3.75 },
        zoom: 8,
      }),
    );
    await waitFor(() => {
      expect(stub.map.setView).toHaveBeenCalledWith(
        { lat: 51.48, lng: -3.18 },
        17,
      );
    });
  });

  it("starts over Wales when there is no location or query", async () => {
    const stub = stubMapPicker();
    await openPicker(stub);

    expect(stub.services.maps.createMap).toHaveBeenCalledWith(
      expect.any(HTMLElement),
      expect.objectContaining({
        center: { lat: 52.35, lng: -3.75 },
        zoom: 8,
      }),
    );
  });

  it("only zooms in when the map is below zoom 16", async () => {
    const stub = stubMapPicker({ zoom: 8 });
    await openPicker(stub);
    stub.tap({ lat: 51.5, lng: -3.2 });

    expect(stub.map.setView).toHaveBeenCalledWith({ lat: 51.5, lng: -3.2 }, 12);
    expect(
      stub.services.what3words.convertToThreeWordAddress,
    ).not.toHaveBeenCalled();
  });

  it("converts a tap, highlights the square and confirms the location", async () => {
    const user = userEvent.setup();
    const stub = stubMapPicker({ zoom: 18 });
    const { onConfirm } = await openPicker(stub, {
      initialLocation: {
        placeId: "ChIJ-uhw",
        address: "University Hospital of Wales",
        latitude: 51.506,
        longitude: -3.191,
      },
    });

    stub.tap({ lat: 51.52085, lng: -3.19552 });

    expect(
      await screen.findByText("///filled.count.soap, St Mary Street, Cardiff"),
    ).toBeInTheDocument();
    expect(stub.map.showSquare).toHaveBeenCalledWith(
      expect.objectContaining({
        southwest: { lat: 51.520833, lng: -3.195543 },
      }),
      "selected",
    );

    await user.click(screen.getByRole("button", { name: "Use this location" }));
    expect(onConfirm).toHaveBeenCalledWith(
      expect.objectContaining({
        placeId: "w3w:filled.count.soap",
        what3words: "filled.count.soap",
        postcode: "CF10 1AA",
      }),
    );
  });

  it("ignores a stale convert response", async () => {
    let resolveFirst: ((value: unknown) => void) | undefined;
    const convert = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirst = resolve;
          }),
      )
      .mockResolvedValueOnce({
        words: "index.home.raft",
        square: {
          southwest: { lat: 51.5, lng: -3.2 },
          northeast: { lat: 51.51, lng: -3.19 },
        },
        coordinates: { lat: 51.505, lng: -3.195 },
        nearestPlace: "Cardiff",
        country: "GB",
        language: "en",
      });
    const stub = stubMapPicker({
      zoom: 18,
      convertToThreeWordAddress: convert,
    });
    await openPicker(stub, {
      initialLocation: {
        placeId: "ChIJ-uhw",
        address: "UHW",
        latitude: 51.5,
        longitude: -3.2,
      },
    });

    stub.tap({ lat: 51.5, lng: -3.2 });
    stub.tap({ lat: 51.505, lng: -3.195 });
    resolveFirst?.({
      words: "filled.count.soap",
      square: {
        southwest: { lat: 51.52, lng: -3.19 },
        northeast: { lat: 51.53, lng: -3.18 },
      },
      coordinates: { lat: 51.52, lng: -3.19 },
      nearestPlace: "Cardiff",
      country: "GB",
      language: "en",
    });

    expect(
      await screen.findByText("///index.home.raft, St Mary Street, Cardiff"),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("///filled.count.soap, St Mary Street, Cardiff"),
    ).not.toBeInTheDocument();
  });

  it("shows the plan error and keeps confirm disabled", async () => {
    const stub = stubMapPicker({
      zoom: 18,
      convertToThreeWordAddress: vi.fn(async () => {
        throw new ApiError(402, "no", {
          body: { code: "what3words_plan_required" },
        });
      }),
    });
    await openPicker(stub, {
      initialLocation: {
        placeId: "ChIJ-uhw",
        address: "UHW",
        latitude: 51.5,
        longitude: -3.2,
      },
    });

    stub.tap({ lat: 51.5, lng: -3.2 });

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /refused this lookup/,
    );
    expect(
      screen.getByRole("button", { name: "Use this location" }),
    ).toBeDisabled();
  });

  it("selects the centre of the map", async () => {
    const user = userEvent.setup();
    const stub = stubMapPicker({
      zoom: 18,
      center: { lat: 51.52, lng: -3.19 },
    });
    await openPicker(stub, {
      initialLocation: {
        placeId: "ChIJ-uhw",
        address: "UHW",
        latitude: 51.52,
        longitude: -3.19,
      },
    });

    await user.click(
      screen.getByRole("button", { name: "Select centre of map" }),
    );
    expect(
      stub.services.what3words.convertToThreeWordAddress,
    ).toHaveBeenCalled();
  });

  it("moves to a suggestion without selecting it", async () => {
    const user = userEvent.setup();
    const stub = stubMapPicker({ zoom: 18 });
    await openPicker(stub, {
      initialLocation: {
        placeId: "ChIJ-uhw",
        address: "UHW",
        latitude: 51.5,
        longitude: -3.2,
      },
    });

    await user.type(
      screen.getByLabelText("what3words address (optional)"),
      "filled.count.soap",
    );
    await user.click(
      await screen.findByRole("button", {
        name: "///filled.count.soap, Cardiff",
      }),
    );

    expect(stub.map.setView).toHaveBeenCalledWith(
      { lat: 51.52085, lng: -3.19552 },
      20,
    );
    expect(stub.map.showSquare).toHaveBeenCalledWith(
      expect.anything(),
      "suggested",
    );
    expect(
      screen.getByText("Tap the outlined square to select it."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Use this location" }),
    ).toBeDisabled();
  });

  it("toggles satellite view", async () => {
    const user = userEvent.setup();
    const stub = stubMapPicker();
    await openPicker(stub);

    await user.click(screen.getByRole("button", { name: "Satellite" }));
    expect(stub.map.setMapType).toHaveBeenCalledWith("hybrid");
  });

  it("retries after a map load failure", async () => {
    const user = userEvent.setup();
    const createMap = vi
      .fn()
      .mockRejectedValueOnce(new Error("Couldn't load the map."))
      .mockImplementation(async () => stubMapPicker().map);
    const stub = stubMapPicker({ createMap });
    render(
      <MapLocationPicker
        open
        onOpenChange={vi.fn()}
        label="Collect from"
        initialLocation={null}
        initialQuery=""
        services={stub.services}
        onConfirm={vi.fn()}
      />,
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn't load the map.",
    );
    await user.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => {
      expect(createMap).toHaveBeenCalledTimes(2);
    });
  });

  it("draws the what3words grid when zoomed in and clears it when zoomed out", async () => {
    const stub = stubMapPicker({ zoom: 18 });
    await openPicker(stub, {
      initialLocation: {
        placeId: "ChIJ-uhw",
        address: "UHW",
        latitude: 51.5,
        longitude: -3.2,
      },
    });

    stub.idle();
    await waitFor(() => {
      expect(stub.services.what3words.gridSection).toHaveBeenCalledWith({
        southwest: { lat: 51.52, lng: -3.196 },
        northeast: { lat: 51.521, lng: -3.195 },
      });
      expect(stub.map.setGridLines).toHaveBeenCalledWith([
        {
          start: { lat: 51.520833, lng: -3.195543 },
          end: { lat: 51.52086, lng: -3.195543 },
        },
      ]);
    });

    stub.setZoom(15);
    stub.idle();
    expect(stub.map.setGridLines).toHaveBeenLastCalledWith([]);
  });
});
