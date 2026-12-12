import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { mockActiveShifts } from "../../tests/job-fixtures";
import { AllocateJobForm } from "./allocate-job-form";

function renderForm(
  props: Partial<React.ComponentProps<typeof AllocateJobForm>> = {},
) {
  const onSubmit = vi.fn(async (_shiftId: string) => {});
  const view = render(
    <AllocateJobForm
      shifts={mockActiveShifts}
      currentShiftId={null}
      currentRiderName={null}
      isSubmitting={false}
      onSubmit={onSubmit}
      {...props}
    />,
  );
  return { onSubmit, ...view };
}

describe("AllocateJobForm", () => {
  it("has an Allocate rider button", () => {
    renderForm();

    expect(
      screen.getByRole("button", { name: "Allocate rider" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Active shift rider")).toBeInTheDocument();
  });

  it("does not submit when a rider is only chosen", async () => {
    const user = userEvent.setup();
    const { onSubmit } = renderForm();

    await user.click(screen.getByLabelText("Active shift rider"));
    await user.click(await screen.findByRole("option", { name: /Sam Taylor/ }));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Active shift rider")).toHaveValue(
      "Sam Taylor · CF34 DEF",
    );
  });

  it("submits the chosen shift when Allocate rider is pressed", async () => {
    const user = userEvent.setup();
    const { onSubmit } = renderForm();

    await user.click(screen.getByLabelText("Active shift rider"));
    await user.click(await screen.findByRole("option", { name: /Sam Taylor/ }));
    await user.click(screen.getByRole("button", { name: "Allocate rider" }));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith("shift-2");
  });

  it("requires a rider before submitting", async () => {
    const user = userEvent.setup();
    const { onSubmit } = renderForm();

    await user.click(screen.getByRole("button", { name: "Allocate rider" }));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText("Select a rider on an active shift")).toBeVisible();
  });

  it("shows the error under the field and clears the choice on failure", async () => {
    const user = userEvent.setup();
    const onSubmit = vi
      .fn<(shiftId: string) => Promise<void>>()
      .mockRejectedValueOnce(new Error("Allocate only accepts a rider."))
      .mockResolvedValueOnce(undefined);
    renderForm({ onSubmit });

    await user.click(screen.getByLabelText("Active shift rider"));
    await user.click(await screen.findByRole("option", { name: /Sam Taylor/ }));
    await user.click(screen.getByRole("button", { name: "Allocate rider" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Allocate only accepts a rider.",
    );
    const field = screen.getByLabelText("Active shift rider");
    expect(field).toHaveValue("");
    expect(field).toBeEnabled();

    await user.click(field);
    await user.click(
      await screen.findByRole("option", { name: /Alex Morgan/ }),
    );
    await user.click(screen.getByRole("button", { name: "Allocate rider" }));

    expect(onSubmit).toHaveBeenCalledTimes(2);
    expect(onSubmit).toHaveBeenLastCalledWith("shift-1");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("explains when no rider is on shift and disables the button", () => {
    const { onSubmit } = renderForm({ shifts: [] });

    expect(
      screen.getByText("No riders are currently on an active shift."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Active shift rider")).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Allocate rider" }),
    ).toBeDisabled();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("is disabled while another action on the job runs", () => {
    renderForm({ isSubmitting: true });

    expect(screen.getByLabelText("Active shift rider")).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Allocate rider" }),
    ).toBeDisabled();
  });

  describe("on an Allocated job", () => {
    it("shows the current rider as the value and says who has the job", () => {
      renderForm({
        currentShiftId: "shift-1",
        currentRiderName: "Alex Morgan",
      });

      expect(screen.getByLabelText("New rider on shift")).toHaveValue(
        "Alex Morgan · CF12 ABC",
      );
      expect(screen.getByText(/Currently allocated to/).textContent).toContain(
        "Alex Morgan",
      );
    });

    it("posts the other rider when Change then Allocate rider are used", async () => {
      const user = userEvent.setup();
      const { onSubmit } = renderForm({
        currentShiftId: "shift-1",
        currentRiderName: "Alex Morgan",
      });

      await user.click(screen.getByRole("button", { name: "Change" }));
      await user.click(
        await screen.findByRole("option", { name: /Sam Taylor/ }),
      );
      expect(onSubmit).not.toHaveBeenCalled();

      await user.click(screen.getByRole("button", { name: "Allocate rider" }));

      expect(onSubmit).toHaveBeenCalledTimes(1);
      expect(onSubmit).toHaveBeenCalledWith("shift-2");
    });

    it("posts nothing when the current rider is chosen again and Allocate rider is pressed", async () => {
      const user = userEvent.setup();
      const { onSubmit } = renderForm({
        currentShiftId: "shift-1",
        currentRiderName: "Alex Morgan",
      });

      await user.click(screen.getByRole("button", { name: "Change" }));
      await user.click(
        await screen.findByRole("option", { name: /Alex Morgan/ }),
      );
      await user.click(screen.getByRole("button", { name: "Allocate rider" }));

      expect(onSubmit).not.toHaveBeenCalled();
      expect(screen.getByLabelText("New rider on shift")).toHaveValue(
        "Alex Morgan · CF12 ABC",
      );
    });

    it("puts the field back on the current rider when a change fails", async () => {
      const user = userEvent.setup();
      const onSubmit = vi
        .fn<(shiftId: string) => Promise<void>>()
        .mockRejectedValue(new Error("Nope"));
      renderForm({
        currentShiftId: "shift-1",
        currentRiderName: "Alex Morgan",
        onSubmit,
      });

      await user.click(screen.getByRole("button", { name: "Change" }));
      await user.click(
        await screen.findByRole("option", { name: /Sam Taylor/ }),
      );
      await user.click(screen.getByRole("button", { name: "Allocate rider" }));

      expect(await screen.findByRole("alert")).toHaveTextContent("Nope");
      expect(screen.getByLabelText("New rider on shift")).toHaveValue(
        "Alex Morgan · CF12 ABC",
      );
    });

    it("leaves the field empty when the current rider's shift has ended", () => {
      renderForm({
        currentShiftId: "shift-gone",
        currentRiderName: "Pat Jones",
        shifts: [mockActiveShifts[1]],
      });

      expect(screen.getByLabelText("New rider on shift")).toHaveValue("");
      expect(screen.getByText(/Currently allocated to/).textContent).toContain(
        "Pat Jones",
      );
    });

    it("follows the job when its rider changes", () => {
      const onSubmit = vi.fn(async (_shiftId: string) => {});
      const { rerender } = render(
        <AllocateJobForm
          shifts={mockActiveShifts}
          currentShiftId="shift-1"
          currentRiderName="Alex Morgan"
          isSubmitting={false}
          onSubmit={onSubmit}
        />,
      );

      rerender(
        <AllocateJobForm
          shifts={mockActiveShifts}
          currentShiftId="shift-2"
          currentRiderName="Sam Taylor"
          isSubmitting={false}
          onSubmit={onSubmit}
        />,
      );

      expect(screen.getByLabelText("New rider on shift")).toHaveValue(
        "Sam Taylor · CF34 DEF",
      );
    });
  });
});
