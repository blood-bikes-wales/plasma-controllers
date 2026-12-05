import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { ApiError } from "~/lib/api-client";

import { AssignBikeDrawer } from "./assign-bike-drawer";

const RIDER = { id: "r1", name: "Sarah Jones", areas: ["E"] };
const SHIFT = {
  id: "sh1",
  riderName: "Sarah Jones",
  startedAt: "2026-08-28T09:00:00.000Z",
};
const AREAS = [{ code: "E", name: "East" }];

const BIKES = [
  {
    id: "bk1",
    registration: "CF12 ABC",
    area: "E",
    lastRecordedMileage: 15234,
  },
  { id: "bk2", registration: "CF34 DEF", area: "C", lastRecordedMileage: 9820 },
  {
    id: "bk3",
    registration: "CF56 GHI",
    area: "E",
    lastRecordedMileage: 22110,
  },
];

function renderDrawer(
  overrides: Partial<Parameters<typeof AssignBikeDrawer>[0]> = {},
) {
  const onAssign = vi.fn(async () => {});
  const onOpenChange = vi.fn();
  const onAssigned = vi.fn();

  render(
    <AssignBikeDrawer
      open
      onOpenChange={onOpenChange}
      shift={SHIFT}
      rider={RIDER}
      bikes={BIKES}
      serviceAreas={AREAS}
      onAssign={onAssign}
      onAssigned={onAssigned}
      {...overrides}
    />,
  );

  return { onAssign, onOpenChange, onAssigned };
}

async function selectBike(
  user: ReturnType<typeof userEvent.setup>,
  registration: string,
) {
  await user.click(
    screen.getByRole("button", { name: "Show available bikes" }),
  );
  await user.click(await screen.findByRole("option", { name: registration }));
}

describe("AssignBikeDrawer", () => {
  it("renders context without errors or an expanded bike list", () => {
    renderDrawer();

    expect(
      screen.getByRole("heading", { name: "Assign bike", level: 2 }),
    ).toBeInTheDocument();
    expect(screen.getAllByText("Sarah Jones").length).toBeGreaterThan(0);
    expect(screen.getByText("East area")).toBeInTheDocument();
    expect(screen.getByText(/On duty since/)).toBeInTheDocument();
    expect(screen.queryByRole("option")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(
      screen.queryByLabelText("Start mileage (miles)"),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Assign bike" })).toBeEnabled();
  });

  it("filters bikes by typed registration and only offers the rider's areas", async () => {
    const user = userEvent.setup();
    renderDrawer();

    await user.click(
      screen.getByRole("button", { name: "Show available bikes" }),
    );
    expect(
      (await screen.findAllByRole("option")).map(
        (option) => option.textContent,
      ),
    ).toEqual(["CF12 ABC", "CF56 GHI"]);

    const bike = screen.getByRole("combobox", { name: "Bike registration" });
    await user.type(bike, "56");
    expect(
      (await screen.findAllByRole("option")).map(
        (option) => option.textContent,
      ),
    ).toEqual(["CF56 GHI"]);
  });

  it("prefills the bike's last recorded mileage and submits it", async () => {
    const user = userEvent.setup();
    const { onAssign, onAssigned, onOpenChange } = renderDrawer();

    await selectBike(user, "CF12 ABC");
    expect(screen.getByLabelText("Start mileage (miles)")).toHaveValue("15234");

    await user.click(screen.getByRole("button", { name: "Assign bike" }));

    await waitFor(() => expect(onAssign).toHaveBeenCalledTimes(1));
    expect(onAssign).toHaveBeenCalledWith("sh1", {
      bikeId: "bk1",
      bikeRegistration: "CF12 ABC",
      startMileage: 15234,
      mileageVarianceReason: undefined,
    });
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(onAssigned).toHaveBeenCalledWith({
      shiftId: "sh1",
      riderName: "Sarah Jones",
      assignment: expect.objectContaining({ bikeId: "bk1" }),
    });
  });

  it("requires a reason when the start mileage differs from the bike's last recorded mileage", async () => {
    const user = userEvent.setup();
    const { onAssign } = renderDrawer();

    await selectBike(user, "CF12 ABC");

    const mileage = screen.getByLabelText("Start mileage (miles)");
    await user.clear(mileage);
    await user.type(mileage, "16000");

    expect(
      screen.getByText(/does not match this bike.s last recorded mileage/i),
    ).toBeInTheDocument();

    expect(screen.getByRole("button", { name: "Assign bike" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Assign bike" }));
    expect(
      (await screen.findAllByText("Enter a reason for the mileage difference"))
        .length,
    ).toBeGreaterThan(0);
    expect(onAssign).not.toHaveBeenCalled();

    const reason = screen.getByLabelText("Reason for the mileage difference");
    fireEvent.change(reason, { target: { value: "Odometer reset" } });
    expect(reason).toHaveValue("Odometer reset");
    await user.click(screen.getByRole("button", { name: "Assign bike" }));

    await waitFor(() => expect(onAssign).toHaveBeenCalledTimes(1));
    expect(onAssign).toHaveBeenCalledWith("sh1", {
      bikeId: "bk1",
      bikeRegistration: "CF12 ABC",
      startMileage: 16000,
      mileageVarianceReason: "Odometer reset",
    });
  });

  it("shows the last shift's note once a bike with one is chosen and hides it otherwise", async () => {
    const user = userEvent.setup();
    renderDrawer({
      bikes: [
        {
          ...BIKES[0],
          lastShiftNote: "Rear brake feels soft",
          lastShiftNoteAt: "2026-08-28T17:30:00.000Z",
        },
        { ...BIKES[2], lastShiftNote: null, lastShiftNoteAt: null },
      ],
    });
    expect(screen.queryByTestId("last-shift-note")).not.toBeInTheDocument();

    await selectBike(user, "CF12 ABC");

    const card = screen.getByTestId("last-shift-note");
    expect(card).toHaveTextContent("Note from the last shift on CF12 ABC");
    expect(card).toHaveTextContent("Rear brake feels soft");

    await user.click(screen.getAllByRole("button", { name: "Change bike" })[0]);
    await selectBike(user, "CF56 GHI");
    expect(screen.queryByTestId("last-shift-note")).not.toBeInTheDocument();
  });

  it("explains when the rider has no area role", () => {
    renderDrawer({ rider: { ...RIDER, areas: [] } });

    expect(
      screen.getByRole("combobox", { name: "Bike registration" }),
    ).toBeDisabled();
    expect(
      screen.getByText(
        /This rider has no area role in Three Rings, so no bike can be assigned/,
      ),
    ).toBeInTheDocument();
  });

  it("keeps the drawer open with the failure and blocks duplicate submits while pending", async () => {
    const user = userEvent.setup();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const onAssign = vi.fn(async () => {
      await gate;
      throw new Error("Service unavailable");
    });
    const onOpenChange = vi.fn();
    renderDrawer({ onAssign, onOpenChange });

    await selectBike(user, "CF12 ABC");
    await user.click(screen.getByRole("button", { name: "Assign bike" }));

    expect(await screen.findByText("Assigning bike…")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Assigning bike…" }),
    ).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Assigning bike…" }));
    expect(onAssign).toHaveBeenCalledTimes(1);

    release();
    expect(await screen.findByText("Service unavailable")).toBeInTheDocument();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
    expect(screen.getByDisplayValue("CF12 ABC")).toBeInTheDocument();
  });

  it("refreshes availability after a failed assign and clears an unavailable bike", async () => {
    const user = userEvent.setup();
    const onRefreshAvailability = vi.fn(async () => {});
    const onAssign = vi.fn(async () => {
      throw new ApiError(422, "That bike is already on a shift.", {
        body: { message: "That bike is already on a shift." },
      });
    });
    const { rerender } = render(
      <AssignBikeDrawer
        open
        onOpenChange={() => {}}
        shift={SHIFT}
        rider={RIDER}
        bikes={BIKES}
        serviceAreas={AREAS}
        onAssign={onAssign}
        onRefreshAvailability={onRefreshAvailability}
      />,
    );

    await selectBike(user, "CF12 ABC");
    await user.click(screen.getByRole("button", { name: "Assign bike" }));

    expect(
      await screen.findByText("That bike is already on a shift."),
    ).toBeInTheDocument();
    await waitFor(() => expect(onRefreshAvailability).toHaveBeenCalledTimes(1));

    rerender(
      <AssignBikeDrawer
        open
        onOpenChange={() => {}}
        shift={SHIFT}
        rider={RIDER}
        bikes={BIKES.filter((bike) => bike.id !== "bk1")}
        serviceAreas={AREAS}
        onAssign={onAssign}
        onRefreshAvailability={onRefreshAvailability}
      />,
    );

    expect(
      await screen.findByText(/CF12 ABC is no longer available/i),
    ).toBeInTheDocument();
    expect(screen.queryByDisplayValue("CF12 ABC")).not.toBeInTheDocument();
  });

  it("offers discard protection for Cancel after edits", async () => {
    const user = userEvent.setup();
    const { onOpenChange } = renderDrawer();

    await selectBike(user, "CF12 ABC");
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(screen.getByText("You have unsaved changes")).toBeInTheDocument();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);

    await user.click(screen.getByRole("button", { name: "Continue editing" }));
    expect(screen.getByDisplayValue("CF12 ABC")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await user.click(screen.getByRole("button", { name: "Discard changes" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("closes an untouched drawer immediately", async () => {
    const user = userEvent.setup();
    const { onOpenChange } = renderDrawer();

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("resets the form when closed and reopened", async () => {
    const user = userEvent.setup();
    const props = {
      onOpenChange: () => {},
      shift: SHIFT,
      rider: RIDER,
      bikes: BIKES,
      serviceAreas: AREAS,
      onAssign: async () => {},
    };
    const { rerender } = render(<AssignBikeDrawer open {...props} />);

    await selectBike(user, "CF12 ABC");
    expect(screen.getByLabelText("Start mileage (miles)")).toHaveValue("15234");

    rerender(<AssignBikeDrawer open={false} {...props} />);
    rerender(<AssignBikeDrawer open {...props} />);

    expect(
      screen.queryByLabelText("Start mileage (miles)"),
    ).not.toBeInTheDocument();
  });

  it("does not assign when Enter is pressed in an ordinary input", async () => {
    const user = userEvent.setup();
    const { onAssign } = renderDrawer();

    await selectBike(user, "CF12 ABC");
    await user.click(screen.getByLabelText("Start mileage (miles)"));
    await user.keyboard("{Enter}");

    expect(onAssign).not.toHaveBeenCalled();
  });
});
