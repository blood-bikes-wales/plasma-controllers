import { describe, expect, it } from "vitest";

import {
  buildUpdatePayload,
  draftFromJob,
  draftIsDirty,
  draftNeedsCorrectionReason,
  jobEditPath,
  parseJobEditFocus,
  placeSubtitle,
  placeTitle,
} from "~/lib/job-edit";
import type { DeliveryJob } from "~/lib/jobs";

const baseJob: DeliveryJob = {
  id: "11111111-1111-1111-1111-111111111111",
  reference: "JB-1042",
  status: "New",
  sender: {
    name: "Dr. Patel",
    phone: "029 2074 7747",
    organisation: "UHW",
  },
  collection: {
    placeId: "ChIJ-a",
    address: "Singleton Hospital, Sketty Lane",
    postcode: "SA2 8QA",
    latitude: 51.6,
    longitude: -3.9,
    notes: "Pathology",
  },
  delivery: {
    placeId: "ChIJ-b",
    address: "Morriston Hospital, Heol Maes Eglwys",
    postcode: "SA6 6NL",
    latitude: 51.67,
    longitude: -3.92,
  },
  contents: "Blood samples",
  serviceAreas: ["E"],
  createdAt: "2026-08-29T10:00:00.000Z",
  revision: "rev-1",
  allowedActions: ["allocate", "cancel", "relay"],
};

describe("job edit helpers", () => {
  it("builds edit paths with an optional focus group", () => {
    expect(jobEditPath(baseJob.id)).toBe(`/jobs/${baseJob.id}/edit`);
    expect(jobEditPath(baseJob.id, "collection")).toBe(
      `/jobs/${baseJob.id}/edit?focus=collection`,
    );
    expect(parseJobEditFocus("delivery")).toBe("delivery");
    expect(parseJobEditFocus(null)).toBe("details");
  });

  it("treats an unchanged draft as clean", () => {
    const draft = draftFromJob(baseJob);
    expect(draftIsDirty(baseJob, draft)).toBe(false);
    expect(buildUpdatePayload(baseJob, draft).payload).toBeUndefined();
  });

  it("sends other contents only for the Other entry", () => {
    const draft = draftFromJob(baseJob);
    draft.contents = "Other";
    draft.otherContents = "Unlabelled box";

    expect(buildUpdatePayload(baseJob, draft).payload?.jobDetails).toEqual({
      contents: "Other",
      otherContents: "Unlabelled box",
    });

    const otherJob = {
      ...baseJob,
      contents: "Other",
      otherContents: "Unlabelled box",
    };
    const cleared = draftFromJob(otherJob);
    cleared.contents = "Notes";
    expect(buildUpdatePayload(otherJob, cleared).payload?.jobDetails).toEqual({
      contents: "Notes",
      otherContents: null,
    });

    const missing = draftFromJob(baseJob);
    missing.contents = "Other";
    expect(buildUpdatePayload(baseJob, missing).errors.otherContents).toMatch(
      /Describe the other contents/,
    );
  });

  it("shows a stored number with spaces and does not treat that as a change", () => {
    const stored = {
      ...baseJob,
      sender: { ...baseJob.sender, phone: "02920747747" },
      mother: {
        name: "Megan Evans",
        phone: "07700900101",
        secondaryPhone: "0800123456",
      },
      jobType: "milk" as const,
      milkMillilitres: 2500,
    };

    const draft = draftFromJob(stored);
    expect(draft.sender.phone).toBe("029 2074 7747");
    expect(draft.mother.phone).toBe("07700 900101");
    expect(draft.mother.secondaryPhone).toBe("0800 123 456");
    expect(draftIsDirty(stored, draft)).toBe(false);
  });

  it("builds a partial payload for changed fields only", () => {
    const draft = draftFromJob(baseJob);
    draft.contents = "Medical samples";
    draft.sender = { ...draft.sender, organisation: null };

    expect(draftIsDirty(baseJob, draft)).toBe(true);
    const result = buildUpdatePayload(baseJob, draft);
    expect(result.payload).toEqual({
      revision: "rev-1",
      jobDetails: {
        contents: "Medical samples",
        sender: {
          name: "Dr. Patel",
          phone: "02920747747",
          organisation: null,
        },
      },
    });
  });

  it("sends a planned rider only when the assignment changes", () => {
    const draft = draftFromJob(baseJob);
    draft.scheduledCollectionAt = "2026-12-20T09:30";
    draft.plannedRiderId = "200002";

    const result = buildUpdatePayload(baseJob, draft);
    expect(result.payload?.jobDetails?.scheduledCollectionAt).toBeTruthy();
    expect(result.payload?.plannedRiderId).toBe("200002");

    const named = {
      ...baseJob,
      plannedRider: { id: "200002", name: "Sam Rees" },
    };
    const cleared = draftFromJob(named);
    cleared.plannedRiderId = null;
    expect(buildUpdatePayload(named, cleared).payload).toEqual({
      revision: "rev-1",
      plannedRiderId: null,
    });
  });

  it("sets and clears blood bike group handoffs independently of place", () => {
    const withGroup: DeliveryJob = {
      ...baseJob,
      collection: {
        ...baseJob.collection,
        bloodBikeGroup: { id: "group-1", name: "Freewheelers" },
      },
    };
    const draft = draftFromJob(withGroup);
    expect(draft.collection.bloodBikeGroup).toEqual({
      id: "group-1",
      name: "Freewheelers",
    });
    expect(draftIsDirty(withGroup, draft)).toBe(false);

    draft.collection = {
      ...draft.collection,
      bloodBikeGroup: { id: "group-2", name: "Northumbria" },
    };
    expect(draftIsDirty(withGroup, draft)).toBe(true);
    expect(buildUpdatePayload(withGroup, draft).payload).toEqual({
      revision: "rev-1",
      collection: { bloodBikeGroupId: "group-2" },
    });

    draft.collection = { ...draft.collection, bloodBikeGroup: null };
    expect(buildUpdatePayload(withGroup, draft).payload).toEqual({
      revision: "rev-1",
      collection: { bloodBikeGroupId: null },
    });
  });

  it("requires a correction reason when a recorded value changes", () => {
    const collected: DeliveryJob = {
      ...baseJob,
      status: "Delivered",
      collectionRecord: {
        contentsConfirmed: true,
        receiptNumber: "RCP-1",
        collectedAt: "2026-08-29T11:00:00.000Z",
      },
      deliveryRecord: {
        recipient: "Dr Patel",
        noRecipient: false,
        deliveredAt: "2026-08-29T12:00:00.000Z",
      },
      allowedActions: [],
    };
    const draft = draftFromJob(collected);
    draft.collectionRecord = {
      ...draft.collectionRecord!,
      receiptNumber: "RCP-2",
    };

    expect(draftNeedsCorrectionReason(collected, draft)).toBe(true);
    expect(
      buildUpdatePayload(collected, draft).errors.correctionReason,
    ).toMatch(/Explain why/);

    draft.correctionReason = "Typo on the sheet";
    const result = buildUpdatePayload(collected, draft);
    expect(result.payload?.correctionReason).toBe("Typo on the sheet");
    expect(result.payload?.collection?.collectionRecord?.receiptNumber).toBe(
      "RCP-2",
    );
  });

  it("includes milk tag number when correcting a milk collection record", () => {
    const collected: DeliveryJob = {
      ...baseJob,
      jobType: "milk",
      milkMillilitres: 2500,
      tagNumber: "TAG-OLD",
      mother: {
        name: "Megan Evans",
        phone: "07700 900101",
        secondaryPhone: null,
      },
      status: "Collected",
      collectionRecord: {
        contentsConfirmed: true,
        receiptNumber: "RCP-1",
        collectedAt: "2026-08-29T11:00:00.000Z",
        tagNumber: "TAG-OLD",
      },
      allowedActions: ["deliver", "cancel"],
    };
    const draft = draftFromJob(collected);
    expect(draft.collectionRecord?.tagNumber).toBe("TAG-OLD");

    draft.collectionRecord = {
      ...draft.collectionRecord!,
      tagNumber: "TAG-NEW",
    };
    draft.correctionReason = "Wrong tag on the sheet";

    const result = buildUpdatePayload(collected, draft);
    expect(result.errors).toEqual({});
    expect(result.payload?.collection?.collectionRecord).toMatchObject({
      receiptNumber: "RCP-1",
      tagNumber: "TAG-NEW",
    });
  });

  describe("mother on a milk job", () => {
    const milkJob: DeliveryJob = {
      ...baseJob,
      jobType: "milk",
      contents: "Milk",
      milkMillilitres: 2500,
      isBereavement: true,
      mother: {
        name: "Megan Evans",
        phone: "07700 900101",
        secondaryPhone: null,
      },
    };

    it("starts at Yes when the job has a mother and No when it has none", () => {
      expect(draftFromJob(milkJob).motherInvolved).toBe("yes");
      const noMother = { ...milkJob, mother: null, isBereavement: false };
      const draft = draftFromJob(noMother);
      expect(draft.motherInvolved).toBe("no");
      expect(draftIsDirty(noMother, draft)).toBe(false);
    });

    it("sends mother: null when switching to No, without Bereavement", () => {
      const draft = draftFromJob(milkJob);
      draft.motherInvolved = "no";
      draft.isBereavement = false;

      expect(draftIsDirty(milkJob, draft)).toBe(true);
      const result = buildUpdatePayload(milkJob, draft);
      expect(result.errors).toEqual({});
      expect(result.payload?.jobDetails).toEqual({ mother: null });
    });

    it("still requires a name and phone when a mother is involved", () => {
      const noMother = { ...milkJob, mother: null, isBereavement: false };
      const draft = draftFromJob(noMother);
      draft.motherInvolved = "yes";

      expect(buildUpdatePayload(noMother, draft).errors.mother).toBe(
        "Enter the mother's name and telephone.",
      );

      draft.mother = {
        name: "Jane Doe",
        phone: "07700 900123",
        secondaryPhone: null,
      };
      expect(buildUpdatePayload(noMother, draft).payload?.jobDetails).toEqual({
        mother: {
          name: "Jane Doe",
          phone: "07700900123",
          secondaryPhone: null,
        },
      });
    });

    it("does not ask for a quantity on a standard job", () => {
      const draft = draftFromJob(baseJob);
      draft.milkAmount = "";
      expect(
        buildUpdatePayload(baseJob, draft).errors.milkAmount,
      ).toBeUndefined();
    });
  });

  it("keeps a map-picked what3words address on the draft", () => {
    const job = {
      ...baseJob,
      collection: {
        ...baseJob.collection,
        placeId: "w3w:filled.count.soap",
        what3words: "filled.count.soap",
      },
    };

    expect(draftFromJob(job).collection.what3words).toBe("filled.count.soap");
    expect(draftIsDirty(job, draftFromJob(job))).toBe(false);
  });

  it("splits a Places address for display only", () => {
    expect(placeTitle("Singleton Hospital, Sketty Lane")).toBe(
      "Singleton Hospital",
    );
    expect(placeSubtitle("Singleton Hospital, Sketty Lane", "SA2 8QA")).toBe(
      "Sketty Lane, SA2 8QA",
    );
  });
});
