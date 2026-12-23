import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import type { DeliveryJob } from "~/lib/jobs";
import { mockActiveJobs } from "../../tests/job-fixtures";
import { JobLegsPanel } from "./job-legs-panel";

const [base] = mockActiveJobs;

function atToday(hours: number, minutes: number) {
  const date = new Date();
  date.setHours(hours, minutes, 0, 0);
  return date.toISOString();
}

function leg(
  legNumber: number,
  collection: string,
  delivery: string,
  plannedArrivalAt: string | null,
): DeliveryJob {
  return {
    ...base,
    id: `leg-${legNumber}`,
    reference: `JB-2000-L${legNumber}`,
    legNumber,
    parentJobId: "parent",
    collection: { ...base.collection, address: collection },
    delivery: { ...base.delivery, address: delivery },
    plannedArrivalAt,
  };
}

describe("JobLegsPanel planned arrival", () => {
  it("shows the arrival time on each handoff and not on the final hospital", () => {
    render(
      <MemoryRouter>
        <JobLegsPanel
          defaultExpanded
          legs={[
            leg(1, "Collection Hospital", "Handoff One", atToday(10, 15)),
            leg(2, "Handoff One", "Handoff Two", atToday(13, 40)),
            leg(3, "Handoff Two", "Final Hospital", null),
          ]}
        />
      </MemoryRouter>,
    );

    const first = screen.getByText("Arrives: Today, 10:15");
    const second = screen.getByText("Arrives: Today, 13:40");
    expect(screen.getAllByText(/^Arrives:/)).toHaveLength(2);

    // Each time sits directly under the handoff address it belongs to.
    expect(first.previousElementSibling).toHaveTextContent("Handoff One");
    expect(second.previousElementSibling).toHaveTextContent("Handoff Two");

    const finalAddress = screen.getByText("Final Hospital");
    expect(finalAddress.nextElementSibling).toBeNull();
    // The first collection address has no time either.
    expect(screen.getByText("Collection Hospital").nextElementSibling).toBe(
      screen.getAllByText("Handoff One")[0],
    );
  });

  describe("JobLegsPanel postcodes", () => {
    it("shows a postcode after each leg address unless the address has it", () => {
      const first = leg(1, "Collection Hospital", "Handoff One cf2 2bb", null);
      const withPostcodes: DeliveryJob = {
        ...first,
        collection: { ...first.collection, postcode: "CF1 1AA" },
        delivery: { ...first.delivery, postcode: "CF2 2BB" },
      };

      render(
        <MemoryRouter>
          <JobLegsPanel defaultExpanded legs={[withPostcodes]} />
        </MemoryRouter>,
      );

      expect(screen.getByText("Collection Hospital, CF1 1AA")).toBeVisible();
      expect(screen.getByText("Handoff One cf2 2bb")).toBeVisible();
    });
  });
});

describe("JobLegsPanel waiting for an earlier leg", () => {
  it("tells each blocked leg which leg it is waiting for and says nothing on a free leg", () => {
    const first = leg(1, "Collection Hospital", "Handoff One", null);
    const second = {
      ...leg(2, "Handoff One", "Handoff Two", null),
      waitingForLeg: 1,
    };
    const third = {
      ...leg(3, "Handoff Two", "Final Hospital", null),
      waitingForLeg: 2,
    };

    render(
      <MemoryRouter>
        <JobLegsPanel defaultExpanded legs={[first, second, third]} />
      </MemoryRouter>,
    );

    expect(
      screen.getByText("Waiting for leg 1 to be delivered"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Waiting for leg 2 to be delivered"),
    ).toBeInTheDocument();
    expect(screen.getAllByText(/^Waiting for leg/)).toHaveLength(2);
  });
});

describe("JobLegsPanel what3words", () => {
  it("links a map-picked place and leaves a Google place without words", () => {
    const mapped = {
      ...leg(
        1,
        "Near St Mary Street, Cardiff",
        "University Hospital of Wales",
        null,
      ),
      collection: {
        ...leg(
          1,
          "Near St Mary Street, Cardiff",
          "University Hospital of Wales",
          null,
        ).collection,
        placeId: "w3w:filled.count.soap",
        what3words: "filled.count.soap",
      },
    };

    render(
      <MemoryRouter>
        <JobLegsPanel defaultExpanded legs={[mapped]} />
      </MemoryRouter>,
    );

    expect(
      screen.getByRole("link", { name: "///filled.count.soap" }),
    ).toHaveAttribute("href", "https://w3w.co/filled.count.soap");
    expect(screen.queryByRole("link", { name: /Directions/i })).toBeNull();
    expect(screen.queryByText(/51\.52085/)).not.toBeInTheDocument();
  });
});
