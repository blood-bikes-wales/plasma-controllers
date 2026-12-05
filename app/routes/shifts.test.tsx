import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AuthProvider } from "~/lib/auth";
import { clearAuthToken, setAuthToken } from "~/lib/auth-token";
import { Role } from "~/lib/roles";

import { mockAuthUser } from "../../tests/auth-fixtures";
import {
  mockMikeShift,
  mockSarahBikelessShift,
  stubShiftsFetch,
} from "../../tests/shift-fixtures";
import ShiftsPage, { meta } from "./shifts";

afterEach(() => {
  clearAuthToken();
  vi.unstubAllGlobals();
});

function renderShiftsPage({
  roles = [Role.Controller],
  shifts,
}: {
  roles?: Role[];
  shifts?: Parameters<typeof stubShiftsFetch>[1];
} = {}) {
  setAuthToken("test-google-id-token");
  vi.stubGlobal("fetch", stubShiftsFetch({ ...mockAuthUser, roles }, shifts));

  const router = createMemoryRouter(
    [
      {
        path: "/shifts",
        element: (
          <AuthProvider>
            <ShiftsPage />
          </AuthProvider>
        ),
      },
    ],
    { initialEntries: ["/shifts"] },
  );

  return render(<RouterProvider router={router} />);
}

async function waitForShiftsLoaded() {
  await waitFor(() => {
    expect(screen.getByText("Mike Davies")).toBeInTheDocument();
  });
}

async function logOffMike(
  user: ReturnType<typeof userEvent.setup>,
  faults: string,
) {
  await user.click(screen.getByRole("button", { name: /Log off/ }));
  await user.type(screen.getByLabelText("End mileage (miles)"), "9950");
  if (faults) await user.type(screen.getByLabelText(/Faults/), faults);
  const dialog = await screen.findByRole("dialog");
  await user.click(within(dialog).getByRole("button", { name: /Log off/ }));
  await waitFor(() => {
    expect(screen.getByText("0 on duty")).toBeInTheDocument();
  });
}

async function selectRider(
  user: ReturnType<typeof userEvent.setup>,
  name: string,
) {
  const field = screen.getByRole("combobox", { name: "Rider" });
  await user.click(field);
  await user.type(field, name);
  await user.click(await screen.findByRole("option", { name }));
}

async function chooseBikeTiming(
  user: ReturnType<typeof userEvent.setup>,
  label: RegExp,
) {
  await user.click(screen.getByRole("radio", { name: label }));
}

async function selectAvailableBike(
  user: ReturnType<typeof userEvent.setup>,
  registration: string,
  scope: HTMLElement | Document = document,
) {
  const root = scope === document ? screen : within(scope as HTMLElement);
  await user.click(root.getByRole("button", { name: "Show available bikes" }));
  await user.click(await screen.findByRole("option", { name: registration }));
}

async function logOnSarahToBike(
  user: ReturnType<typeof userEvent.setup>,
  registration: string,
) {
  await user.click(screen.getByRole("button", { name: "Log on rider" }));
  await selectRider(user, "Sarah Jones");
  await chooseBikeTiming(user, /Assign a bike now/);
  await selectAvailableBike(user, registration);
}

describe("ShiftsPage", () => {
  it("exports page meta", () => {
    expect(meta({} as Parameters<typeof meta>[0])).toEqual([
      { title: "Shifts — Plasma Controller" },
    ]);
  });

  it("renders the page heading and the currently active shift", async () => {
    renderShiftsPage();
    await waitForShiftsLoaded();
    expect(
      screen.getByRole("heading", { name: "Shifts", level: 1 }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Log riders on and assign their bikes."),
    ).toBeInTheDocument();
    expect(screen.getByText("CF34 DEF")).toBeInTheDocument();
    expect(screen.getByText("1 on duty")).toBeInTheDocument();
    expect(screen.getByText("1 rider on duty")).toBeInTheDocument();
  });

  it("shows the shift type badge next to On duty when the shift has one", async () => {
    renderShiftsPage({
      shifts: [{ ...mockMikeShift, shiftType: "Milk" }],
    });
    await waitForShiftsLoaded();

    const badge = screen.getByText("Milk");
    expect(badge).toBeInTheDocument();
    expect(badge).toHaveTextContent("Shift type: Milk");
    expect(screen.getByText("On duty")).toBeInTheDocument();
  });

  it("shows the Three Rings roster window when the shift has one", async () => {
    renderShiftsPage({
      shifts: [
        {
          ...mockMikeShift,
          shiftType: "Milk",
          rosterStartsAt: "2026-07-24T19:00:00.000Z",
          rosterEndsAt: "2026-07-25T07:00:00.000Z",
        },
      ],
    });
    await waitForShiftsLoaded();

    expect(screen.getByText("Rostered")).toBeInTheDocument();
  });

  it("shows no shift type badge when the shift type is null, missing or blank", async () => {
    renderShiftsPage({
      shifts: [
        { ...mockMikeShift, shiftType: null },
        { ...mockSarahBikelessShift, shiftType: "  " },
      ],
    });
    await waitForShiftsLoaded();

    expect(screen.getAllByText("On duty")).toHaveLength(2);
    expect(screen.queryByText(/Shift type/)).not.toBeInTheDocument();
    expect(screen.queryByText("Rostered")).not.toBeInTheDocument();
  });

  it("lets a coordinator log on a rider with a bike and mileage", async () => {
    const user = userEvent.setup();
    renderShiftsPage();
    await waitForShiftsLoaded();

    await user.click(screen.getByRole("button", { name: "Log on rider" }));
    await selectRider(user, "Sarah Jones");
    await chooseBikeTiming(user, /Assign a bike now/);
    await selectAvailableBike(user, "CF12 ABC");

    expect(screen.getByLabelText("Start mileage (miles)")).toHaveValue("15234");

    await user.click(screen.getByRole("button", { name: "Log on rider" }));

    await waitFor(() => {
      expect(screen.getByText("2 on duty")).toBeInTheDocument();
    });
    expect(screen.getByText("Sarah Jones")).toBeInTheDocument();
    expect(
      screen.getByText("Sarah Jones is on duty with bike CF12 ABC."),
    ).toBeInTheDocument();
  });

  it("logs a rider on without a bike when later is chosen", async () => {
    const user = userEvent.setup();
    renderShiftsPage();
    await waitForShiftsLoaded();

    await user.click(screen.getByRole("button", { name: "Log on rider" }));
    await selectRider(user, "Sarah Jones");
    await chooseBikeTiming(user, /Assign a bike later/);

    await user.click(
      screen.getByRole("button", { name: "Log on without a bike" }),
    );

    await waitFor(() => {
      expect(screen.getByText("2 on duty")).toBeInTheDocument();
    });
    expect(screen.getByText("Sarah Jones")).toBeInTheDocument();
    expect(screen.getAllByText("Bike not assigned").length).toBeGreaterThan(0);
    expect(
      screen.getByRole("button", { name: /Assign bike for Sarah Jones/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Sarah Jones is on duty with no bike assigned."),
    ).toBeInTheDocument();
  });

  it("shows Assign bike only on a shift with no bike", async () => {
    renderShiftsPage({ shifts: [mockMikeShift, mockSarahBikelessShift] });
    await waitForShiftsLoaded();

    expect(
      screen.getAllByRole("button", { name: /Assign bike for/ }),
    ).toHaveLength(1);
    expect(
      screen.getByText("Assign a bike when the rider has one."),
    ).toBeInTheDocument();
    expect(screen.getByText("CF34 DEF")).toBeInTheDocument();
  });

  it("assigns a bike later, prefilling its mileage and updating the card", async () => {
    const user = userEvent.setup();
    renderShiftsPage({ shifts: [mockMikeShift, mockSarahBikelessShift] });
    await waitForShiftsLoaded();

    await user.click(
      screen.getByRole("button", { name: /Assign bike for Sarah Jones/ }),
    );

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/On duty since/)).toBeInTheDocument();

    await user.click(
      within(dialog).getByRole("button", { name: "Show available bikes" }),
    );
    const names = (await screen.findAllByRole("option")).map(
      (option) => option.textContent,
    );
    // Only bikes from Sarah's area (E) that are not already on a shift.
    expect(names).toEqual(["CF12 ABC"]);

    await user.click(await screen.findByRole("option", { name: "CF12 ABC" }));
    expect(within(dialog).getByLabelText("Start mileage (miles)")).toHaveValue(
      "15234",
    );

    await user.click(
      within(dialog).getByRole("button", { name: "Assign bike" }),
    );

    await waitFor(() => {
      expect(
        screen.queryByText("Assign a bike when the rider has one."),
      ).not.toBeInTheDocument();
    });
    expect(screen.getByText("CF12 ABC")).toBeInTheDocument();
    expect(screen.getByText(/15,234 miles/)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Assign bike for/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText("Sarah Jones is on duty with bike CF12 ABC."),
    ).toBeInTheDocument();
  });

  it("logs off a rider with no bike without asking for mileage", async () => {
    const user = userEvent.setup();
    renderShiftsPage({ shifts: [mockSarahBikelessShift] });
    await waitFor(() => {
      expect(screen.getByText("Sarah Jones")).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /Log off/ }));
    expect(
      screen.queryByLabelText("End mileage (miles)"),
    ).not.toBeInTheDocument();

    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: /Log off/ }));

    await waitFor(() => {
      expect(screen.getByText("0 on duty")).toBeInTheDocument();
    });
  });

  it("requires a reason when start mileage does not match the bike's last recorded mileage", async () => {
    const user = userEvent.setup();
    renderShiftsPage();
    await waitForShiftsLoaded();

    await user.click(screen.getByRole("button", { name: "Log on rider" }));
    await selectRider(user, "Sarah Jones");
    await chooseBikeTiming(user, /Assign a bike now/);
    await selectAvailableBike(user, "CF12 ABC");

    const mileageInput = screen.getByLabelText("Start mileage (miles)");
    await user.clear(mileageInput);
    await user.type(mileageInput, "16000");

    expect(
      screen.getByText(/does not match this bike.s last recorded mileage/i),
    ).toBeInTheDocument();

    expect(screen.getByRole("button", { name: "Log on rider" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Log on rider" }));
    expect(
      (await screen.findAllByText("Enter a reason for the mileage difference"))
        .length,
    ).toBeGreaterThan(0);

    const reason = screen.getByLabelText("Reason for the mileage difference");
    fireEvent.change(reason, {
      target: { value: "Odometer reset after a repair" },
    });
    expect(reason).toHaveValue("Odometer reset after a repair");
    await user.click(screen.getByRole("button", { name: "Log on rider" }));

    await waitFor(() => {
      expect(screen.getByText("2 on duty")).toBeInTheDocument();
    });
  });

  it("does not allow selecting a rider or bike that is already on shift", async () => {
    const user = userEvent.setup();
    renderShiftsPage();
    await waitForShiftsLoaded();

    await user.click(screen.getByRole("button", { name: "Log on rider" }));

    const riderField = screen.getByRole("combobox", { name: "Rider" });
    await user.click(riderField);
    await user.type(riderField, "Mike");
    expect(
      screen.queryByRole("option", { name: "Mike Davies" }),
    ).not.toBeInTheDocument();

    await user.clear(riderField);
    await selectRider(user, "Sarah Jones");
    await chooseBikeTiming(user, /Assign a bike now/);
    await user.click(
      screen.getByRole("button", { name: "Show available bikes" }),
    );
    expect(
      screen.queryByRole("option", { name: "CF34 DEF" }),
    ).not.toBeInTheDocument();
  });

  it("only offers bikes from the selected rider's areas", async () => {
    const user = userEvent.setup();
    renderShiftsPage();
    await waitForShiftsLoaded();

    await user.click(screen.getByRole("button", { name: "Log on rider" }));
    await selectRider(user, "Sarah Jones");
    await chooseBikeTiming(user, /Assign a bike now/);
    await user.click(
      screen.getByRole("button", { name: "Show available bikes" }),
    );
    expect(
      await screen.findByRole("option", { name: "CF12 ABC" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("option", { name: "CF56 GHI" }),
    ).not.toBeInTheDocument();
  });

  it("offers a multi-area rider the bikes from each of their areas", async () => {
    const user = userEvent.setup();
    renderShiftsPage();
    await waitForShiftsLoaded();

    await user.click(screen.getByRole("button", { name: "Log on rider" }));
    await selectRider(user, "Emma Williams");
    await chooseBikeTiming(user, /Assign a bike now/);
    await user.click(
      screen.getByRole("button", { name: "Show available bikes" }),
    );
    expect(
      await screen.findByRole("option", { name: "CF12 ABC" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("option", { name: "CF56 GHI" }),
    ).toBeInTheDocument();
  });

  it("explains that a rider with no area role cannot be given a bike", async () => {
    const user = userEvent.setup();
    renderShiftsPage();
    await waitForShiftsLoaded();

    await user.click(screen.getByRole("button", { name: "Log on rider" }));
    await selectRider(user, "Priya Patel");
    await chooseBikeTiming(user, /Assign a bike now/);

    expect(
      screen.getByRole("combobox", { name: "Bike registration" }),
    ).toBeDisabled();
    expect(
      screen.getByText(
        /This rider has no area role in Three Rings, so no bike can be assigned/,
      ),
    ).toBeInTheDocument();
  });

  it("lets a coordinator log off a rider and updates the bike mileage", async () => {
    const user = userEvent.setup();
    renderShiftsPage();
    await waitForShiftsLoaded();

    await user.click(screen.getByRole("button", { name: /Log off/ }));

    await user.type(screen.getByLabelText("End mileage (miles)"), "9950");
    await user.click(screen.getByRole("button", { name: /Log off/ }));

    await waitFor(() => {
      expect(screen.getByText("0 on duty")).toBeInTheDocument();
    });
    expect(
      screen.getByText("No riders are currently on shift."),
    ).toBeInTheDocument();
  });

  it("shows the faults left at log off when the next rider is logged on to that bike", async () => {
    const user = userEvent.setup();
    renderShiftsPage();
    await waitForShiftsLoaded();

    await logOffMike(user, "Rear brake feels soft");

    await logOnSarahToBike(user, "CF34 DEF");
    expect(screen.getByTestId("last-shift-note")).toHaveTextContent(
      "Rear brake feels soft",
    );
  });

  it("stops showing the note once the next rider logs off with no faults", async () => {
    const user = userEvent.setup();
    renderShiftsPage();
    await waitForShiftsLoaded();

    await logOffMike(user, "Rear brake feels soft");
    await logOnSarahToBike(user, "CF34 DEF");
    expect(screen.getByTestId("last-shift-note")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Log on rider" }));
    await waitFor(() => {
      expect(screen.getByText("1 on duty")).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /Log off/ }));
    await user.type(screen.getByLabelText("End mileage (miles)"), "10020");
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: /Log off/ }));
    await waitFor(() => {
      expect(screen.getByText("0 on duty")).toBeInTheDocument();
    });

    await logOnSarahToBike(user, "CF34 DEF");
    expect(screen.queryByTestId("last-shift-note")).not.toBeInTheDocument();
  });

  it("rejects an end mileage lower than the start mileage", async () => {
    const user = userEvent.setup();
    renderShiftsPage();
    await waitForShiftsLoaded();

    await user.click(screen.getByRole("button", { name: /Log off/ }));

    await user.type(screen.getByLabelText("End mileage (miles)"), "100");

    expect(
      screen.getByText(/cannot be lower than the start mileage/i),
    ).toBeInTheDocument();
    expect(
      screen.getAllByRole("button", { name: /Log off/ }).at(-1),
    ).toBeDisabled();
  });

  it("hides the management UI for read-only roles", async () => {
    renderShiftsPage({ roles: [Role.Rider] });
    await waitForShiftsLoaded();

    expect(
      screen.queryByRole("button", { name: "Log on rider" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Log off/ }),
    ).not.toBeInTheDocument();
  });

  it("filters the list locally without changing the on-duty total", async () => {
    const user = userEvent.setup();
    renderShiftsPage({ shifts: [mockMikeShift, mockSarahBikelessShift] });
    await waitForShiftsLoaded();

    expect(screen.getByText("2 on duty")).toBeInTheDocument();
    expect(screen.getByText("2 riders on duty")).toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: "1 rider has no bike assigned",
      }),
    ).toBeInTheDocument();

    await user.type(screen.getByLabelText("Search riders on duty"), "Sarah");
    expect(screen.getByText("Sarah Jones")).toBeInTheDocument();
    expect(screen.queryByText("Mike Davies")).not.toBeInTheDocument();
    expect(screen.getByText("2 on duty")).toBeInTheDocument();

    await user.clear(screen.getByLabelText("Search riders on duty"));
    await user.selectOptions(
      screen.getByLabelText("Bike assignment"),
      "assigned",
    );
    expect(screen.getByText("Mike Davies")).toBeInTheDocument();
    expect(screen.queryByText("Sarah Jones")).not.toBeInTheDocument();
    expect(screen.getByText("2 on duty")).toBeInTheDocument();
  });

  it("lets the unassigned link filter to riders without a bike", async () => {
    const user = userEvent.setup();
    renderShiftsPage({ shifts: [mockMikeShift, mockSarahBikelessShift] });
    await waitForShiftsLoaded();

    await user.click(
      screen.getByRole("button", {
        name: "1 rider has no bike assigned",
      }),
    );

    expect(screen.getByLabelText("Bike assignment")).toHaveValue("unassigned");
    expect(screen.getByText("Sarah Jones")).toBeInTheDocument();
    expect(screen.queryByText("Mike Davies")).not.toBeInTheDocument();
    expect(
      screen.getByText("Assign a bike when the rider has one."),
    ).toBeInTheDocument();
    expect(screen.getByText("2 on duty")).toBeInTheDocument();
  });

  it("shows a clearable empty state when filters match nobody", async () => {
    const user = userEvent.setup();
    renderShiftsPage({ shifts: [mockMikeShift, mockSarahBikelessShift] });
    await waitForShiftsLoaded();

    await user.type(screen.getByLabelText("Search riders on duty"), "Nobody");
    expect(
      screen.getByText("No riders match these filters."),
    ).toBeInTheDocument();
    expect(screen.getByText("2 on duty")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(screen.getByText("Mike Davies")).toBeInTheDocument();
    expect(screen.getByText("Sarah Jones")).toBeInTheDocument();
    expect(screen.getByLabelText("Search riders on duty")).toHaveValue("");
  });
});
