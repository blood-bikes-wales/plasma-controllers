import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { LogonShiftDrawer, type LogonShiftInput } from "./logon-shift-drawer";

const RIDERS = [
  { id: "r1", name: "Sarah Jones", areas: ["E"] },
  { id: "r2", name: "Emma Williams", areas: ["E", "C"] },
  { id: "r3", name: "Mark Evans", areas: ["S"] },
  { id: "r4", name: "Priya Patel", areas: [] },
];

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
    area: "S",
    lastRecordedMileage: 22110,
  },
  { id: "bk4", registration: "CF78 JKL", lastRecordedMileage: 4000 },
];

const AREAS = [
  { code: "E", name: "East" },
  { code: "C", name: "Central" },
  { code: "S", name: "South" },
];

function renderDrawer(
  overrides: Partial<Parameters<typeof LogonShiftDrawer>[0]> = {},
) {
  const onLogon = vi.fn(async (_input: LogonShiftInput) => {});
  const onOpenChange = vi.fn();
  const onLoggedOn = vi.fn();

  render(
    <LogonShiftDrawer
      open
      onOpenChange={onOpenChange}
      riders={RIDERS}
      bikes={BIKES}
      serviceAreas={AREAS}
      onLogon={onLogon}
      onLoggedOn={onLoggedOn}
      {...overrides}
    />,
  );

  return { onLogon, onOpenChange, onLoggedOn };
}

async function selectOption(
  user: ReturnType<typeof userEvent.setup>,
  triggerName: string,
  optionName: string,
) {
  const field = screen.getByRole("combobox", { name: triggerName });
  await user.click(field);
  await user.clear(field);
  const query = optionName.split(/\s+/)[0] ?? optionName;
  await user.type(field, query);
  await user.click(
    await screen.findByRole("option", { name: optionName }, { timeout: 3000 }),
  );
}

async function chooseTiming(
  user: ReturnType<typeof userEvent.setup>,
  label: RegExp,
) {
  await user.click(screen.getByRole("radio", { name: label }));
}

describe("LogonShiftDrawer", () => {
  it("renders without errors or an expanded rider directory", () => {
    renderDrawer();

    expect(
      screen.getByRole("heading", { name: "Log on rider", level: 2 }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Start a rider’s shift. Assign a bike now or later."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("option")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(
      screen.queryByLabelText("Start mileage (miles)"),
    ).not.toBeInTheDocument();
  });

  it("requires an explicit timing choice and does not treat an empty bike as later", async () => {
    const user = userEvent.setup();
    const { onLogon } = renderDrawer();

    await selectOption(user, "Rider", "Sarah Jones");
    await user.click(screen.getByRole("button", { name: "Log on rider" }));

    expect(await screen.findByText("There is a problem")).toBeInTheDocument();
    expect(
      screen.getAllByText("Choose when you will assign a bike").length,
    ).toBeGreaterThan(0);
    expect(onLogon).not.toHaveBeenCalled();
  });

  it("logs on without a bike when later is chosen, omitting bike fields from the request", async () => {
    const user = userEvent.setup();
    const { onLogon, onOpenChange, onLoggedOn } = renderDrawer();

    await selectOption(user, "Rider", "Sarah Jones");
    await chooseTiming(user, /Assign a bike later/);

    expect(
      screen.getByText(/on duty with no bike assigned/i),
    ).toBeInTheDocument();
    expect(
      screen.queryByLabelText("Bike registration"),
    ).not.toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: "Log on without a bike" }),
    );

    await waitFor(() => expect(onLogon).toHaveBeenCalledTimes(1));
    expect(onLogon).toHaveBeenCalledWith({
      riderId: "r1",
      riderName: "Sarah Jones",
    });
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(onLoggedOn).toHaveBeenCalledWith({
      riderId: "r1",
      riderName: "Sarah Jones",
    });
  });

  it("requires bike and mileage for now, and submits them together", async () => {
    const user = userEvent.setup();
    const { onLogon } = renderDrawer();

    await selectOption(user, "Rider", "Sarah Jones");
    await chooseTiming(user, /Assign a bike now/);
    await user.click(screen.getByRole("button", { name: "Log on rider" }));

    expect(
      (await screen.findAllByText("Select a bike")).length,
    ).toBeGreaterThan(0);
    expect(onLogon).not.toHaveBeenCalled();

    await user.click(
      screen.getByRole("button", { name: "Show available bikes" }),
    );
    await user.click(await screen.findByRole("option", { name: "CF12 ABC" }));
    await user.click(screen.getByRole("button", { name: "Log on rider" }));

    await waitFor(() => expect(onLogon).toHaveBeenCalledTimes(1));
    expect(onLogon).toHaveBeenCalledWith({
      riderId: "r1",
      riderName: "Sarah Jones",
      bikeId: "bk1",
      bikeRegistration: "CF12 ABC",
      startMileage: 15234,
    });
  });

  it("clears a previously filled now branch when switching to later", async () => {
    const user = userEvent.setup();
    const { onLogon } = renderDrawer();

    await selectOption(user, "Rider", "Sarah Jones");
    await chooseTiming(user, /Assign a bike now/);
    await user.click(
      screen.getByRole("button", { name: "Show available bikes" }),
    );
    await user.click(await screen.findByRole("option", { name: "CF12 ABC" }));
    expect(screen.getByLabelText("Start mileage (miles)")).toHaveValue("15234");

    await chooseTiming(user, /Assign a bike later/);
    await user.click(
      screen.getByRole("button", { name: "Log on without a bike" }),
    );

    await waitFor(() => expect(onLogon).toHaveBeenCalledTimes(1));
    expect(onLogon).toHaveBeenCalledWith({
      riderId: "r1",
      riderName: "Sarah Jones",
    });
  });

  it("accepts grouped mileage and requires a variance reason when it differs", async () => {
    const user = userEvent.setup();
    const { onLogon } = renderDrawer();

    await selectOption(user, "Rider", "Sarah Jones");
    await chooseTiming(user, /Assign a bike now/);
    await user.click(
      screen.getByRole("button", { name: "Show available bikes" }),
    );
    await user.click(await screen.findByRole("option", { name: "CF12 ABC" }));

    const mileage = screen.getByLabelText("Start mileage (miles)");
    await user.clear(mileage);
    await user.type(mileage, "16,000");

    expect(
      screen.getByText(/does not match this bike.s last recorded mileage/i),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Log on rider" }));
    expect(
      (await screen.findAllByText("Enter a reason for the mileage difference"))
        .length,
    ).toBeGreaterThan(0);

    await user.type(
      screen.getByLabelText("Reason for the mileage difference"),
      "Odometer reset after a repair",
    );
    await user.click(screen.getByRole("button", { name: "Log on rider" }));

    await waitFor(() => expect(onLogon).toHaveBeenCalledTimes(1));
    expect(onLogon).toHaveBeenCalledWith(
      expect.objectContaining({
        startMileage: 16000,
        mileageVarianceReason: "Odometer reset after a repair",
      }),
    );
  });

  it("rejects a decimal mileage on submit", async () => {
    const user = userEvent.setup();
    const { onLogon } = renderDrawer();

    await selectOption(user, "Rider", "Sarah Jones");
    await chooseTiming(user, /Assign a bike now/);
    await user.click(
      screen.getByRole("button", { name: "Show available bikes" }),
    );
    await user.click(await screen.findByRole("option", { name: "CF12 ABC" }));
    const mileage = screen.getByLabelText("Start mileage (miles)");
    await user.clear(mileage);
    await user.type(mileage, "15.5");
    await user.click(screen.getByRole("button", { name: "Log on rider" }));

    expect(
      (await screen.findAllByText(/whole number of miles/i)).length,
    ).toBeGreaterThan(0);
    expect(onLogon).not.toHaveBeenCalled();
  });

  it("keeps the drawer open with the failure and blocks duplicate submits while pending", async () => {
    const user = userEvent.setup();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const onLogon = vi.fn(async () => {
      await gate;
      throw new Error("Service unavailable");
    });
    const onOpenChange = vi.fn();
    renderDrawer({ onLogon, onOpenChange });

    await selectOption(user, "Rider", "Priya Patel");
    await chooseTiming(user, /Assign a bike later/);
    await user.click(
      screen.getByRole("button", { name: "Log on without a bike" }),
    );

    expect(await screen.findByText("Logging on…")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Logging on…" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Logging on…" }));
    expect(onLogon).toHaveBeenCalledTimes(1);

    release();
    expect(await screen.findByText("Service unavailable")).toBeInTheDocument();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
    expect(screen.getByDisplayValue("Priya Patel")).toBeInTheDocument();
  });

  it("offers discard protection for Cancel after edits", async () => {
    const user = userEvent.setup();
    const { onOpenChange } = renderDrawer();

    await selectOption(user, "Rider", "Sarah Jones");
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(screen.getByText("You have unsaved changes")).toBeInTheDocument();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);

    await user.click(screen.getByRole("button", { name: "Continue editing" }));
    expect(
      screen.queryByText("You have unsaved changes"),
    ).not.toBeInTheDocument();
    expect(screen.getByDisplayValue("Sarah Jones")).toBeInTheDocument();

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

  it("shows the rider's area names and clears an incompatible bike with an explanation", async () => {
    const user = userEvent.setup();
    renderDrawer();

    await selectOption(user, "Rider", "Sarah Jones");
    expect(screen.getByText("East area")).toBeInTheDocument();

    await chooseTiming(user, /Assign a bike now/);
    await user.click(
      screen.getByRole("button", { name: "Show available bikes" }),
    );
    await user.click(await screen.findByRole("option", { name: "CF12 ABC" }));

    await user.click(screen.getByRole("button", { name: "Change rider" }));
    await selectOption(user, "Rider", "Mark Evans");

    expect(
      screen.getByText(/is not in this rider’s area, so it was cleared/i),
    ).toBeInTheDocument();
    expect(screen.queryByDisplayValue("CF12 ABC")).not.toBeInTheDocument();
  });

  it("lists only bikes in the rider's areas and never opens the full list on focus alone", async () => {
    const user = userEvent.setup();
    renderDrawer();

    await selectOption(user, "Rider", "Sarah Jones");
    await chooseTiming(user, /Assign a bike now/);

    await user.click(
      screen.getByRole("combobox", { name: "Bike registration" }),
    );
    expect(screen.queryByRole("option")).not.toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: "Show available bikes" }),
    );
    const options = await screen.findAllByRole("option");
    expect(options.map((option) => option.textContent)).toEqual(["CF12 ABC"]);
  });

  it("shows the last shift note above mileage", async () => {
    const user = userEvent.setup();
    renderDrawer({
      bikes: [
        {
          id: "bk1",
          registration: "CF12 ABC",
          area: "E",
          lastRecordedMileage: 15234,
          lastShiftNote: "Rear brake feels soft",
          lastShiftNoteAt: "2026-08-28T17:30:00.000Z",
        },
      ],
    });

    await selectOption(user, "Rider", "Sarah Jones");
    await chooseTiming(user, /Assign a bike now/);
    await user.click(
      screen.getByRole("button", { name: "Show available bikes" }),
    );
    await user.click(await screen.findByRole("option", { name: "CF12 ABC" }));

    const card = screen.getByTestId("last-shift-note");
    expect(card).toHaveTextContent("Rear brake feels soft");
    expect(
      card.compareDocumentPosition(
        screen.getByLabelText("Start mileage (miles)"),
      ) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.getByText(/Last recorded: 15,234 miles/)).toBeInTheDocument();
  });

  it("does not log on when Enter is pressed in an ordinary input", async () => {
    const user = userEvent.setup();
    const { onLogon } = renderDrawer();

    await selectOption(user, "Rider", "Sarah Jones");
    await chooseTiming(user, /Assign a bike now/);
    await user.click(
      screen.getByRole("button", { name: "Show available bikes" }),
    );
    await user.click(await screen.findByRole("option", { name: "CF12 ABC" }));

    await user.click(screen.getByLabelText("Start mileage (miles)"));
    await user.keyboard("{Enter}");

    expect(onLogon).not.toHaveBeenCalled();
  });
});
