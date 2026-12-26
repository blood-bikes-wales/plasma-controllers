import { vi } from "vitest";

import type { AuthUser } from "~/lib/auth";
import type {
  DeliveryJob,
  JobLifecycleAction,
  PlaceLocation,
} from "~/lib/jobs";
import type { ActiveShift } from "~/lib/shifts";

export const mockCancellationReasons = [
  { id: "reason-caller", name: "Caller cancelled" },
  { id: "reason-no-rider", name: "Job declined because of no available rider" },
  { id: "reason-other", name: "Other" },
];

const GLAMORGAN = {
  placeId: "ChIJ-glamorgan",
  address: "Royal Glamorgan Hospital",
  latitude: 51.568,
  longitude: -3.391,
};

const UHW = {
  placeId: "ChIJ-uhw",
  address: "University Hospital of Wales",
  latitude: 51.506,
  longitude: -3.191,
};

const PRINCE_CHARLES = {
  placeId: "ChIJ-prince-charles",
  address: "Prince Charles Hospital",
  latitude: 51.752,
  longitude: -3.373,
};

const GWENT = {
  placeId: "ChIJ-gwent",
  address: "Royal Gwent Hospital",
  latitude: 51.584,
  longitude: -2.996,
};

const NEVILL_HALL = {
  placeId: "ChIJ-nevill-hall",
  address: "Nevill Hall Hospital",
  latitude: 51.83,
  longitude: -3.027,
};

function job(
  overrides: Partial<DeliveryJob> & Pick<DeliveryJob, "id">,
): DeliveryJob {
  const id = overrides.id;
  return {
    reference: "JB-0000",
    status: "New",
    sender: {
      name: "Dr. Patel",
      phone: "029 2074 7747",
      organisation: null,
    },
    collection: GLAMORGAN,
    delivery: UHW,
    contents: "Blood samples",
    serviceAreas: ["E"],
    createdAt: "2026-08-29T10:00:00.000Z",
    allowedActions: ["allocate", "cancel", "relay"],
    revision: `rev-${id}`,
    ...overrides,
  };
}

export const mockActiveJobs: DeliveryJob[] = [
  job({
    id: "11111111-1111-1111-1111-111111111111",
    reference: "JB-1042",
    status: "New",
    collection: GLAMORGAN,
    delivery: UHW,
    createdAt: "2026-08-29T10:02:00.000Z",
    allowedActions: ["allocate", "cancel", "relay"],
  }),
  job({
    id: "22222222-2222-2222-2222-222222222222",
    reference: "JB-1038",
    status: "Allocated",
    collection: PRINCE_CHARLES,
    delivery: GWENT,
    createdAt: "2026-08-29T09:50:00.000Z",
    allowedActions: ["allocate", "collect", "cancel"],
    allocatedRider: {
      id: "100001",
      name: "Alex Morgan",
      shiftId: "shift-1",
      allocatedAt: "2026-08-29T09:55:00.000Z",
    },
  }),
];

export const mockCompletedJobs: DeliveryJob[] = [
  job({
    id: "10110110-1111-1111-1111-111111111101",
    reference: "JB-1020",
    status: "Delivered",
    collection: GLAMORGAN,
    delivery: UHW,
    createdAt: "2026-08-29T09:42:00.000Z",
    allowedActions: [],
  }),
  job({
    id: "10310310-1111-1111-1111-111111111103",
    reference: "JB-1012",
    status: "Cancelled",
    collection: NEVILL_HALL,
    delivery: GLAMORGAN,
    createdAt: "2026-08-28T21:30:00.000Z",
    allowedActions: [],
  }),
];

/** Riders on an active shift, as GET /shifts/active lists them. */
export const mockActiveShifts: ActiveShift[] = [
  {
    id: "shift-1",
    riderId: "100001",
    riderName: "Alex Morgan",
    bikeId: "bike-1",
    bikeRegistration: "CF12 ABC",
    startMileage: 12000,
    startedAt: "2026-08-29T08:00:00.000Z",
  },
  {
    id: "shift-2",
    riderId: "100002",
    riderName: "Sam Taylor",
    bikeId: "bike-2",
    bikeRegistration: "CF34 DEF",
    startMileage: 8000,
    startedAt: "2026-08-29T08:30:00.000Z",
  },
];

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function applyLifecycleAction(
  current: DeliveryJob,
  action: JobLifecycleAction,
  payload: Record<string, unknown>,
  shifts: ActiveShift[] = mockActiveShifts,
): DeliveryJob {
  if (action === "allocate") {
    // Like the API: Allocate also works on an Allocated job (it changes the rider).
    const shift =
      shifts.find((candidate) => candidate.id === payload.shiftId) ?? shifts[0];
    return {
      ...current,
      status: "Allocated",
      allowedActions: ["allocate", "collect", "cancel"],
      allocatedRider: {
        id: shift?.riderId ?? "100001",
        name: shift?.riderName ?? "Alex Morgan",
        shiftId: String(payload.shiftId ?? "shift-1"),
        allocatedAt: new Date().toISOString(),
      },
    };
  }

  if (action === "collect") {
    const tagNumber =
      typeof payload.tagNumber === "string" ? payload.tagNumber.trim() : "";
    const isMilk = current.jobType === "milk";

    return {
      ...current,
      status: "Collected",
      allowedActions: ["deliver", "cancel"],
      ...(isMilk && tagNumber !== "" ? { tagNumber } : {}),
      collectionRecord: {
        contentsConfirmed: Boolean(payload.contentsConfirmed),
        receiptNumber: String(payload.receiptNumber ?? "RCP-1"),
        // Like the API: the time the controller entered, else now.
        collectedAt:
          typeof payload.collectedAt === "string"
            ? payload.collectedAt
            : new Date().toISOString(),
        ...(isMilk && tagNumber !== "" ? { tagNumber } : {}),
      },
    };
  }

  if (action === "deliver") {
    return {
      ...current,
      status: "Delivered",
      allowedActions: [],
      deliveryRecord: {
        recipient:
          payload.noRecipient === true
            ? null
            : String(payload.recipient ?? "Recipient"),
        noRecipient: payload.noRecipient === true,
        deliveredAt:
          typeof payload.deliveredAt === "string"
            ? payload.deliveredAt
            : new Date().toISOString(),
      },
    };
  }

  return {
    ...current,
    status: "Cancelled",
    allowedActions: [],
    cancellation: {
      reasonId: typeof payload.reasonId === "string" ? payload.reasonId : null,
      reason:
        mockCancellationReasons.find((reason) => reason.id === payload.reasonId)
          ?.name ?? null,
      note:
        typeof payload.note === "string" && payload.note.length > 0
          ? payload.note
          : null,
      cancelledAt: new Date().toISOString(),
    },
  };
}

function buildRelayLegs(
  parent: DeliveryJob,
  rendezvousPoints: PlaceLocation[],
): DeliveryJob[] {
  const points = [parent.collection, ...rendezvousPoints, parent.delivery];

  return points.slice(0, -1).map((collection, index) => {
    const delivery = points[index + 1];
    return job({
      id: `${parent.id}-leg-${index + 1}`,
      reference: `${parent.reference}-L${index + 1}`,
      status: "New",
      parentJobId: parent.id,
      legNumber: index + 1,
      collection,
      delivery,
      allowedActions: ["allocate", "cancel"],
    });
  });
}

function applyRelayConversion(
  parent: DeliveryJob,
  rendezvousPoints: PlaceLocation[],
): DeliveryJob {
  const legs = buildRelayLegs(parent, rendezvousPoints);

  return {
    ...parent,
    isRelay: true,
    allowedActions: ["cancel"],
    legs,
  };
}

export type RecordFailures = {
  [action in "collect" | "deliver"]?: (
    | "network"
    | { status: number; message: string; errors?: Record<string, string[]> }
  )[];
};

function applyJobEdit(
  current: DeliveryJob,
  body: Record<string, unknown>,
  jobId: string,
): DeliveryJob {
  const details =
    typeof body.jobDetails === "object" && body.jobDetails !== null
      ? (body.jobDetails as Record<string, unknown>)
      : {};
  const collection =
    typeof body.collection === "object" && body.collection !== null
      ? (body.collection as Record<string, unknown>)
      : {};
  const delivery =
    typeof body.delivery === "object" && body.delivery !== null
      ? (body.delivery as Record<string, unknown>)
      : {};

  const updated: DeliveryJob = {
    ...current,
    ...(typeof details.contents === "string"
      ? { contents: details.contents }
      : {}),
    ...(details.sender
      ? { sender: details.sender as DeliveryJob["sender"] }
      : {}),
    ...(Array.isArray(details.serviceAreas)
      ? { serviceAreas: details.serviceAreas as string[] }
      : {}),
    ...(typeof details.jobType === "string"
      ? { jobType: details.jobType }
      : {}),
    ...(typeof details.milkMillilitres === "number"
      ? { milkMillilitres: details.milkMillilitres }
      : {}),
    ...(typeof details.isBereavement === "boolean"
      ? { isBereavement: details.isBereavement }
      : {}),
    ...(details.mother !== undefined
      ? { mother: details.mother as DeliveryJob["mother"] }
      : {}),
    ...(Object.hasOwn(details, "scheduledCollectionAt")
      ? {
          scheduledCollectionAt: details.scheduledCollectionAt as string | null,
        }
      : {}),
    collection: mergeStop(current.collection, collection),
    delivery: mergeStop(current.delivery, delivery),
    ...(Object.hasOwn(collection, "estimatedCollectionAt")
      ? {
          estimatedCollectionAt: collection.estimatedCollectionAt as
            | string
            | null,
        }
      : {}),
    ...(Object.hasOwn(delivery, "estimatedDeliveryAt")
      ? {
          estimatedDeliveryAt: delivery.estimatedDeliveryAt as string | null,
        }
      : {}),
    revision: `rev-${jobId}-${Date.now()}`,
  };

  const collectionRecord = collection.collectionRecord as
    | Record<string, unknown>
    | undefined;
  if (collectionRecord && current.collectionRecord) {
    const tagNumber =
      typeof collectionRecord.tagNumber === "string"
        ? collectionRecord.tagNumber.trim()
        : "";
    updated.collectionRecord = {
      contentsConfirmed: Boolean(collectionRecord.contentsConfirmed),
      receiptNumber: String(collectionRecord.receiptNumber),
      collectedAt:
        (collectionRecord.collectedAt as string | null | undefined) ??
        current.collectionRecord.collectedAt,
      ...(current.jobType === "milk" && tagNumber !== "" ? { tagNumber } : {}),
    };
    if (current.jobType === "milk" && tagNumber !== "") {
      updated.tagNumber = tagNumber;
    }
  }

  const deliveryRecord = delivery.deliveryRecord as
    | Record<string, unknown>
    | undefined;
  if (deliveryRecord && current.deliveryRecord) {
    const noRecipient = deliveryRecord.noRecipient === true;
    updated.deliveryRecord = {
      noRecipient,
      recipient: noRecipient ? null : String(deliveryRecord.recipient ?? ""),
      deliveredAt:
        (deliveryRecord.deliveredAt as string | null | undefined) ??
        current.deliveryRecord.deliveredAt,
    };
  }

  return updated;
}

function mergeStop(
  current: DeliveryJob["collection"],
  stop: Record<string, unknown>,
): DeliveryJob["collection"] {
  const withPlace = stop.placeId
    ? {
        placeId: String(stop.placeId),
        address: String(stop.address ?? current.address),
        postcode:
          (stop.postcode as string | null | undefined) ?? current.postcode,
        latitude: Number(stop.latitude ?? current.latitude),
        longitude: Number(stop.longitude ?? current.longitude),
      }
    : {};

  const withNotes = Object.hasOwn(stop, "notes")
    ? { notes: stop.notes as string | null }
    : {};

  return { ...current, ...withPlace, ...withNotes };
}

function replaceJobInStates(
  jobId: string,
  updated: DeliveryJob,
  activeState: DeliveryJob[],
  completedState: DeliveryJob[],
  legState: DeliveryJob[],
): void {
  const activeIndex = activeState.findIndex(
    (candidate) => candidate.id === jobId,
  );
  if (activeIndex >= 0) {
    activeState[activeIndex] = updated;
  }

  const completedIndex = completedState.findIndex(
    (candidate) => candidate.id === jobId,
  );
  if (completedIndex >= 0) {
    completedState[completedIndex] = updated;
  }

  const legIndex = legState.findIndex((candidate) => candidate.id === jobId);
  if (legIndex >= 0) {
    legState[legIndex] = updated;
  }
}

export function stubJobsFetch(
  user: AuthUser,
  {
    active = mockActiveJobs,
    completed = mockCompletedJobs,
    olderCompleted = [],
    failSettingsSave = false,
    activeShifts = mockActiveShifts,
    allocateError,
    allocateFailure,
    recordFailures = {},
  }: {
    active?: DeliveryJob[];
    completed?: DeliveryJob[];
    /**
     * Completed jobs the API only lists once the user's `showCompletedJobs`
     * setting is on (it hides them 24 hours after completion otherwise). They
     * still open by id either way.
     */
    olderCompleted?: DeliveryJob[];
    /** Make PATCH /me fail with a 500. */
    failSettingsSave?: boolean;
    /** What GET /shifts/active lists. Empty means nobody is on shift. */
    activeShifts?: ActiveShift[];
    /** Make POST .../actions/allocate fail with this 422 message. */
    allocateError?: string;
    /** Make POST .../actions/allocate fail with this exact response (status, message and field errors). */
    allocateFailure?: {
      status: number;
      message: string;
      errors?: Record<string, string[]>;
    };
    /**
     * Make the next POST .../actions/collect (or deliver) calls fail, one entry
     * per call in order; once the list is used up the calls succeed. "network"
     * rejects the fetch like a dropped connection.
     */
    recordFailures?: RecordFailures;
  } = {},
) {
  const pendingRecordFailures = {
    collect: [...(recordFailures.collect ?? [])],
    deliver: [...(recordFailures.deliver ?? [])],
  };
  const activeState = [...active];
  const completedState = [...completed];
  const legState: DeliveryJob[] = [];
  // The API keeps the setting per user, so it outlives any one render.
  let settings = {
    showCompletedJobs: user.settings.showCompletedJobs,
    jobListSort: user.settings.jobListSort,
    jobListSortDirection: user.settings.jobListSortDirection,
    jobListLayout: user.settings.jobListLayout,
    fontScale: user.settings.fontScale,
  };

  function allKnownJobs(): DeliveryJob[] {
    return [...activeState, ...completedState, ...olderCompleted, ...legState];
  }

  function findJob(jobId: string): DeliveryJob | undefined {
    const known = allKnownJobs();
    const direct = known.find((candidate) => candidate.id === jobId);
    if (direct) {
      return direct;
    }

    // Like the API, open a relay leg by its own id.
    for (const parent of known) {
      const leg = parent.legs?.find((candidate) => candidate.id === jobId);
      if (leg) {
        return leg;
      }
    }

    return undefined;
  }

  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method?.toUpperCase() ?? "GET";

    if (method === "PATCH" && url.endsWith("/me")) {
      if (failSettingsSave) {
        return jsonResponse({ message: "Could not save your setting." }, 500);
      }

      const body = init?.body ? JSON.parse(String(init.body)) : {};
      settings = {
        showCompletedJobs:
          typeof body.showCompletedJobs === "boolean"
            ? body.showCompletedJobs
            : settings.showCompletedJobs,
        jobListSort:
          body.jobListSort === "createdAt" || body.jobListSort === "updatedAt"
            ? body.jobListSort
            : settings.jobListSort,
        jobListSortDirection:
          body.jobListSortDirection === "newest" ||
          body.jobListSortDirection === "oldest"
            ? body.jobListSortDirection
            : settings.jobListSortDirection,
        jobListLayout:
          body.jobListLayout === "list" || body.jobListLayout === "cards"
            ? body.jobListLayout
            : settings.jobListLayout,
        fontScale:
          body.fontScale === "small" ||
          body.fontScale === "default" ||
          body.fontScale === "large" ||
          body.fontScale === "extraLarge"
            ? body.fontScale
            : settings.fontScale,
      };
      return jsonResponse({ ...user, settings });
    }

    if (url.includes("/me")) {
      return jsonResponse({ ...user, settings });
    }

    if (url.includes("/shifts/active")) {
      return jsonResponse({ data: activeShifts });
    }

    if (url.includes("/service-areas")) {
      return jsonResponse({
        data: [
          { code: "E", name: "East" },
          { code: "NW", name: "North West" },
        ],
      });
    }

    if (url.includes("/job-contents")) {
      return jsonResponse({
        data: [
          { id: "content-1", name: "Blood samples" },
          { id: "content-2", name: "Medical samples" },
          { id: "content-3", name: "Milk" },
        ],
      });
    }

    if (url.includes("/cancellation-reasons")) {
      return jsonResponse({ data: mockCancellationReasons });
    }

    if (url.includes("/blood-bike-groups")) {
      return jsonResponse({
        data: [
          { id: "group-1", name: "Freewheelers" },
          { id: "group-2", name: "Northumbria" },
        ],
      });
    }

    const scheduleMatch = url.match(/\/jobs\/([^/]+)\/schedule$/);
    if (method === "POST" && scheduleMatch) {
      const jobId = decodeURIComponent(scheduleMatch[1]);
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      const current = findJob(jobId);
      if (!current) {
        return jsonResponse({ message: "Not found" }, 404);
      }

      // The API's rules: only a New or Allocated job, and a milk job needs a future time.
      if (current.status !== "New" && current.status !== "Allocated") {
        return jsonResponse(
          {
            message: "Only a New or Allocated job can be scheduled.",
            errors: { job: ["Only a New or Allocated job can be scheduled."] },
          },
          422,
        );
      }

      const at = new Date(String(body.scheduledCollectionAt ?? ""));
      if (
        Number.isNaN(at.getTime()) ||
        (current.jobType === "milk" && at.getTime() <= Date.now())
      ) {
        return jsonResponse(
          {
            message: "Choose a collection time in the future.",
            errors: {
              scheduledCollectionAt: [
                "Choose a collection time in the future.",
              ],
            },
          },
          422,
        );
      }

      const updated: DeliveryJob = {
        ...current,
        scheduledCollectionAt: at.toISOString(),
        ...("needsMotherContact" in current
          ? { needsMotherContact: false }
          : {}),
      };
      const activeIndex = activeState.findIndex(
        (candidate) => candidate.id === jobId,
      );
      if (activeIndex >= 0) {
        activeState[activeIndex] = updated;
      }

      return jsonResponse(updated);
    }

    if (method === "POST" && url.includes("/jobs/") && url.includes("/relay")) {
      const jobId = url.split("/jobs/")[1]?.split("/")[0] ?? "";
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      const current = findJob(jobId);
      if (!current) {
        return jsonResponse({ message: "Not found" }, 404);
      }

      const rendezvousPoints = Array.isArray(body.rendezvousPoints)
        ? body.rendezvousPoints
        : [];
      const updated = applyRelayConversion(current, rendezvousPoints);
      const activeIndex = activeState.findIndex(
        (candidate) => candidate.id === jobId,
      );
      if (activeIndex >= 0) {
        activeState[activeIndex] = updated;
      }

      legState.push(...(updated.legs ?? []));
      return jsonResponse(updated);
    }

    if (
      method === "POST" &&
      url.includes("/jobs/") &&
      url.includes("/cancel")
    ) {
      const jobId = url.split("/jobs/")[1]?.split("/")[0] ?? "";
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      const current = findJob(jobId);
      if (!current) {
        return jsonResponse({ message: "Not found" }, 404);
      }

      const updated = applyLifecycleAction(current, "cancel", body);
      if (updated.status !== "Cancelled") {
        return jsonResponse(updated);
      }

      const activeIndex = activeState.findIndex(
        (candidate) => candidate.id === jobId,
      );
      if (activeIndex >= 0) {
        activeState.splice(activeIndex, 1);
        completedState.unshift(updated);
        return jsonResponse(updated);
      }

      const legIndex = legState.findIndex(
        (candidate) => candidate.id === jobId,
      );
      if (legIndex >= 0) {
        legState[legIndex] = updated;
      }

      return jsonResponse(updated);
    }

    const actionMatch = url.match(/\/jobs\/([^/]+)\/actions\/([^/]+)$/);
    if (method === "POST" && actionMatch) {
      const [, jobId, action] = actionMatch;
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      const current = findJob(jobId);
      if (!current) {
        return jsonResponse({ message: "Not found" }, 404);
      }

      const lifecycleAction = action as JobLifecycleAction;
      if (lifecycleAction === "allocate" && allocateFailure) {
        return jsonResponse(
          {
            message: allocateFailure.message,
            ...(allocateFailure.errors
              ? { errors: allocateFailure.errors }
              : {}),
          },
          allocateFailure.status,
        );
      }

      if (lifecycleAction === "collect" || lifecycleAction === "deliver") {
        const failure = pendingRecordFailures[lifecycleAction].shift();
        if (failure === "network") {
          throw new TypeError("Failed to fetch");
        }

        if (failure) {
          return jsonResponse(
            {
              message: failure.message,
              ...(failure.errors ? { errors: failure.errors } : {}),
            },
            failure.status,
          );
        }
      }

      if (lifecycleAction === "allocate" && allocateError) {
        return jsonResponse(
          { message: allocateError, errors: { shiftId: [allocateError] } },
          422,
        );
      }

      const updated = applyLifecycleAction(
        current,
        lifecycleAction,
        body,
        activeShifts,
      );
      const activeIndex = activeState.findIndex(
        (candidate) => candidate.id === jobId,
      );
      if (activeIndex >= 0) {
        if (updated.status === "Delivered") {
          activeState.splice(activeIndex, 1);
          completedState.unshift(updated);
          return jsonResponse(updated);
        }

        if (updated.status === "Cancelled") {
          activeState.splice(activeIndex, 1);
          completedState.unshift(updated);
          return jsonResponse(updated);
        }

        activeState[activeIndex] = updated;
        return jsonResponse(updated);
      }

      const legIndex = legState.findIndex(
        (candidate) => candidate.id === jobId,
      );
      if (legIndex < 0) {
        return jsonResponse(updated);
      }

      legState[legIndex] = updated;
      const parentId = updated.parentJobId;
      if (!parentId) {
        return jsonResponse(updated);
      }

      const parentIndex = activeState.findIndex(
        (candidate) => candidate.id === parentId,
      );
      if (parentIndex < 0) {
        return jsonResponse(updated);
      }

      const parent = activeState[parentIndex];
      const nextLegs = (parent.legs ?? []).map((leg) =>
        leg.id === updated.id ? updated : leg,
      );
      const statuses = nextLegs.map((leg) => leg.status);
      let parentStatus = parent.status;
      if (statuses.every((status) => status === "Delivered")) {
        parentStatus = "Delivered";
      }
      if (statuses.some((status) => status === "Allocated")) {
        parentStatus = "Allocated";
      }

      activeState[parentIndex] = {
        ...parent,
        status: parentStatus,
        legs: nextLegs,
      };

      return jsonResponse(updated);
    }

    if (url.includes("/jobs/completed")) {
      return jsonResponse({
        data: settings.showCompletedJobs
          ? [...completedState, ...olderCompleted]
          : completedState,
      });
    }
    if (url.includes("/jobs/active")) {
      return jsonResponse({ data: activeState });
    }

    const editsMatch = url.match(/\/jobs\/([^/]+)\/edits$/);
    if (method === "GET" && editsMatch) {
      const found = findJob(decodeURIComponent(editsMatch[1]));
      if (!found) {
        return jsonResponse({ message: "No query results for model." }, 404);
      }

      return jsonResponse({ data: [] });
    }

    const patchMatch =
      method === "PATCH" ? url.match(/\/jobs\/([^/]+)$/) : null;
    if (patchMatch) {
      const jobId = decodeURIComponent(patchMatch[1]);
      const current = findJob(jobId);
      if (!current) {
        return jsonResponse({ message: "No query results for model." }, 404);
      }

      const body = init?.body ? JSON.parse(String(init.body)) : {};
      if (body.revision !== current.revision) {
        return jsonResponse(
          {
            message:
              "This job was changed by someone else. Reload and try again.",
          },
          409,
        );
      }

      const updated = applyJobEdit(current, body, jobId);
      replaceJobInStates(jobId, updated, activeState, completedState, legState);
      return jsonResponse(updated);
    }

    const showMatch = url.match(/\/jobs\/([^/]+)$/);
    if (method === "GET" && showMatch) {
      const found = findJob(decodeURIComponent(showMatch[1]));
      return found
        ? jsonResponse(found)
        : jsonResponse({ message: "No query results for model." }, 404);
    }

    return jsonResponse({ message: "Not found" }, 404);
  });
}
