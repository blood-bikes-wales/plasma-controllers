import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "~/lib/api-client";
import { fetchBloodBikeGroups } from "~/lib/blood-bike-groups";
import { fetchJobContents } from "~/lib/job-contents";
import type { CreateJobPayload, DeliveryJob, PlaceLocation } from "~/lib/jobs";
import { MapPickerContext } from "~/lib/map-picker";
import type { PlacesLookup } from "~/lib/places";
import type { PostcodeAreaMatch } from "~/lib/postcode-areas";
import {
  clearSavedLocations,
  recentLocations,
  SAVED_LOCATIONS_KEY,
} from "~/lib/saved-locations";
import { fetchVolunteers } from "~/lib/shifts";
import { mockJobContents } from "../../tests/job-content-fixtures";
import { stubMapPicker } from "../../tests/map-picker-fixtures";
import { mockServiceAreas } from "../../tests/service-area-fixtures";
import { NewJobForm } from "./new-job-form";

vi.mock("~/lib/job-contents", async (importOriginal) => ({
  ...(await importOriginal<typeof import("~/lib/job-contents")>()),
  fetchJobContents: vi.fn(),
}));

vi.mock("~/lib/blood-bike-groups", async (importOriginal) => ({
  ...(await importOriginal<typeof import("~/lib/blood-bike-groups")>()),
  fetchBloodBikeGroups: vi.fn().mockResolvedValue([]),
}));

vi.mock("~/lib/shifts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("~/lib/shifts")>()),
  fetchVolunteers: vi
    .fn()
    .mockResolvedValue([{ id: "200002", name: "Sam Rees", areas: ["E"] }]),
}));

const mockBloodBikeGroups = [
  { id: "group-1", name: "Freewheelers" },
  { id: "group-2", name: "Northumbria" },
];

const COLLECTION: PlaceLocation = {
  placeId: "ChIJ-collection",
  address: "Royal Glamorgan Hospital, Llantrisant",
  latitude: 51.568,
  longitude: -3.391,
};

const DELIVERY: PlaceLocation = {
  placeId: "ChIJ-delivery",
  address: "University Hospital of Wales, Cardiff",
  latitude: 51.506,
  longitude: -3.191,
};

const CREATED_JOB: DeliveryJob = {
  id: "job-1",
  reference: "JB-0001",
  status: "new",
  sender: {
    name: "Dr. Smith",
    phone: "029 2074 7747",
    organisation: "Royal Glamorgan Hospital",
  },
  collection: COLLECTION,
  delivery: DELIVERY,
  contents: "Blood samples",
  serviceAreas: ["E"],
  createdAt: "2026-08-29T20:00:00.000000Z",
};

function stubLookup(): PlacesLookup {
  return {
    suggest: async (query: string) => {
      const haystacks = [
        { placeId: COLLECTION.placeId, description: COLLECTION.address },
        { placeId: DELIVERY.placeId, description: DELIVERY.address },
      ];
      return haystacks.filter((item) =>
        item.description.toLowerCase().includes(query.toLowerCase()),
      );
    },
    details: async (placeId: string) => {
      if (placeId === COLLECTION.placeId) {
        return COLLECTION;
      }
      return DELIVERY;
    },
  };
}

async function chooseContents(
  user: ReturnType<typeof userEvent.setup>,
  name: string,
) {
  await user.type(screen.getByLabelText("Contents"), name.slice(0, 4));
  await user.click(await screen.findByRole("option", { name }));
}

function expectErrorText(message: string | RegExp) {
  expect(screen.getAllByText(message).length).toBeGreaterThanOrEqual(1);
}

async function revealEstimates(user: ReturnType<typeof userEvent.setup>) {
  for (const name of [
    "Add an estimated collection time (optional)",
    "Add an estimated delivery time (optional)",
  ]) {
    const toggle = screen.getByRole("button", { name });
    if (toggle.getAttribute("aria-expanded") !== "true") {
      await user.click(toggle);
    }
  }
}

async function revealServiceAreas(user: ReturnType<typeof userEvent.setup>) {
  const toggle = screen.getByRole("button", { name: "Change service areas" });
  if (toggle.getAttribute("aria-expanded") !== "true") {
    await user.click(toggle);
  }
}

async function fillRequiredFields(user: ReturnType<typeof userEvent.setup>) {
  await user.type(
    screen.getByLabelText(/Caller's name|Caller name/),
    "Dr. Smith",
  );
  await user.type(screen.getByLabelText("Contact number"), "029 2074 7747");
  await user.type(
    screen.getByLabelText(/organisation/i),
    "Royal Glamorgan Hospital",
  );

  await user.type(screen.getByLabelText("Collect from"), "Royal");
  await user.click(
    await screen.findByRole("option", { name: COLLECTION.address }),
  );
  await screen.findByDisplayValue(COLLECTION.address);

  await user.type(screen.getByLabelText("Deliver to"), "University");
  await user.click(
    await screen.findByRole("option", { name: DELIVERY.address }),
  );
  await screen.findByDisplayValue(DELIVERY.address);

  await chooseContents(user, "Blood samples");
  await revealServiceAreas(user);
  await user.click(screen.getByRole("checkbox", { name: "East" }));
}

afterEach(() => {
  clearSavedLocations();
});

describe("NewJobForm", () => {
  it("renders the intake form", async () => {
    const user = userEvent.setup();
    render(
      <NewJobForm
        serviceAreas={mockServiceAreas}
        jobContents={mockJobContents}
        onCancel={() => {}}
        placesLookup={stubLookup()}
      />,
    );

    expect(
      screen.getByRole("heading", { name: "New job", level: 1 }),
    ).toBeInTheDocument();
    expect(
      screen.getByLabelText(/Caller's name|Caller name/),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Contact number")).toBeInTheDocument();
    expect(screen.getByLabelText(/organisation/i)).toBeInTheDocument();
    expect(screen.getByLabelText("Collect from")).toBeInTheDocument();
    expect(screen.getByLabelText("Deliver to")).toBeInTheDocument();
    expect(screen.getByLabelText("Contents")).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: "Change service areas" }),
    );
    expect(screen.getByRole("checkbox", { name: "East" })).toBeInTheDocument();
    expect(
      screen.getByRole("checkbox", { name: "North West" }),
    ).toBeInTheDocument();
  });

  it("renders footer actions", () => {
    render(
      <NewJobForm
        serviceAreas={mockServiceAreas}
        jobContents={mockJobContents}
        onCancel={() => {}}
        placesLookup={stubLookup()}
      />,
    );

    expect(
      screen.getByRole("button", { name: "Create job" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();
  });

  it("calls onCancel when cancel is clicked", async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();

    render(
      <NewJobForm
        serviceAreas={mockServiceAreas}
        jobContents={mockJobContents}
        onCancel={onCancel}
        placesLookup={stubLookup()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(onCancel).toHaveBeenCalled();
  });

  it("blocks creating and shows inline errors when required fields are empty", async () => {
    const user = userEvent.setup();
    const createJob = vi.fn();

    render(
      <NewJobForm
        serviceAreas={mockServiceAreas}
        jobContents={mockJobContents}
        onCancel={() => {}}
        placesLookup={stubLookup()}
        createJob={createJob}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Create job" }));

    expect(createJob).not.toHaveBeenCalled();
    expectErrorText("Enter the caller's name");
    expectErrorText("Enter a contact number");
    expectErrorText("Choose a collection location from the place search");
    expectErrorText("Choose a delivery location from the place search");
    expectErrorText("Choose the contents");
    expectErrorText("Choose at least one service area");
    expect(screen.getByLabelText(/Caller's name|Caller name/)).toHaveAttribute(
      "aria-invalid",
      "true",
    );
  });

  it("shows the UK phone message and blocks submit on an invalid number", async () => {
    const user = userEvent.setup();
    const createJob = vi.fn();

    render(
      <NewJobForm
        serviceAreas={mockServiceAreas}
        jobContents={mockJobContents}
        onCancel={() => {}}
        placesLookup={stubLookup()}
        createJob={createJob}
      />,
    );

    await fillRequiredFields(user);
    const phone = screen.getByLabelText("Contact number");
    await user.clear(phone);
    await user.type(phone, "abc");
    await user.click(screen.getByRole("button", { name: "Create job" }));

    expect(createJob).not.toHaveBeenCalled();
    expectErrorText("Enter a valid UK phone number, for example 029 2074 7747");
    expect(phone).toHaveAttribute("aria-invalid", "true");
  });

  it("shows an 11-digit mobile with a space", async () => {
    const user = userEvent.setup();

    render(
      <NewJobForm
        serviceAreas={mockServiceAreas}
        jobContents={mockJobContents}
        bloodBikeGroups={mockBloodBikeGroups}
        onCancel={() => {}}
        placesLookup={stubLookup()}
      />,
    );

    await user.type(screen.getByLabelText("Contact number"), "07700900101");
    expect(screen.getByLabelText("Contact number")).toHaveValue("07700 900101");
  });

  it("shows an 11-digit landline with spaces", async () => {
    const user = userEvent.setup();

    render(
      <NewJobForm
        serviceAreas={mockServiceAreas}
        jobContents={mockJobContents}
        bloodBikeGroups={mockBloodBikeGroups}
        onCancel={() => {}}
        placesLookup={stubLookup()}
      />,
    );

    await user.type(screen.getByLabelText("Contact number"), "02920747747");
    expect(screen.getByLabelText("Contact number")).toHaveValue(
      "029 2074 7747",
    );
  });

  it("clears a field's error as soon as it is edited", async () => {
    const user = userEvent.setup();

    render(
      <NewJobForm
        serviceAreas={mockServiceAreas}
        jobContents={mockJobContents}
        onCancel={() => {}}
        placesLookup={stubLookup()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Create job" }));
    expectErrorText("Enter the caller's name");
    // Create moves focus to the error summary on the next frame. Wait for
    // that before typing, or the keystrokes land on the summary.
    await new Promise((resolve) => {
      requestAnimationFrame(() => resolve(undefined));
    });

    await user.type(
      screen.getByLabelText(/Caller's name|Caller name/),
      "Dr. Smith",
    );

    expect(screen.queryAllByText("Enter the caller's name")).toHaveLength(0);
  });

  it("creates a job and records the chosen locations", async () => {
    const user = userEvent.setup();
    const onCreated = vi.fn();
    const createJob = vi.fn(async (_payload: CreateJobPayload) => CREATED_JOB);

    render(
      <NewJobForm
        serviceAreas={mockServiceAreas}
        jobContents={mockJobContents}
        bloodBikeGroups={mockBloodBikeGroups}
        onCancel={() => {}}
        onCreated={onCreated}
        placesLookup={stubLookup()}
        createJob={createJob}
      />,
    );

    await fillRequiredFields(user);
    await user.click(screen.getByRole("button", { name: "Create job" }));

    await waitFor(() => {
      expect(createJob).toHaveBeenCalledWith({
        jobType: "standard",
        sender: {
          name: "Dr. Smith",
          phone: "02920747747",
          organisation: "Royal Glamorgan Hospital",
        },
        collection: COLLECTION,
        delivery: DELIVERY,
        contents: "Blood samples",
        serviceAreas: ["E"],
      });
    });
    expect(onCreated).toHaveBeenCalledWith(CREATED_JOB);
    expect(recentLocations()).toHaveLength(2);
    expect(recentLocations()).toEqual(
      expect.arrayContaining([COLLECTION, DELIVERY]),
    );
  });

  it("sends optional blood bike group handoffs on collection and delivery", async () => {
    const user = userEvent.setup();
    const createJob = vi.fn(async (_payload: CreateJobPayload) => CREATED_JOB);

    render(
      <NewJobForm
        serviceAreas={mockServiceAreas}
        jobContents={mockJobContents}
        bloodBikeGroups={mockBloodBikeGroups}
        onCancel={() => {}}
        placesLookup={stubLookup()}
        createJob={createJob}
      />,
    );

    await fillRequiredFields(user);

    const collectionGroupFields = screen.getAllByLabelText(
      "Blood bike group (optional)",
    );
    await user.click(collectionGroupFields[0]);
    await user.click(
      await screen.findByRole("option", { name: "Freewheelers" }),
    );
    await user.click(collectionGroupFields[1]);
    await user.click(
      await screen.findByRole("option", { name: "Northumbria" }),
    );

    await user.click(screen.getByRole("button", { name: "Create job" }));

    await waitFor(() => {
      expect(createJob).toHaveBeenCalledTimes(1);
    });
    const [payload] = createJob.mock.calls[0];
    expect(payload.collection).toEqual({
      ...COLLECTION,
      bloodBikeGroupId: "group-1",
    });
    expect(payload.delivery).toEqual({
      ...DELIVERY,
      bloodBikeGroupId: "group-2",
    });
  });

  it("requires a description when contents is Other and omits it otherwise", async () => {
    const user = userEvent.setup();
    const createJob = vi.fn(async (_payload: CreateJobPayload) => CREATED_JOB);
    const contents = [
      ...mockJobContents,
      { id: "content-other", name: "Other" },
    ];

    render(
      <NewJobForm
        serviceAreas={mockServiceAreas}
        jobContents={contents}
        bloodBikeGroups={mockBloodBikeGroups}
        onCancel={() => {}}
        placesLookup={stubLookup()}
        createJob={createJob}
      />,
    );

    await fillRequiredFields(user);
    const contentsInput = screen.getByLabelText("Contents");
    await user.click(
      within(contentsInput.parentElement as HTMLElement).getByRole("button", {
        name: "Change",
      }),
    );
    await chooseContents(user, "Other");
    await user.click(screen.getByRole("button", { name: "Create job" }));
    expectErrorText("Describe the other contents");
    expect(createJob).not.toHaveBeenCalled();

    await user.type(
      screen.getByLabelText("Describe the contents"),
      "Unlabelled box",
    );
    await user.click(screen.getByRole("button", { name: "Create job" }));

    await waitFor(() => {
      expect(createJob).toHaveBeenCalledTimes(1);
    });
    expect(createJob.mock.calls[0][0].otherContents).toBe("Unlabelled box");
    expect(createJob.mock.calls[0][0].contents).toBe("Other");
  });

  it("sends a future collection and an optional planned rider", async () => {
    const user = userEvent.setup();
    const createJob = vi.fn(async (_payload: CreateJobPayload) => CREATED_JOB);

    render(
      <NewJobForm
        serviceAreas={mockServiceAreas}
        jobContents={mockJobContents}
        bloodBikeGroups={mockBloodBikeGroups}
        onCancel={() => {}}
        placesLookup={stubLookup()}
        createJob={createJob}
      />,
    );

    await fillRequiredFields(user);
    fireEvent.change(screen.getByLabelText("Collection date"), {
      target: { value: "2099-01-15" },
    });
    fireEvent.change(await screen.findByLabelText("Collection time"), {
      target: { value: "09:30" },
    });
    await user.click(screen.getByLabelText("Assigned rider (optional)"));
    await user.click(await screen.findByRole("option", { name: "Sam Rees" }));
    await user.click(screen.getByRole("button", { name: "Create job" }));

    await waitFor(() => {
      expect(createJob).toHaveBeenCalledTimes(1);
    });
    const [payload] = createJob.mock.calls[0];
    expect(payload.plannedRiderId).toBe("200002");
    expect(payload.scheduledCollectionAt).toBe(
      new Date(2099, 0, 15, 9, 30).toISOString(),
    );
    expect(fetchVolunteers).toHaveBeenCalled();
  });

  it("does not ask for or send a rider, shift or allocation when creating a job", async () => {
    const user = userEvent.setup();
    const onCreated = vi.fn();
    const createJob = vi.fn(async (_payload: CreateJobPayload) => CREATED_JOB);

    render(
      <NewJobForm
        serviceAreas={mockServiceAreas}
        jobContents={mockJobContents}
        onCancel={() => {}}
        onCreated={onCreated}
        placesLookup={stubLookup()}
        createJob={createJob}
      />,
    );

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/rider|shift/i)).toBeNull();
    expect(
      screen.queryByRole("button", { name: /assign|allocate/i }),
    ).toBeNull();

    await fillRequiredFields(user);
    await user.click(screen.getByRole("button", { name: "Create job" }));

    await waitFor(() => expect(onCreated).toHaveBeenCalledWith(CREATED_JOB));
    const payload = createJob.mock.calls[0][0] as Record<string, unknown>;
    expect(Object.keys(payload).join(" ")).not.toMatch(
      /rider|shift|allocat|assign/i,
    );
    expect(screen.queryByText("Assign rider")).not.toBeInTheDocument();
  });

  it("submits collection and delivery notes when entered", async () => {
    const user = userEvent.setup();
    const createJob = vi.fn(async (_payload: CreateJobPayload) => CREATED_JOB);

    render(
      <NewJobForm
        serviceAreas={mockServiceAreas}
        jobContents={mockJobContents}
        onCancel={() => {}}
        placesLookup={stubLookup()}
        createJob={createJob}
      />,
    );

    await fillRequiredFields(user);
    await user.type(
      screen.getByLabelText(/Collection instructions/),
      "path lab ",
    );
    await user.type(
      screen.getByLabelText(/Delivery instructions/),
      "reception outside",
    );
    await user.click(screen.getByRole("button", { name: "Create job" }));

    await waitFor(() => {
      expect(createJob).toHaveBeenCalledTimes(1);
    });
    const [payload] = createJob.mock.calls[0];
    expect(payload.collection).toEqual({ ...COLLECTION, notes: "path lab" });
    expect(payload.delivery).toEqual({
      ...DELIVERY,
      notes: "reception outside",
    });
  });

  it("labels both instruction inputs as optional", () => {
    render(
      <NewJobForm
        serviceAreas={mockServiceAreas}
        jobContents={mockJobContents}
        onCancel={() => {}}
        placesLookup={stubLookup()}
      />,
    );

    expect(
      screen.getByLabelText(/Collection instructions/),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/Delivery instructions/)).toBeInTheDocument();
  });

  it("omits notes from the payload when left blank", async () => {
    const user = userEvent.setup();
    const createJob = vi.fn(async (_payload: CreateJobPayload) => CREATED_JOB);

    render(
      <NewJobForm
        serviceAreas={mockServiceAreas}
        jobContents={mockJobContents}
        onCancel={() => {}}
        placesLookup={stubLookup()}
        createJob={createJob}
      />,
    );

    await fillRequiredFields(user);
    await user.type(screen.getByLabelText(/Collection instructions/), "   ");
    await user.click(screen.getByRole("button", { name: "Create job" }));

    await waitFor(() => {
      expect(createJob).toHaveBeenCalledTimes(1);
    });
    const [payload] = createJob.mock.calls[0];
    expect(payload.collection).not.toHaveProperty("notes");
    expect(payload.delivery).not.toHaveProperty("notes");
  });

  it("has optional estimated collection and delivery time inputs", async () => {
    const user = userEvent.setup();
    render(
      <NewJobForm
        serviceAreas={mockServiceAreas}
        jobContents={mockJobContents}
        onCancel={() => {}}
        placesLookup={stubLookup()}
      />,
    );

    await revealEstimates(user);
    expect(screen.getByLabelText(/Estimated collection time/)).toHaveAttribute(
      "type",
      "time",
    );
    expect(screen.getByLabelText(/Estimated delivery time/)).toHaveAttribute(
      "type",
      "time",
    );
  });

  it("can be submitted with both estimated times empty", async () => {
    const user = userEvent.setup();
    const createJob = vi.fn(async (_payload: CreateJobPayload) => CREATED_JOB);

    render(
      <NewJobForm
        serviceAreas={mockServiceAreas}
        jobContents={mockJobContents}
        onCancel={() => {}}
        placesLookup={stubLookup()}
        createJob={createJob}
      />,
    );

    await fillRequiredFields(user);
    await user.click(screen.getByRole("button", { name: "Create job" }));

    await waitFor(() => {
      expect(createJob).toHaveBeenCalledTimes(1);
    });
    const [payload] = createJob.mock.calls[0];
    expect(payload).not.toHaveProperty("estimatedCollectionAt");
    expect(payload).not.toHaveProperty("estimatedDeliveryAt");
  });

  it("combines a filled estimate with today and sends it as an ISO timestamp", async () => {
    const user = userEvent.setup();
    const createJob = vi.fn(async (_payload: CreateJobPayload) => CREATED_JOB);

    render(
      <NewJobForm
        serviceAreas={mockServiceAreas}
        jobContents={mockJobContents}
        onCancel={() => {}}
        placesLookup={stubLookup()}
        createJob={createJob}
      />,
    );

    await fillRequiredFields(user);
    await revealEstimates(user);
    await user.type(
      screen.getByLabelText(/Estimated collection time/),
      "09:30",
    );
    await user.click(screen.getByRole("button", { name: "Create job" }));

    await waitFor(() => {
      expect(createJob).toHaveBeenCalledTimes(1);
    });
    const [payload] = createJob.mock.calls[0];
    const expected = new Date();
    expected.setHours(9, 30, 0, 0);
    expect(payload.estimatedCollectionAt).toBe(expected.toISOString());
    expect(payload).not.toHaveProperty("estimatedDeliveryAt");
  });

  it("sends both estimates when both are filled", async () => {
    const user = userEvent.setup();
    const createJob = vi.fn(async (_payload: CreateJobPayload) => CREATED_JOB);

    render(
      <NewJobForm
        serviceAreas={mockServiceAreas}
        jobContents={mockJobContents}
        onCancel={() => {}}
        placesLookup={stubLookup()}
        createJob={createJob}
      />,
    );

    await fillRequiredFields(user);
    await revealEstimates(user);
    await user.type(
      screen.getByLabelText(/Estimated collection time/),
      "09:30",
    );
    await user.type(screen.getByLabelText(/Estimated delivery time/), "11:15");
    await user.click(screen.getByRole("button", { name: "Create job" }));

    await waitFor(() => {
      expect(createJob).toHaveBeenCalledTimes(1);
    });
    const [payload] = createJob.mock.calls[0];
    const collection = new Date();
    collection.setHours(9, 30, 0, 0);
    const delivery = new Date();
    delivery.setHours(11, 15, 0, 0);
    expect(payload.estimatedCollectionAt).toBe(collection.toISOString());
    expect(payload.estimatedDeliveryAt).toBe(delivery.toISOString());
  });

  it("shows an API error for an estimated time next to its input", async () => {
    const user = userEvent.setup();
    const createJob = vi.fn(async (_payload: CreateJobPayload) => {
      throw new ApiError(422, "Validation failed", {
        body: {
          errors: {
            estimatedDeliveryAt: ["The estimated delivery at is invalid."],
          },
        },
      });
    });

    render(
      <NewJobForm
        serviceAreas={mockServiceAreas}
        jobContents={mockJobContents}
        onCancel={() => {}}
        placesLookup={stubLookup()}
        createJob={createJob}
      />,
    );

    await fillRequiredFields(user);
    await user.click(screen.getByRole("button", { name: "Create job" }));

    expect(
      (await screen.findAllByText("The estimated delivery at is invalid."))
        .length,
    ).toBeGreaterThanOrEqual(1);
  });

  it("does not remember notes in recent or most-used places", async () => {
    const user = userEvent.setup();
    const createJob = vi.fn(
      async (_payload: CreateJobPayload): Promise<DeliveryJob> => ({
        ...CREATED_JOB,
        collection: { ...COLLECTION, notes: "path lab" },
        delivery: { ...DELIVERY, notes: "reception outside" },
      }),
    );

    render(
      <NewJobForm
        serviceAreas={mockServiceAreas}
        jobContents={mockJobContents}
        onCancel={() => {}}
        placesLookup={stubLookup()}
        createJob={createJob}
      />,
    );

    await fillRequiredFields(user);
    await user.type(
      screen.getByLabelText(/Collection instructions/),
      "path lab",
    );
    await user.click(screen.getByRole("button", { name: "Create job" }));

    await waitFor(() => {
      expect(recentLocations()).toHaveLength(2);
    });
    expect(localStorage.getItem(SAVED_LOCATIONS_KEY)).not.toContain("notes");
    expect(localStorage.getItem(SAVED_LOCATIONS_KEY)).not.toContain("path lab");
  });

  it("shows a notes length error inline and does not submit", async () => {
    const user = userEvent.setup();
    const createJob = vi.fn(async (_payload: CreateJobPayload) => CREATED_JOB);

    render(
      <NewJobForm
        serviceAreas={mockServiceAreas}
        jobContents={mockJobContents}
        onCancel={() => {}}
        placesLookup={stubLookup()}
        createJob={createJob}
      />,
    );

    await fillRequiredFields(user);
    await user.click(screen.getByLabelText(/Delivery instructions/));
    await user.paste("x".repeat(501));
    await user.click(screen.getByRole("button", { name: "Create job" }));

    expect(
      (await screen.findAllByText("Notes must be 500 characters or fewer"))
        .length,
    ).toBeGreaterThanOrEqual(1);
    expect(createJob).not.toHaveBeenCalled();
  });

  it("shows a 422 validation error inline", async () => {
    const user = userEvent.setup();
    const createJob = vi.fn(async () => {
      throw new ApiError(422, "The given data was invalid.", {
        body: {
          errors: {
            "collection.placeId": [
              "Collection location must include a Google Place ID.",
            ],
          },
        },
      });
    });

    render(
      <NewJobForm
        serviceAreas={mockServiceAreas}
        jobContents={mockJobContents}
        onCancel={() => {}}
        placesLookup={stubLookup()}
        createJob={createJob}
      />,
    );

    await fillRequiredFields(user);
    await user.click(screen.getByRole("button", { name: "Create job" }));

    await waitFor(() => {
      expectErrorText("Collection location must include a Google Place ID.");
    });
  });

  it("sends the postcode of each chosen place and remembers it", async () => {
    const user = userEvent.setup();
    const createJob = vi.fn(
      async (payload: CreateJobPayload): Promise<DeliveryJob> => ({
        ...CREATED_JOB,
        collection: { ...payload.collection, notes: null },
        delivery: { ...payload.delivery, notes: null },
      }),
    );
    const collection = { ...COLLECTION, postcode: "CF72 8XR" };
    const delivery = { ...DELIVERY, postcode: "CF14 4XW" };
    const lookup: PlacesLookup = {
      ...stubLookup(),
      details: async (placeId: string) =>
        placeId === COLLECTION.placeId ? collection : delivery,
    };

    render(
      <NewJobForm
        serviceAreas={mockServiceAreas}
        jobContents={mockJobContents}
        onCancel={() => {}}
        placesLookup={lookup}
        createJob={createJob}
        lookupPostcodeArea={async () => null}
      />,
    );

    await user.type(
      screen.getByLabelText(/Caller's name|Caller name/),
      "Dr. Smith",
    );
    await user.type(screen.getByLabelText("Contact number"), "029 2074 7747");
    await user.type(screen.getByLabelText("Collect from"), "Royal");
    await user.click(
      await screen.findByRole("option", { name: /Royal Glamorgan/ }),
    );
    await user.type(screen.getByLabelText("Deliver to"), "University");
    await user.click(
      await screen.findByRole("option", { name: /University Hospital/ }),
    );
    await screen.findByDisplayValue(`${DELIVERY.address}, CF14 4XW`);
    await chooseContents(user, "Blood samples");
    await revealServiceAreas(user);
    await user.click(screen.getByRole("checkbox", { name: "East" }));
    await user.click(screen.getByRole("button", { name: "Create job" }));

    await waitFor(() => {
      expect(createJob).toHaveBeenCalledTimes(1);
    });
    const [payload] = createJob.mock.calls[0];
    expect(payload.collection).toEqual(collection);
    expect(payload.delivery).toEqual(delivery);

    await waitFor(() => {
      expect(recentLocations()).toHaveLength(2);
    });
    expect(
      recentLocations()
        .map((place) => place.postcode)
        .sort(),
    ).toEqual(["CF14 4XW", "CF72 8XR"]);
    expect(localStorage.getItem(SAVED_LOCATIONS_KEY)).not.toContain("notes");
  });
});

describe("NewJobForm service areas from the places", () => {
  const AREAS = [...mockServiceAreas, { code: "S", name: "Swansea" }];
  const AREA_BY_OUTWARD: Record<string, PostcodeAreaMatch> = {
    SA1: { areaCode: "S", areaFullName: "Swansea" },
    SA2: { areaCode: "S", areaFullName: "Swansea" },
    CF14: { areaCode: "E", areaFullName: "East" },
    LL57: { areaCode: "NW", areaFullName: "North West" },
  };

  const SINGLETON: PlaceLocation = {
    placeId: "ChIJ-singleton",
    address: "Singleton Hospital, Swansea",
    postcode: "SA2 8QA",
    latitude: 51.62,
    longitude: -3.98,
  };
  const SWANSEA_CENTRE: PlaceLocation = {
    placeId: "ChIJ-swansea-centre",
    address: "Swansea Civic Centre",
    postcode: "SA1 3SN",
    latitude: 51.61,
    longitude: -3.94,
  };
  const UHW: PlaceLocation = {
    placeId: "ChIJ-uhw",
    address: "University Hospital of Wales, Cardiff",
    postcode: "CF14 4XW",
    latitude: 51.506,
    longitude: -3.191,
  };
  const BANGOR: PlaceLocation = {
    placeId: "ChIJ-bangor",
    address: "Ysbyty Gwynedd, Bangor",
    postcode: "LL57 2PW",
    latitude: 53.2,
    longitude: -4.12,
  };
  const UNMAPPED: PlaceLocation = {
    placeId: "ChIJ-unmapped",
    address: "Somewhere Unmapped",
    postcode: "ZZ9 9ZZ",
    latitude: 52,
    longitude: -3,
  };
  const NO_POSTCODE: PlaceLocation = {
    placeId: "ChIJ-no-postcode",
    address: "A Place Without Postcode",
    latitude: 52,
    longitude: -3,
  };
  const PLACES = [
    SINGLETON,
    SWANSEA_CENTRE,
    UHW,
    BANGOR,
    UNMAPPED,
    NO_POSTCODE,
  ];

  function placesLookup(): PlacesLookup {
    return {
      suggest: async (query: string) =>
        PLACES.filter((place) =>
          place.address.toLowerCase().includes(query.toLowerCase()),
        ).map((place) => ({
          placeId: place.placeId,
          description: place.address,
        })),
      details: async (placeId: string) => {
        const place = PLACES.find((item) => item.placeId === placeId);
        if (!place) {
          throw new Error("Unknown place");
        }
        return place;
      },
    };
  }

  /** A postcode-area lookup whose results the test releases by hand. */
  function manualAreaLookup() {
    const pending: {
      postcode: string;
      resolve: (match: PostcodeAreaMatch | null) => void;
      reject: (error: Error) => void;
    }[] = [];
    const lookup = vi.fn(
      (postcode: string) =>
        new Promise<PostcodeAreaMatch | null>((resolve, reject) => {
          pending.push({ postcode, resolve, reject });
        }),
    );
    return { lookup, pending };
  }

  function instantAreaLookup() {
    return vi.fn(async (postcode: string) => AREA_BY_OUTWARD[postcode] ?? null);
  }

  function renderDrawer(
    lookupPostcodeArea: (postcode: string) => Promise<PostcodeAreaMatch | null>,
  ) {
    const props = {
      serviceAreas: AREAS,
      jobContents: mockJobContents,
      onCancel: () => {},
      placesLookup: placesLookup(),
      lookupPostcodeArea,
    };
    const state = { open: true, key: 0 };
    function tree() {
      if (!state.open) {
        return null;
      }
      return <NewJobForm key={state.key} {...props} />;
    }
    const view = render(tree());
    return {
      ...view,
      setOpen: (open: boolean) => {
        state.open = open;
        if (open) {
          state.key += 1;
        }
        view.rerender(tree());
      },
    };
  }

  async function _revealServiceAreas(user: ReturnType<typeof userEvent.setup>) {
    const toggle = screen.queryByRole("button", {
      name: "Change service areas",
    });
    if (toggle && toggle.getAttribute("aria-expanded") !== "true") {
      await user.click(toggle);
    }
  }

  async function choosePlace(
    user: ReturnType<typeof userEvent.setup>,
    label: "Collect from" | "Deliver to",
    place: PlaceLocation,
  ) {
    await user.type(screen.getByLabelText(label), place.address.slice(0, 8));
    await user.click(
      await screen.findByRole("option", {
        name: new RegExp(place.address.slice(0, 8)),
      }),
    );
    await screen.findByDisplayValue(new RegExp(place.address.slice(0, 8)));
  }

  async function changePlace(
    user: ReturnType<typeof userEvent.setup>,
    label: "Collect from" | "Deliver to",
  ) {
    const button = screen
      .getByLabelText(label)
      .parentElement?.querySelector("button");
    if (!button) {
      throw new Error(`No change button for ${label}`);
    }
    await user.click(button);
  }

  function ensureServiceAreasVisible() {
    const toggle = screen.queryByRole("button", {
      name: "Change service areas",
    });
    if (!toggle) {
      return;
    }
    if (toggle.getAttribute("aria-expanded") === "true") {
      return;
    }
    fireEvent.click(toggle);
  }

  function box(name: string) {
    ensureServiceAreasVisible();
    return screen.getByRole("checkbox", { name });
  }

  function ticked() {
    ensureServiceAreasVisible();
    return screen
      .getAllByRole("checkbox")
      .filter((checkbox) => (checkbox as HTMLInputElement).checked)
      .map((checkbox) => checkbox.parentElement?.textContent?.trim())
      .sort();
  }

  it("ticks the area of the collection and of a delivery in another area", async () => {
    const user = userEvent.setup();
    const lookup = instantAreaLookup();
    renderDrawer(lookup);

    await choosePlace(user, "Collect from", SINGLETON);
    await waitFor(() => expect(box("Swansea")).toBeChecked());
    expect(lookup).toHaveBeenCalledWith("SA2");
    expectErrorText("Swansea selected from the collection location");
    expect(ticked()).toEqual(["Swansea"]);

    await choosePlace(user, "Deliver to", UHW);
    await waitFor(() => expect(box("East")).toBeChecked());
    expect(lookup).toHaveBeenCalledWith("CF14");
    expect(box("Swansea")).toBeChecked();
    expectErrorText("East selected from the delivery location");
  });

  it("ticks one area once when both places are in it", async () => {
    const user = userEvent.setup();
    renderDrawer(instantAreaLookup());

    await choosePlace(user, "Collect from", SINGLETON);
    await choosePlace(user, "Deliver to", SWANSEA_CENTRE);

    await screen.findAllByText(
      "Swansea selected from the collection and delivery locations",
    );
    expect(ticked()).toEqual(["Swansea"]);
  });

  it("keeps a shared area while the other place still needs it", async () => {
    const user = userEvent.setup();
    renderDrawer(instantAreaLookup());

    await choosePlace(user, "Collect from", SINGLETON);
    await choosePlace(user, "Deliver to", SWANSEA_CENTRE);
    await screen.findAllByText(/collection and delivery locations/);

    await changePlace(user, "Collect from");
    expect(box("Swansea")).toBeChecked();
    expect(
      screen.getAllByText("Swansea selected from the delivery location").length,
    ).toBeGreaterThanOrEqual(1);

    await changePlace(user, "Deliver to");
    expect(ticked()).toEqual([]);
    expect(screen.queryByText(/selected from/)).not.toBeInTheDocument();
  });

  it("swaps the automatic tick when the place changes", async () => {
    const user = userEvent.setup();
    renderDrawer(instantAreaLookup());

    await choosePlace(user, "Deliver to", UHW);
    await waitFor(() => expect(box("East")).toBeChecked());

    await changePlace(user, "Deliver to");
    expect(box("East")).not.toBeChecked();
    expect(screen.queryByText(/selected from/)).not.toBeInTheDocument();

    await choosePlace(user, "Deliver to", BANGOR);
    await waitFor(() => expect(box("North West")).toBeChecked());
    expect(ticked()).toEqual(["North West"]);
  });

  it("leaves a manual tick alone when a place changes or is cleared", async () => {
    const user = userEvent.setup();
    renderDrawer(instantAreaLookup());

    await user.click(box("North West"));
    await choosePlace(user, "Deliver to", UHW);
    await waitFor(() => expect(box("East")).toBeChecked());

    await changePlace(user, "Deliver to");
    expect(ticked()).toEqual(["North West"]);

    // The place that maps to a hand-ticked area adds nothing and removes nothing.
    await choosePlace(user, "Deliver to", BANGOR);
    await waitFor(() => expect(box("North West")).toBeChecked());
    expect(screen.queryByText(/selected from/)).not.toBeInTheDocument();
    await changePlace(user, "Deliver to");
    expect(ticked()).toEqual(["North West"]);
  });

  it("keeps an area the controller unticked when a place maps to it again", async () => {
    const user = userEvent.setup();
    renderDrawer(instantAreaLookup());

    await choosePlace(user, "Deliver to", UHW);
    await waitFor(() => expect(box("East")).toBeChecked());
    await user.click(box("East"));
    expect(ticked()).toEqual([]);
    expect(screen.queryByText(/selected from/)).not.toBeInTheDocument();

    await changePlace(user, "Deliver to");
    await choosePlace(user, "Deliver to", UHW);
    await waitFor(() => expect(box("East")).not.toBeChecked());
    expect(ticked()).toEqual([]);
  });

  it("keeps an automatic area the controller ticked by hand when the place changes", async () => {
    const user = userEvent.setup();
    renderDrawer(instantAreaLookup());

    await choosePlace(user, "Deliver to", UHW);
    await waitFor(() => expect(box("East")).toBeChecked());
    // Unticking then ticking again makes it the controller's own choice.
    await user.click(box("East"));
    await user.click(box("East"));

    await changePlace(user, "Deliver to");
    expect(box("East")).toBeChecked();
  });

  it("changes nothing when the postcode is missing or unmapped", async () => {
    const user = userEvent.setup();
    const lookup = instantAreaLookup();
    renderDrawer(lookup);

    await user.click(box("North West"));
    await choosePlace(user, "Collect from", NO_POSTCODE);
    await choosePlace(user, "Deliver to", UNMAPPED);

    await waitFor(() => expect(lookup).toHaveBeenCalledWith("ZZ9"));
    expect(lookup).toHaveBeenCalledTimes(1);
    expect(ticked()).toEqual(["North West"]);
    expect(screen.queryByText(/selected from/)).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("changes nothing and shows no error when the lookup fails", async () => {
    const user = userEvent.setup();
    const lookup = vi.fn(async () => {
      throw new Error("Network down");
    });
    renderDrawer(lookup);

    await choosePlace(user, "Collect from", SINGLETON);
    await waitFor(() => expect(lookup).toHaveBeenCalled());

    expect(ticked()).toEqual([]);
    expect(screen.queryByText(/Network down/)).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await user.click(box("Swansea"));
    expect(ticked()).toEqual(["Swansea"]);
  });

  it("still asks for a service area when none could be picked", async () => {
    const user = userEvent.setup();
    renderDrawer(instantAreaLookup());

    await choosePlace(user, "Collect from", UNMAPPED);
    await user.click(screen.getByRole("button", { name: "Create job" }));

    expect(
      (await screen.findAllByText("Choose at least one service area")).length,
    ).toBeGreaterThanOrEqual(1);
  });

  it("ignores a stale lookup that resolves after a newer one", async () => {
    const user = userEvent.setup();
    const { lookup, pending } = manualAreaLookup();
    renderDrawer(lookup);

    await choosePlace(user, "Collect from", SINGLETON);
    await waitFor(() => expect(pending).toHaveLength(1));
    await changePlace(user, "Collect from");
    await choosePlace(user, "Collect from", BANGOR);
    await waitFor(() => expect(pending).toHaveLength(2));

    // The newer lookup (Bangor) answers first, the older one (Singleton) late.
    pending[1].resolve(AREA_BY_OUTWARD.LL57);
    await waitFor(() => expect(box("North West")).toBeChecked());
    pending[0].resolve(AREA_BY_OUTWARD.SA2);
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(ticked()).toEqual(["North West"]);
    expectErrorText("North West selected from the collection location");
  });

  it("ignores a lookup that resolves after the place was cleared", async () => {
    const user = userEvent.setup();
    const { lookup, pending } = manualAreaLookup();
    renderDrawer(lookup);

    await choosePlace(user, "Collect from", SINGLETON);
    await waitFor(() => expect(pending).toHaveLength(1));
    await changePlace(user, "Collect from");

    pending[0].resolve(AREA_BY_OUTWARD.SA2);
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(ticked()).toEqual([]);
    expect(screen.queryByText(/selected from/)).not.toBeInTheDocument();
  });

  it("ignores a lookup that resolves after the drawer was closed and reopened", async () => {
    const user = userEvent.setup();
    const { lookup, pending } = manualAreaLookup();
    const view = renderDrawer(lookup);

    await choosePlace(user, "Collect from", SINGLETON);
    await waitFor(() => expect(pending).toHaveLength(1));
    view.setOpen(false);
    view.setOpen(true);

    pending[0].resolve(AREA_BY_OUTWARD.SA2);
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(ticked()).toEqual([]);
    expect(screen.queryByText(/selected from/)).not.toBeInTheDocument();
  });

  it("forgets manual choices and automatic ticks when the drawer is reopened", async () => {
    const user = userEvent.setup();
    const view = renderDrawer(instantAreaLookup());

    await choosePlace(user, "Collect from", SINGLETON);
    await waitFor(() => expect(box("Swansea")).toBeChecked());
    await user.click(box("Swansea"));
    view.setOpen(false);
    view.setOpen(true);

    await choosePlace(user, "Collect from", SINGLETON);
    await waitFor(() => expect(box("Swansea")).toBeChecked());
  });

  it("does not undo a tick the controller made while a lookup was in flight", async () => {
    const user = userEvent.setup();
    const { lookup, pending } = manualAreaLookup();
    renderDrawer(lookup);

    await choosePlace(user, "Collect from", SINGLETON);
    await waitFor(() => expect(pending).toHaveLength(1));
    await user.click(box("Swansea"));
    expect(box("Swansea")).toBeChecked();

    pending[0].resolve(AREA_BY_OUTWARD.SA2);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(box("Swansea")).toBeChecked();
    expect(screen.queryByText(/selected from/)).not.toBeInTheDocument();

    await changePlace(user, "Collect from");
    expect(box("Swansea")).toBeChecked();
  });

  describe("job type", () => {
    async function fillMother(
      user: ReturnType<typeof userEvent.setup>,
      { secondary = "" }: { secondary?: string } = {},
    ) {
      await user.type(screen.getByLabelText(/Mother's name/), "Megan Evans");
      await user.type(screen.getByLabelText(/Mother's phone/), "07700 900101");
      if (secondary) {
        await user.type(screen.getByLabelText(/Second phone/), secondary);
      }
    }

    function renderDrawer(createJob = vi.fn(async () => CREATED_JOB)) {
      render(
        <NewJobForm
          serviceAreas={mockServiceAreas}
          jobContents={mockJobContents}
          onCancel={() => {}}
          placesLookup={stubLookup()}
          createJob={createJob}
        />,
      );
      return createJob;
    }

    it("defaults to Standard and does not ask for litres", () => {
      renderDrawer();

      expect(
        screen.getByRole("radio", { name: /Standard job|Standard/ }),
      ).toBeChecked();
      expect(
        screen.getByRole("radio", { name: /Milk collection|Milk/ }),
      ).not.toBeChecked();
      expect(screen.queryByLabelText(/Amount of milk/)).not.toBeInTheDocument();
    });

    it("reveals amount + L/ml when Milk is chosen and hides it again for Standard", async () => {
      const user = userEvent.setup();
      renderDrawer();

      await user.click(
        screen.getByRole("radio", { name: /Milk collection|Milk/ }),
      );
      const amount = screen.getByLabelText(/Amount of milk/);
      expect(amount).toHaveAttribute("type", "number");
      expect(amount).toHaveAttribute("step", "0.001");
      expect(screen.getByRole("button", { name: "L" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      expect(screen.getByRole("button", { name: "ml" })).toHaveAttribute(
        "aria-pressed",
        "false",
      );

      await user.click(
        screen.getByRole("radio", { name: /Standard job|Standard/ }),
      );
      expect(screen.queryByLabelText(/Amount of milk/)).not.toBeInTheDocument();
    });

    it("blocks submit for a milk job until amount is filled", async () => {
      const user = userEvent.setup();
      const createJob = renderDrawer();

      await fillRequiredFields(user);
      await user.click(
        screen.getByRole("radio", { name: /Milk collection|Milk/ }),
      );
      await user.click(screen.getByRole("button", { name: "Create job" }));

      expect(
        (await screen.findAllByText("Enter how much milk")).length,
      ).toBeGreaterThanOrEqual(1);
      expect(createJob).not.toHaveBeenCalled();
    });

    it("shows the amount error even when other fields are also missing", async () => {
      const user = userEvent.setup();
      renderDrawer();

      await user.click(
        screen.getByRole("radio", { name: /Milk collection|Milk/ }),
      );
      await user.click(screen.getByRole("button", { name: "Create job" }));

      expect(
        (await screen.findAllByText("Enter the caller's name")).length,
      ).toBeGreaterThanOrEqual(1);
      expectErrorText("Enter how much milk");
    });

    it.each([
      ["0", "Enter a quantity greater than 0"],
      ["-1", "Enter a quantity greater than 0"],
      ["100.5", "Quantity must be 100000 ml (100 L) or fewer"],
      ["2.5555", "Litres can have at most 3 decimal places"],
    ])("rejects %s litres", async (value, message) => {
      const user = userEvent.setup();
      const createJob = renderDrawer();

      await fillRequiredFields(user);
      await user.click(
        screen.getByRole("radio", { name: /Milk collection|Milk/ }),
      );
      await user.type(screen.getByLabelText(/Amount of milk/), value);
      await fillMother(user);
      await user.click(screen.getByRole("button", { name: "Create job" }));

      expect(
        (await screen.findAllByText(message)).length,
      ).toBeGreaterThanOrEqual(1);
      expect(createJob).not.toHaveBeenCalled();
    });

    it("submits a milk job with litres converted to millilitres", async () => {
      const user = userEvent.setup();
      const createJob = renderDrawer();

      await fillRequiredFields(user);
      await user.click(
        screen.getByRole("radio", { name: /Milk collection|Milk/ }),
      );
      await user.type(screen.getByLabelText(/Amount of milk/), "2.5");
      await fillMother(user);
      await user.click(screen.getByRole("button", { name: "Create job" }));

      await waitFor(() => expect(createJob).toHaveBeenCalledOnce());
      expect(createJob).toHaveBeenCalledWith(
        expect.objectContaining({ jobType: "milk", milkMillilitres: 2500 }),
      );
    });

    it("still requires the mother's name and phone when a mother is involved", async () => {
      const user = userEvent.setup();
      const createJob = renderDrawer();

      await fillRequiredFields(user);
      await user.click(
        screen.getByRole("radio", { name: /Milk collection|Milk/ }),
      );
      expect(screen.getByRole("radio", { name: "Yes" })).toBeChecked();
      await user.type(screen.getByLabelText(/Amount of milk/), "2.5");
      await user.click(screen.getByRole("button", { name: "Create job" }));

      expect(
        (await screen.findAllByText("Enter the mother's name")).length,
      ).toBeGreaterThanOrEqual(1);
      expectErrorText("Enter the mother's phone number");
      expect(createJob).not.toHaveBeenCalled();
    });

    it("submits a milk job with no mother when none is involved", async () => {
      const user = userEvent.setup();
      const createJob = renderDrawer();

      await fillRequiredFields(user);
      await user.click(
        screen.getByRole("radio", { name: /Milk collection|Milk/ }),
      );
      await user.type(screen.getByLabelText(/Amount of milk/), "2.5");
      await user.click(screen.getByRole("switch", { name: "Bereavement" }));
      await user.click(screen.getByRole("radio", { name: "No" }));

      expect(screen.queryByLabelText(/Mother's name/)).not.toBeInTheDocument();
      expect(
        screen.queryByRole("switch", { name: "Bereavement" }),
      ).not.toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: "Create job" }));

      await waitFor(() => expect(createJob).toHaveBeenCalledOnce());
      const payload = createJob.mock.calls[0][0];
      expect(payload).toMatchObject({ jobType: "milk", milkMillilitres: 2500 });
      expect(payload).not.toHaveProperty("mother");
      expect(payload).not.toHaveProperty("isBereavement");
    });

    it("labels a same-day milk collection time without (optional) but still allows it blank", async () => {
      const user = userEvent.setup();
      const createJob = renderDrawer();

      await fillRequiredFields(user);
      expect(
        screen.getByLabelText("Collection time (optional)"),
      ).toBeInTheDocument();

      await user.click(
        screen.getByRole("radio", { name: /Milk collection|Milk/ }),
      );
      expect(screen.getByLabelText("Collection time")).toHaveValue("");
      expect(
        screen.queryByLabelText("Collection time (optional)"),
      ).not.toBeInTheDocument();

      await user.type(screen.getByLabelText(/Amount of milk/), "2.5");
      await fillMother(user);
      await user.click(screen.getByRole("button", { name: "Create job" }));

      await waitFor(() => expect(createJob).toHaveBeenCalledOnce());
      expect(createJob.mock.calls[0][0]).not.toHaveProperty(
        "scheduledCollectionAt",
      );
    });

    it("submits millilitres as an integer when ml is selected", async () => {
      const user = userEvent.setup();
      const createJob = renderDrawer();

      await fillRequiredFields(user);
      await user.click(
        screen.getByRole("radio", { name: /Milk collection|Milk/ }),
      );
      await user.click(screen.getByRole("button", { name: "ml" }));
      await user.type(screen.getByLabelText(/Amount of milk/), "175");
      await fillMother(user);
      await user.click(screen.getByRole("button", { name: "Create job" }));

      await waitFor(() => expect(createJob).toHaveBeenCalledOnce());
      expect(createJob).toHaveBeenCalledWith(
        expect.objectContaining({ jobType: "milk", milkMillilitres: 175 }),
      );
    });

    it("does not ask for or send a rider when creating a milk job", async () => {
      const user = userEvent.setup();
      const createJob = renderDrawer();

      await fillRequiredFields(user);
      await user.click(
        screen.getByRole("radio", { name: /Milk collection|Milk/ }),
      );
      await user.type(screen.getByLabelText(/Amount of milk/), "2.5");
      await fillMother(user);

      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(screen.queryByLabelText(/rider|shift/i)).toBeNull();
      expect(
        screen.queryByRole("button", { name: /assign|allocate/i }),
      ).toBeNull();

      await user.click(screen.getByRole("button", { name: "Create job" }));

      await waitFor(() => expect(createJob).toHaveBeenCalledOnce());
      const payload = (
        createJob.mock.calls as unknown as [CreateJobPayload][]
      )[0][0] as Record<string, unknown>;
      expect(Object.keys(payload).join(" ")).not.toMatch(
        /rider|shift|allocat|assign/i,
      );
    });

    it("does not send litres for a job switched back to Standard", async () => {
      const user = userEvent.setup();
      const createJob = renderDrawer();

      await fillRequiredFields(user);
      await user.click(
        screen.getByRole("radio", { name: /Milk collection|Milk/ }),
      );
      await user.type(screen.getByLabelText(/Amount of milk/), "3");
      await user.click(
        screen.getByRole("radio", { name: /Standard job|Standard/ }),
      );
      await chooseContents(user, "Blood samples");
      await user.click(screen.getByRole("button", { name: "Create job" }));

      await waitFor(() => expect(createJob).toHaveBeenCalledOnce());
      const payload = (
        createJob.mock.calls as unknown as [CreateJobPayload][]
      )[0][0];
      expect(payload.jobType).toBe("standard");
      expect(payload).not.toHaveProperty("milkMillilitres");
      expect(payload).not.toHaveProperty("mother");
    });

    it("does not ask for the mother's contact on a standard job", () => {
      renderDrawer();

      expect(
        screen.queryByText(/separate from the caller/i),
      ).not.toBeInTheDocument();
      expect(screen.queryByLabelText("Phone")).not.toBeInTheDocument();
      expect(screen.queryByLabelText(/Second phone/)).not.toBeInTheDocument();
    });

    it("shows the mother contact fields only once Milk is chosen", async () => {
      const user = userEvent.setup();
      renderDrawer();

      await user.click(
        screen.getByRole("radio", { name: /Milk collection|Milk/ }),
      );
      expectErrorText(/separate from the caller/i);
      expect(screen.getByLabelText(/Mother's name/)).toBeInTheDocument();
      expect(screen.getByLabelText(/Mother's phone/)).toHaveAttribute(
        "type",
        "tel",
      );
      expect(screen.getByLabelText(/Second phone/)).toHaveAttribute(
        "type",
        "tel",
      );
      expect(screen.getByLabelText(/Second phone number/)).toBeInTheDocument();

      await user.click(
        screen.getByRole("radio", { name: /Standard job|Standard/ }),
      );
      expect(
        screen.queryByText(/separate from the caller/i),
      ).not.toBeInTheDocument();
    });

    it("blocks submit for a milk job until the mother's name and phone are filled", async () => {
      const user = userEvent.setup();
      const createJob = renderDrawer();

      await fillRequiredFields(user);
      await user.click(
        screen.getByRole("radio", { name: /Milk collection|Milk/ }),
      );
      await user.type(screen.getByLabelText(/Amount of milk/), "2.5");
      await user.click(screen.getByRole("button", { name: "Create job" }));

      expect(
        (await screen.findAllByText("Enter the mother's name")).length,
      ).toBeGreaterThanOrEqual(1);
      expectErrorText("Enter the mother's phone number");
      expect(createJob).not.toHaveBeenCalled();
    });

    it("rejects an invalid mother's phone with the UK phone message", async () => {
      const user = userEvent.setup();
      const createJob = renderDrawer();

      await fillRequiredFields(user);
      await user.click(
        screen.getByRole("radio", { name: /Milk collection|Milk/ }),
      );
      await user.type(screen.getByLabelText(/Amount of milk/), "2.5");
      await user.type(screen.getByLabelText(/Mother's name/), "Megan Evans");
      await user.type(screen.getByLabelText(/Mother's phone/), "abc");
      await user.click(screen.getByRole("button", { name: "Create job" }));

      expectErrorText(
        "Enter a valid UK phone number, for example 029 2074 7747",
      );
      expect(createJob).not.toHaveBeenCalled();
    });

    it("rejects an invalid second phone only when something is typed", async () => {
      const user = userEvent.setup();
      const createJob = renderDrawer();

      await fillRequiredFields(user);
      await user.click(
        screen.getByRole("radio", { name: /Milk collection|Milk/ }),
      );
      await user.type(screen.getByLabelText(/Amount of milk/), "2.5");
      await fillMother(user, { secondary: "12345" });
      await user.click(screen.getByRole("button", { name: "Create job" }));

      expectErrorText(
        "Enter a valid UK phone number, for example 029 2074 7747",
      );
      expect(createJob).not.toHaveBeenCalled();
    });

    it("submits the mother's contact, trimmed, with both numbers", async () => {
      const user = userEvent.setup();
      const createJob = renderDrawer();

      await fillRequiredFields(user);
      await user.click(
        screen.getByRole("radio", { name: /Milk collection|Milk/ }),
      );
      await user.type(screen.getByLabelText(/Amount of milk/), "2.5");
      await fillMother(user, { secondary: "029 2018 0000" });
      await user.click(screen.getByRole("button", { name: "Create job" }));

      await waitFor(() => expect(createJob).toHaveBeenCalledOnce());
      const payload = (
        createJob.mock.calls as unknown as [CreateJobPayload][]
      )[0][0];
      expect(payload.mother).toEqual({
        name: "Megan Evans",
        phone: "07700900101",
        secondaryPhone: "02920180000",
      });
    });

    it("leaves the second phone out of the payload when blank", async () => {
      const user = userEvent.setup();
      const createJob = renderDrawer();

      await fillRequiredFields(user);
      await user.click(
        screen.getByRole("radio", { name: /Milk collection|Milk/ }),
      );
      await user.type(screen.getByLabelText(/Amount of milk/), "2.5");
      await fillMother(user);
      await user.type(screen.getByLabelText(/Second phone/), "   ");
      await user.click(screen.getByRole("button", { name: "Create job" }));

      await waitFor(() => expect(createJob).toHaveBeenCalledOnce());
      const payload = (
        createJob.mock.calls as unknown as [CreateJobPayload][]
      )[0][0];
      expect(payload.mother).toEqual({
        name: "Megan Evans",
        phone: "07700900101",
      });
    });

    it("keeps the mother's contact while switching job type", async () => {
      const user = userEvent.setup();
      renderDrawer();

      await user.click(
        screen.getByRole("radio", { name: /Milk collection|Milk/ }),
      );
      await user.type(screen.getByLabelText(/Mother's name/), "Megan Evans");
      await user.click(
        screen.getByRole("radio", { name: /Standard job|Standard/ }),
      );
      await user.click(
        screen.getByRole("radio", { name: /Milk collection|Milk/ }),
      );

      expect(screen.getByLabelText(/Mother's name/)).toHaveValue("Megan Evans");
    });

    it("shows API 422 errors on the mother's fields", async () => {
      const user = userEvent.setup();
      renderDrawer(
        vi.fn(async () => {
          throw new ApiError(422, "Invalid", {
            body: {
              errors: {
                "mother.name": ["Enter the mother's name."],
                "mother.phone": ["Enter a valid UK phone number."],
                "mother.secondaryPhone": ["Second number is not valid."],
              },
            },
          });
        }),
      );

      await fillRequiredFields(user);
      await user.click(
        screen.getByRole("radio", { name: /Milk collection|Milk/ }),
      );
      await user.type(screen.getByLabelText(/Amount of milk/), "2.5");
      await fillMother(user);
      await user.click(screen.getByRole("button", { name: "Create job" }));

      expect(
        (await screen.findAllByText("Enter the mother's name.")).length,
      ).toBeGreaterThanOrEqual(1);
      expect(
        screen.getAllByText("Enter a valid UK phone number.")[0],
      ).toBeVisible();
      expect(
        screen.getAllByText("Second number is not valid.")[0],
      ).toBeVisible();
    });

    it("shows an API 422 for milk quantity on the amount field", async () => {
      const user = userEvent.setup();
      const createJob = renderDrawer(
        vi.fn(async () => {
          throw new ApiError(422, "Invalid", {
            body: {
              errors: {
                milkMillilitres: [
                  "Quantity must be 100000 ml (100 L) or fewer.",
                ],
              },
            },
          });
        }),
      );

      await fillRequiredFields(user);
      await user.click(
        screen.getByRole("radio", { name: /Milk collection|Milk/ }),
      );
      await user.type(screen.getByLabelText(/Amount of milk/), "5");
      await fillMother(user);
      await user.click(screen.getByRole("button", { name: "Create job" }));

      expect(
        (
          await screen.findAllByText(
            "Quantity must be 100000 ml (100 L) or fewer.",
          )
        ).length,
      ).toBeGreaterThanOrEqual(1);
      expect(createJob).toHaveBeenCalledOnce();
    });

    it("shows the Bereavement switch only for Milk, off by default", async () => {
      const user = userEvent.setup();
      renderDrawer();

      expect(
        screen.queryByRole("switch", { name: "Bereavement" }),
      ).not.toBeInTheDocument();

      await user.click(
        screen.getByRole("radio", { name: /Milk collection|Milk/ }),
      );
      expect(
        screen.getByRole("switch", { name: "Bereavement" }),
      ).not.toBeChecked();

      await user.click(
        screen.getByRole("radio", { name: /Standard job|Standard/ }),
      );
      expect(
        screen.queryByRole("switch", { name: "Bereavement" }),
      ).not.toBeInTheDocument();
    });

    it("toggles Bereavement from the switch and from its label text", async () => {
      const user = userEvent.setup();
      renderDrawer();

      await user.click(
        screen.getByRole("radio", { name: /Milk collection|Milk/ }),
      );
      const bereavement = screen.getByRole("switch", { name: "Bereavement" });

      await user.click(screen.getByText("Bereavement"));
      expect(bereavement).toBeChecked();

      await user.click(screen.getByText("Bereavement"));
      expect(bereavement).not.toBeChecked();

      await user.click(bereavement);
      expect(bereavement).toBeChecked();
    });

    it("keeps Bereavement while switching job type", async () => {
      const user = userEvent.setup();
      renderDrawer();

      await user.click(
        screen.getByRole("radio", { name: /Milk collection|Milk/ }),
      );
      await user.click(screen.getByRole("switch", { name: "Bereavement" }));
      expect(screen.getByRole("switch", { name: "Bereavement" })).toBeChecked();

      await user.click(
        screen.getByRole("radio", { name: /Standard job|Standard/ }),
      );
      await user.click(
        screen.getByRole("radio", { name: /Milk collection|Milk/ }),
      );

      expect(screen.getByRole("switch", { name: "Bereavement" })).toBeChecked();
    });

    it("submits isBereavement true for a milk job when switched on", async () => {
      const user = userEvent.setup();
      const createJob = renderDrawer();

      await fillRequiredFields(user);
      await user.click(
        screen.getByRole("radio", { name: /Milk collection|Milk/ }),
      );
      await user.type(screen.getByLabelText(/Amount of milk/), "2.5");
      await fillMother(user);
      await user.click(screen.getByText("Bereavement"));
      await user.click(screen.getByRole("button", { name: "Create job" }));

      await waitFor(() => expect(createJob).toHaveBeenCalledOnce());
      expect(createJob).toHaveBeenCalledWith(
        expect.objectContaining({ jobType: "milk", isBereavement: true }),
      );
    });

    it("submits isBereavement false for a milk job by default", async () => {
      const user = userEvent.setup();
      const createJob = renderDrawer();

      await fillRequiredFields(user);
      await user.click(
        screen.getByRole("radio", { name: /Milk collection|Milk/ }),
      );
      await user.type(screen.getByLabelText(/Amount of milk/), "2.5");
      await fillMother(user);
      await user.click(screen.getByRole("button", { name: "Create job" }));

      await waitFor(() => expect(createJob).toHaveBeenCalledOnce());
      const payload = (
        createJob.mock.calls as unknown as [CreateJobPayload][]
      )[0][0];
      expect(payload.isBereavement).toBe(false);
    });

    it("shows the Bereavement switch off on a fresh form mount", async () => {
      const user = userEvent.setup();
      const props = {
        serviceAreas: mockServiceAreas,
        jobContents: mockJobContents,
        onCancel: () => {},
        placesLookup: stubLookup(),
      };
      const { unmount } = render(<NewJobForm key={1} {...props} />);

      await user.click(
        screen.getByRole("radio", { name: /Milk collection|Milk/ }),
      );
      await user.click(screen.getByRole("switch", { name: "Bereavement" }));
      expect(screen.getByRole("switch", { name: "Bereavement" })).toBeChecked();

      unmount();
      render(<NewJobForm key={2} {...props} />);

      await user.click(
        screen.getByRole("radio", { name: /Milk collection|Milk/ }),
      );
      expect(
        screen.getByRole("switch", { name: "Bereavement" }),
      ).not.toBeChecked();
    });

    it("does not send isBereavement for a job switched back to Standard", async () => {
      const user = userEvent.setup();
      const createJob = renderDrawer();

      await fillRequiredFields(user);
      await user.click(
        screen.getByRole("radio", { name: /Milk collection|Milk/ }),
      );
      await user.click(screen.getByText("Bereavement"));
      await user.click(
        screen.getByRole("radio", { name: /Standard job|Standard/ }),
      );
      await chooseContents(user, "Blood samples");
      await user.click(screen.getByRole("button", { name: "Create job" }));

      await waitFor(() => expect(createJob).toHaveBeenCalledOnce());
      const payload = (
        createJob.mock.calls as unknown as [CreateJobPayload][]
      )[0][0];
      expect(payload.jobType).toBe("standard");
      expect(payload).not.toHaveProperty("isBereavement");
    });

    it("shows an API 422 for isBereavement on the switch", async () => {
      const user = userEvent.setup();
      renderDrawer(
        vi.fn(async () => {
          throw new ApiError(422, "Invalid", {
            body: {
              errors: {
                isBereavement: [
                  "Bereavement can only be recorded for milk jobs.",
                ],
              },
            },
          });
        }),
      );

      await fillRequiredFields(user);
      await user.click(
        screen.getByRole("radio", { name: /Milk collection|Milk/ }),
      );
      await user.type(screen.getByLabelText(/Amount of milk/), "2.5");
      await fillMother(user);
      await user.click(screen.getByRole("button", { name: "Create job" }));

      expectErrorText("Bereavement can only be recorded for milk jobs.");
    });
  });
});

describe("NewJobForm contents", () => {
  afterEach(() => {
    vi.mocked(fetchJobContents).mockReset();
  });

  it("offers the managed entries in a searchable select, not a text box", async () => {
    const user = userEvent.setup();
    render(
      <NewJobForm
        serviceAreas={mockServiceAreas}
        jobContents={mockJobContents}
        onCancel={() => {}}
        placesLookup={stubLookup()}
      />,
    );

    const field = screen.getByRole("combobox", { name: "Contents" });
    await user.click(field);
    expect(
      screen.getAllByRole("option").map((option) => option.textContent),
    ).toEqual(["Blood samples", "Platelets"]);

    await user.type(field, "plate");
    expect(screen.getAllByRole("option")).toHaveLength(1);
    await user.click(screen.getByRole("option", { name: "Platelets" }));
    expect(screen.getByLabelText("Contents")).toHaveValue("Platelets");
  });

  it("hides the contents picker for a milk job, submits Milk, and clears it when switched back to Standard", async () => {
    const user = userEvent.setup();
    const createJob = vi.fn().mockResolvedValue(CREATED_JOB);
    render(
      <NewJobForm
        serviceAreas={mockServiceAreas}
        jobContents={mockJobContents}
        onCancel={() => {}}
        placesLookup={stubLookup()}
        createJob={createJob}
      />,
    );

    await user.click(
      screen.getByRole("radio", { name: /Milk collection|Milk/ }),
    );
    expect(
      screen.queryByRole("combobox", { name: "Contents" }),
    ).not.toBeInTheDocument();

    // Switching back to Standard clears Milk and shows the filtered contents picker.
    await user.click(
      screen.getByRole("radio", { name: /Standard job|Standard/ }),
    );
    const field = screen.getByRole("combobox", { name: "Contents" });
    expect(field).toHaveValue("");
    await user.click(field);
    expect(
      screen.getAllByRole("option").map((option) => option.textContent),
    ).toEqual(["Blood samples", "Platelets"]);

    // Switch back to Milk and submit — contents is automatically sent as "Milk".
    await user.click(
      screen.getByRole("radio", { name: /Milk collection|Milk/ }),
    );
    expect(
      screen.queryByRole("combobox", { name: "Contents" }),
    ).not.toBeInTheDocument();

    await user.type(
      screen.getByLabelText(/Caller's name|Caller name/),
      "Dr. Smith",
    );
    await user.type(screen.getByLabelText("Contact number"), "029 2074 7747");
    await user.type(screen.getByLabelText(/Amount of milk/), "2.5");
    await user.type(screen.getByLabelText(/Mother's name/), "Jane Doe");
    await user.type(screen.getByLabelText(/Mother's phone/), "07700 900123");
    await user.type(screen.getByLabelText("Collect from"), "Royal");
    await user.click(
      await screen.findByRole("option", { name: COLLECTION.address }),
    );
    await screen.findByDisplayValue(COLLECTION.address);
    await user.type(screen.getByLabelText("Deliver to"), "University");
    await user.click(
      await screen.findByRole("option", { name: DELIVERY.address }),
    );
    await screen.findByDisplayValue(DELIVERY.address);
    await revealServiceAreas(user);
    await user.click(screen.getByRole("checkbox", { name: "East" }));
    await user.click(screen.getByRole("button", { name: "Create job" }));

    await waitFor(() => expect(createJob).toHaveBeenCalledOnce());
    expect(createJob).toHaveBeenCalledWith(
      expect.objectContaining({ jobType: "milk", contents: "Milk" }),
    );
  });

  it("sends the chosen entry's name as the contents", async () => {
    const user = userEvent.setup();
    const createJob = vi.fn().mockResolvedValue(CREATED_JOB);
    render(
      <NewJobForm
        serviceAreas={mockServiceAreas}
        jobContents={mockJobContents}
        onCancel={() => {}}
        placesLookup={stubLookup()}
        createJob={createJob}
      />,
    );

    await user.type(
      screen.getByLabelText(/Caller's name|Caller name/),
      "Dr. Smith",
    );
    await user.type(screen.getByLabelText("Contact number"), "029 2074 7747");
    await user.type(screen.getByLabelText("Collect from"), "Royal");
    await user.click(
      await screen.findByRole("option", { name: COLLECTION.address }),
    );
    await screen.findByDisplayValue(COLLECTION.address);
    await user.type(screen.getByLabelText("Deliver to"), "University");
    await user.click(
      await screen.findByRole("option", { name: DELIVERY.address }),
    );
    await screen.findByDisplayValue(DELIVERY.address);
    await chooseContents(user, "Platelets");
    await revealServiceAreas(user);
    await user.click(screen.getByRole("checkbox", { name: "East" }));
    await user.click(screen.getByRole("button", { name: "Create job" }));

    await waitFor(() => expect(createJob).toHaveBeenCalledOnce());
    expect(createJob).toHaveBeenCalledWith(
      expect.objectContaining({ contents: "Platelets" }),
    );
  });

  it("blocks submit until contents are chosen", async () => {
    const user = userEvent.setup();
    const createJob = vi.fn();
    render(
      <NewJobForm
        serviceAreas={mockServiceAreas}
        jobContents={mockJobContents}
        onCancel={() => {}}
        placesLookup={stubLookup()}
        createJob={createJob}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Create job" }));

    expect(createJob).not.toHaveBeenCalled();
    expectErrorText("Choose the contents");
    expect(screen.getByLabelText("Contents")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
  });

  it("shows the empty message and no input when there are no contents", () => {
    render(
      <NewJobForm
        serviceAreas={mockServiceAreas}
        jobContents={[]}
        onCancel={() => {}}
        placesLookup={stubLookup()}
      />,
    );

    expectErrorText("No contents have been set up. Ask a trustee to add some.");
    expect(screen.getByLabelText("Contents")).toBeDisabled();
  });

  it("loads the list from the API when it is not passed in", async () => {
    vi.mocked(fetchJobContents).mockResolvedValue([
      { id: "content-1", name: "Blood samples" },
    ]);
    const user = userEvent.setup();
    render(
      <NewJobForm
        serviceAreas={mockServiceAreas}
        onCancel={() => {}}
        placesLookup={stubLookup()}
      />,
    );

    // No "nothing set up" flash while the list is still loading.
    expect(
      screen.queryByText(/No contents have been set up/),
    ).not.toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByLabelText("Contents")).toBeEnabled();
    });
    await user.click(screen.getByLabelText("Contents"));
    expect(
      await screen.findByRole("option", { name: "Blood samples" }),
    ).toBeInTheDocument();
    expect(fetchJobContents).toHaveBeenCalledOnce();
  });

  it("shows an error when the list cannot be loaded", async () => {
    vi.mocked(fetchJobContents).mockRejectedValue(new Error("boom"));
    render(
      <NewJobForm
        serviceAreas={mockServiceAreas}
        onCancel={() => {}}
        placesLookup={stubLookup()}
      />,
    );

    expect(
      await screen.findByText("Unable to load the contents list."),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/No contents have been set up/),
    ).not.toBeInTheDocument();
  });

  it("shows the API's message when the chosen contents are rejected", async () => {
    const user = userEvent.setup();
    const createJob = vi.fn().mockRejectedValue(
      new ApiError(422, "Choose the contents from the list.", {
        body: {
          message: "Choose the contents from the list.",
          errors: { contents: ["Choose the contents from the list."] },
        },
      }),
    );
    render(
      <NewJobForm
        serviceAreas={mockServiceAreas}
        jobContents={mockJobContents}
        onCancel={() => {}}
        placesLookup={stubLookup()}
        createJob={createJob}
      />,
    );

    await fillRequiredFields(user);
    await user.click(screen.getByRole("button", { name: "Create job" }));

    expect(
      (await screen.findAllByText("Choose the contents from the list.")).length,
    ).toBeGreaterThanOrEqual(1);
  });

  it("does not offer retired entries that a manager is sent (prop)", async () => {
    const user = userEvent.setup();
    render(
      <NewJobForm
        serviceAreas={mockServiceAreas}
        jobContents={[
          { id: "c1", name: "Blood samples", active: true, sortOrder: 1 },
          { id: "c2", name: "Retired thing", active: false, sortOrder: 2 },
        ]}
        onCancel={() => {}}
        placesLookup={stubLookup()}
      />,
    );

    await user.click(screen.getByLabelText("Contents"));
    expect(
      screen.getAllByRole("option").map((option) => option.textContent),
    ).toEqual(["Blood samples"]);
    await user.type(screen.getByLabelText("Contents"), "Retired");
    expect(screen.queryByRole("option")).not.toBeInTheDocument();
  });

  it("does not offer retired entries that a manager is sent (fetched)", async () => {
    vi.mocked(fetchJobContents).mockResolvedValue([
      { id: "c1", name: "Blood samples", active: true, sortOrder: 1 },
      { id: "c2", name: "Retired thing", active: false, sortOrder: 2 },
    ]);
    const user = userEvent.setup();
    render(
      <NewJobForm
        serviceAreas={mockServiceAreas}
        onCancel={() => {}}
        placesLookup={stubLookup()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByLabelText("Contents")).toBeEnabled();
    });
    await user.click(screen.getByLabelText("Contents"));
    expect(
      screen.getAllByRole("option").map((option) => option.textContent),
    ).toEqual(["Blood samples"]);
  });

  it("shows the empty message when every entry is retired", async () => {
    vi.mocked(fetchJobContents).mockResolvedValue([
      { id: "c1", name: "Retired thing", active: false, sortOrder: 1 },
    ]);
    render(
      <NewJobForm
        serviceAreas={mockServiceAreas}
        onCancel={() => {}}
        placesLookup={stubLookup()}
      />,
    );

    expect(
      await screen.findByText(
        "No contents have been set up. Ask a trustee to add some.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Contents")).toBeDisabled();
  });

  it("shows a Loading placeholder until the list arrives", async () => {
    let resolve: (entries: { id: string; name: string }[]) => void = () => {};
    vi.mocked(fetchJobContents).mockReturnValue(
      new Promise((done) => {
        resolve = done;
      }),
    );
    render(
      <NewJobForm
        serviceAreas={mockServiceAreas}
        bloodBikeGroups={mockBloodBikeGroups}
        onCancel={() => {}}
        placesLookup={stubLookup()}
      />,
    );

    expect(screen.getByPlaceholderText("Loading…")).toBeInTheDocument();

    resolve([{ id: "c1", name: "Blood samples" }]);
    expect(
      await screen.findByPlaceholderText("Choose the contents"),
    ).toBeInTheDocument();
  });

  it("keeps the load error visible on submit and retries without resetting the form", async () => {
    vi.mocked(fetchJobContents)
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValueOnce([{ id: "c1", name: "Blood samples" }]);
    const user = userEvent.setup();
    render(
      <NewJobForm
        serviceAreas={mockServiceAreas}
        onCancel={() => {}}
        placesLookup={stubLookup()}
      />,
    );

    expect(
      await screen.findByText("Unable to load the contents list."),
    ).toBeInTheDocument();
    await user.type(
      screen.getByLabelText(/Caller's name|Caller name/),
      "Dr. Smith",
    );
    await user.click(screen.getByRole("button", { name: "Create job" }));

    // Both messages show: the load error is not replaced by the field error.
    expectErrorText("Choose the contents");
    expectErrorText("Unable to load the contents list.");

    await user.click(screen.getByRole("button", { name: "Try again" }));

    await waitFor(() => {
      expect(screen.getByLabelText("Contents")).toBeEnabled();
    });
    expect(
      screen.queryByText("Unable to load the contents list."),
    ).not.toBeInTheDocument();
    expect(screen.getByLabelText(/Caller's name|Caller name/)).toHaveValue(
      "Dr. Smith",
    );
    expect(fetchJobContents).toHaveBeenCalledTimes(2);
  });
});

describe("NewJobForm map picker", () => {
  it("submits a map-picked place and ticks the service area from its postcode", async () => {
    const user = userEvent.setup();
    const createJob = vi.fn(async (_payload: CreateJobPayload) => CREATED_JOB);
    const lookupPostcodeArea = vi.fn(async (postcode: string) =>
      postcode === "CF10" ? { areaCode: "E", areaFullName: "East" } : null,
    );
    const stub = stubMapPicker({ zoom: 18 });

    render(
      <MapPickerContext value={stub.services}>
        <NewJobForm
          serviceAreas={mockServiceAreas}
          jobContents={mockJobContents}
          onCancel={() => {}}
          placesLookup={stubLookup()}
          createJob={createJob}
          lookupPostcodeArea={lookupPostcodeArea}
        />
      </MapPickerContext>,
    );

    await user.type(
      screen.getByLabelText(/Caller's name|Caller name/),
      "Dr. Smith",
    );
    await user.type(screen.getByLabelText("Contact number"), "029 2074 7747");
    await user.click(
      await screen.findByRole("button", {
        name: "Choose on map: Collect from",
      }),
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

    const point = { lat: 51.52085, lng: -3.19552 };
    stub.tap(point);
    stub.tap(point);
    stub.tap(point);
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: "Use this location" }),
      ).toBeEnabled();
    });
    await user.click(screen.getByRole("button", { name: "Use this location" }));
    await screen.findByDisplayValue(/Near St Mary Street, Cardiff/);
    expect(screen.getAllByText("///filled.count.soap").length).toBeGreaterThan(
      0,
    );

    await user.type(screen.getByLabelText("Deliver to"), "University");
    await user.click(
      await screen.findByRole("option", { name: DELIVERY.address }),
    );
    await screen.findByDisplayValue(DELIVERY.address);
    await chooseContents(user, "Blood samples");

    await waitFor(() => {
      expect(lookupPostcodeArea).toHaveBeenCalledWith("CF10");
    });
    await revealServiceAreas(user);
    await waitFor(() => {
      expect(screen.getByRole("checkbox", { name: "East" })).toBeChecked();
    });

    await user.click(screen.getByRole("button", { name: "Create job" }));

    await waitFor(() => {
      expect(createJob).toHaveBeenCalledTimes(1);
    });
    const [payload] = createJob.mock.calls[0];
    expect(payload.collection).toEqual(
      expect.objectContaining({
        placeId: "w3w:filled.count.soap",
        what3words: "filled.count.soap",
        postcode: "CF10 1AA",
      }),
    );
    expect(payload.serviceAreas).toEqual(["E"]);
  });
});
