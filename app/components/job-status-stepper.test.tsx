import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { JobStatusStepper } from "./job-status-stepper";

describe("JobStatusStepper", () => {
  it("marks Created as the current step for a new job", () => {
    render(<JobStatusStepper job={{ status: "New" }} />);

    expect(screen.getByText("Created")).toHaveAttribute("aria-current", "step");
  });

  it("marks Assigned as the current step for an allocated job", () => {
    render(<JobStatusStepper job={{ status: "Allocated" }} />);

    expect(screen.getByLabelText("Job progress")).toBeInTheDocument();
    expect(screen.getByText("Assigned")).toHaveAttribute(
      "aria-current",
      "step",
    );
    expect(screen.getByText("Created")).not.toHaveAttribute("aria-current");
  });

  it("is not exposed as tabs or links", () => {
    render(<JobStatusStepper job={{ status: "New" }} />);

    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("hides progress for cancelled jobs", () => {
    const { container } = render(
      <JobStatusStepper job={{ status: "Cancelled" }} />,
    );

    expect(container).toBeEmptyDOMElement();
  });
});
