import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { RotaBadge } from "~/components/rota-badge";

describe("RotaBadge", () => {
  it("names the rota a scheduled run found the rider on", () => {
    render(
      <RotaBadge
        job={{
          scheduledRun: {
            runDate: "2026-12-14",
            scheduleName: "Cardiff samples run",
            rotaTitle: "Cardiff Run",
          },
        }}
      />,
    );

    const badge = screen.getByText("Rota: Cardiff Run");
    expect(badge).toHaveAttribute(
      "title",
      'Created automatically by the scheduled run "Cardiff samples run"',
    );
    expect(badge.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });

  it.each([
    ["absent", {}],
    ["null", { scheduledRun: null }],
    [
      "without a rota",
      {
        scheduledRun: {
          runDate: "2026-12-14",
          scheduleName: "Cardiff samples run",
          rotaTitle: "  ",
        },
      },
    ],
  ])("renders nothing when the scheduled run is %s", (_label, job) => {
    const { container } = render(<RotaBadge job={job} />);

    expect(container).toBeEmptyDOMElement();
  });
});
