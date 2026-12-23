import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { JobEdit } from "~/lib/jobs";
import { JobEditHistory } from "./job-edit-history";

const sampleEdit: JobEdit = {
  id: "edit-1",
  deliveryRequestId: "job-1",
  deliveryLegId: null,
  correctionReason: null,
  createdAt: "2026-08-29T10:30:00.000Z",
  actor: { id: "u1", name: "Alex Controller", email: "alex@example.com" },
  changes: [
    {
      field: "contents",
      previous: "Blood samples",
      next: "Medical samples",
    },
  ],
};

describe("JobEditHistory", () => {
  it("renders nothing when there are no edits", () => {
    const { container } = render(<JobEditHistory edits={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("lists who changed what", () => {
    render(<JobEditHistory edits={[sampleEdit]} />);

    expect(
      screen.getByRole("heading", { name: "Edit history" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Alex Controller/)).toBeInTheDocument();
    expect(screen.getByText(/Contents:/)).toBeInTheDocument();
    expect(
      screen.getByText(/Blood samples → Medical samples/),
    ).toBeInTheDocument();
  });

  it("labels blood bike group handoff fields", () => {
    render(
      <JobEditHistory
        edits={[
          {
            ...sampleEdit,
            changes: [
              {
                field: "collection.bloodBikeGroup",
                previous: null,
                next: { id: "g1", name: "Freewheelers" },
              },
              {
                field: "delivery.bloodBikeGroup",
                previous: { id: "g2", name: "Northumbria" },
                next: null,
              },
            ],
          },
        ]}
      />,
    );

    expect(
      screen.getByText(/Collection blood bike group:/),
    ).toBeInTheDocument();
    expect(screen.getByText(/— → Freewheelers/)).toBeInTheDocument();
    expect(screen.getByText(/Delivery blood bike group:/)).toBeInTheDocument();
    expect(screen.getByText(/Northumbria → —/)).toBeInTheDocument();
  });

  it("shows a location change as the address and what3words words", () => {
    render(
      <JobEditHistory
        edits={[
          {
            ...sampleEdit,
            changes: [
              {
                field: "collection.location",
                previous: {
                  address: "Royal Glamorgan Hospital",
                  latitude: 51.568,
                  longitude: -3.391,
                },
                next: {
                  address: "Near St Mary Street, Cardiff",
                  what3words: "filled.count.soap",
                  latitude: 51.52085,
                  longitude: -3.19552,
                },
              },
            ],
          },
        ]}
      />,
    );

    expect(
      screen.getByText(
        /Royal Glamorgan Hospital → Near St Mary Street, Cardiff \(/, //filled.count.soap\)/,
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/51\.52085/)).not.toBeInTheDocument();
    expect(screen.queryByText(/\{/)).not.toBeInTheDocument();
  });
});
