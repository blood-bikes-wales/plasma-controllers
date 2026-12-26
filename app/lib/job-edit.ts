import type {
  DeliveryJob,
  JobDeliveryRecord,
  JobEditFocus,
  JobLocation,
  JobMother,
  JobSender,
  JobType,
  MilkUnit,
  MotherInvolved,
  UpdateJobPayload,
} from "~/lib/jobs";
import {
  fromDateTimeLocalValue,
  isOtherContents,
  MAX_MILK_MILLILITRES,
  milkAmountToMillilitres,
  millilitresToMilkAmount,
  toDateTimeLocalValue,
} from "~/lib/jobs";
import {
  canonicalUkPhone,
  formatUkPhoneDisplay,
  isUkPhoneNumber,
  UK_PHONE_MESSAGE,
} from "~/lib/validation";

/** Detached editor draft; nothing is written until Save. */
export type JobEditDraft = {
  jobType: JobType;
  milkAmount: string;
  milkUnit: MilkUnit;
  isBereavement: boolean;
  sender: JobSender;
  motherInvolved: MotherInvolved;
  mother: JobMother;
  contents: string;
  otherContents: string;
  serviceAreas: string[];
  scheduledCollectionAt: string;
  plannedRiderId: string | null;
  collection: JobLocation;
  estimatedCollectionAt: string;
  delivery: JobLocation;
  estimatedDeliveryAt: string;
  collectionRecord: {
    contentsConfirmed: boolean;
    receiptNumber: string;
    collectedAt: string;
    tagNumber: string;
  } | null;
  deliveryRecord: {
    noRecipient: boolean;
    recipient: string;
    deliveredAt: string;
  } | null;
  correctionReason: string;
};

export function jobEditPath(jobId: string, focus?: JobEditFocus): string {
  const base = `/jobs/${encodeURIComponent(jobId)}/edit`;
  if (!focus || focus === "details") {
    return base;
  }

  return `${base}?focus=${focus}`;
}

export function parseJobEditFocus(value: string | null): JobEditFocus {
  if (value === "collection" || value === "delivery") {
    return value;
  }

  return "details";
}

export function draftFromJob(job: DeliveryJob): JobEditDraft {
  const jobType: JobType = job.jobType === "milk" ? "milk" : "standard";

  return {
    jobType,
    milkAmount: millilitresToMilkAmount(job.milkMillilitres, "L"),
    milkUnit: "L",
    isBereavement: job.isBereavement === true,
    sender: {
      name: job.sender.name,
      phone: formatUkPhoneDisplay(job.sender.phone),
      organisation: job.sender.organisation ?? null,
    },
    // A standard job switched to milk starts by asking for a mother.
    motherInvolved: jobType === "milk" && !job.mother ? "no" : "yes",
    mother: {
      name: job.mother?.name ?? "",
      phone: formatUkPhoneDisplay(job.mother?.phone ?? ""),
      secondaryPhone: job.mother?.secondaryPhone
        ? formatUkPhoneDisplay(job.mother.secondaryPhone)
        : null,
    },
    contents: job.contents,
    otherContents: job.otherContents ?? "",
    serviceAreas: [...job.serviceAreas],
    scheduledCollectionAt: toDateTimeLocalValue(job.scheduledCollectionAt),
    plannedRiderId: job.plannedRider?.id ?? null,
    collection: {
      placeId: job.collection.placeId,
      address: job.collection.address,
      postcode: job.collection.postcode ?? null,
      latitude: job.collection.latitude,
      longitude: job.collection.longitude,
      what3words: job.collection.what3words ?? null,
      notes: job.collection.notes ?? null,
      bloodBikeGroup: job.collection.bloodBikeGroup ?? null,
    },
    estimatedCollectionAt: toDateTimeLocalValue(job.estimatedCollectionAt),
    delivery: {
      placeId: job.delivery.placeId,
      address: job.delivery.address,
      postcode: job.delivery.postcode ?? null,
      latitude: job.delivery.latitude,
      longitude: job.delivery.longitude,
      what3words: job.delivery.what3words ?? null,
      notes: job.delivery.notes ?? null,
      bloodBikeGroup: job.delivery.bloodBikeGroup ?? null,
    },
    estimatedDeliveryAt: toDateTimeLocalValue(job.estimatedDeliveryAt),
    collectionRecord: draftCollectionRecord(job),
    deliveryRecord: draftDeliveryRecord(job.deliveryRecord),
    correctionReason: "",
  };
}

function draftCollectionRecord(
  job: DeliveryJob,
): JobEditDraft["collectionRecord"] {
  const record = job.collectionRecord;
  if (!record) {
    return null;
  }

  return {
    contentsConfirmed: record.contentsConfirmed,
    receiptNumber: record.receiptNumber,
    collectedAt: toDateTimeLocalValue(record.collectedAt),
    tagNumber: (record.tagNumber ?? job.tagNumber ?? "").trim(),
  };
}

function draftDeliveryRecord(
  record: JobDeliveryRecord | null | undefined,
): JobEditDraft["deliveryRecord"] {
  if (!record) {
    return null;
  }

  return {
    noRecipient: record.noRecipient,
    recipient: record.recipient ?? "",
    deliveredAt: toDateTimeLocalValue(record.deliveredAt),
  };
}

function sameText(
  left: string | null | undefined,
  right: string | null | undefined,
) {
  return (left ?? "").trim() === (right ?? "").trim();
}

function storedPhone(value: string | null | undefined): string {
  const trimmed = (value ?? "").trim();
  return canonicalUkPhone(trimmed) ?? trimmed;
}

function samePhone(
  left: string | null | undefined,
  right: string | null | undefined,
) {
  return storedPhone(left) === storedPhone(right);
}

function sameIsoLocal(iso: string | null | undefined, local: string): boolean {
  const next = local.trim() === "" ? null : fromDateTimeLocalValue(local);
  const previous = iso ?? null;
  if (previous === null && next === undefined) {
    return true;
  }

  if (previous === null || next === undefined) {
    return previous === null && local.trim() === "";
  }

  return toDateTimeLocalValue(previous) === toDateTimeLocalValue(next);
}

function sameLocation(job: JobLocation, draft: JobLocation): boolean {
  return (
    job.placeId === draft.placeId &&
    job.address === draft.address &&
    (job.postcode ?? null) === (draft.postcode ?? null) &&
    job.latitude === draft.latitude &&
    job.longitude === draft.longitude &&
    sameText(job.notes, draft.notes)
  );
}

function sameBloodBikeGroup(
  left: JobLocation["bloodBikeGroup"],
  right: JobLocation["bloodBikeGroup"],
): boolean {
  return (left?.id ?? null) === (right?.id ?? null);
}

export function draftIsDirty(job: DeliveryJob, draft: JobEditDraft): boolean {
  const jobType: JobType = job.jobType === "milk" ? "milk" : "standard";
  if (draft.jobType !== jobType) {
    return true;
  }

  if (draft.jobType === "milk") {
    const draftMl = milkAmountToMillilitres(draft.milkAmount, draft.milkUnit);
    if ((job.milkMillilitres ?? null) !== (draftMl ?? null)) {
      return true;
    }
    if (Boolean(job.mother) !== (draft.motherInvolved === "yes")) {
      return true;
    }
  }

  if (draft.jobType === "milk" && draft.motherInvolved === "yes") {
    if ((job.isBereavement === true) !== draft.isBereavement) {
      return true;
    }
    if (
      !sameText(job.mother?.name, draft.mother.name) ||
      !samePhone(job.mother?.phone, draft.mother.phone) ||
      !samePhone(job.mother?.secondaryPhone, draft.mother.secondaryPhone)
    ) {
      return true;
    }
  }

  if (
    !sameText(job.sender.name, draft.sender.name) ||
    !samePhone(job.sender.phone, draft.sender.phone) ||
    !sameText(job.sender.organisation, draft.sender.organisation)
  ) {
    return true;
  }

  if (draft.contents !== job.contents) {
    return true;
  }

  if ((job.otherContents ?? "") !== draft.otherContents.trim()) {
    return true;
  }

  const areas = [...job.serviceAreas].sort().join(",");
  const draftAreas = [...draft.serviceAreas].sort().join(",");
  if (areas !== draftAreas) {
    return true;
  }

  if (!sameIsoLocal(job.scheduledCollectionAt, draft.scheduledCollectionAt)) {
    return true;
  }

  if ((job.plannedRider?.id ?? null) !== (draft.plannedRiderId || null)) {
    return true;
  }

  if (!sameLocation(job.collection, draft.collection)) {
    return true;
  }

  if (
    !sameBloodBikeGroup(
      job.collection.bloodBikeGroup,
      draft.collection.bloodBikeGroup,
    )
  ) {
    return true;
  }

  if (!sameIsoLocal(job.estimatedCollectionAt, draft.estimatedCollectionAt)) {
    return true;
  }

  if (!sameLocation(job.delivery, draft.delivery)) {
    return true;
  }

  if (
    !sameBloodBikeGroup(
      job.delivery.bloodBikeGroup,
      draft.delivery.bloodBikeGroup,
    )
  ) {
    return true;
  }

  if (!sameIsoLocal(job.estimatedDeliveryAt, draft.estimatedDeliveryAt)) {
    return true;
  }

  if (recordedCollectionDirty(job, draft.collectionRecord)) {
    return true;
  }

  if (recordedDeliveryDirty(job.deliveryRecord, draft.deliveryRecord)) {
    return true;
  }

  return false;
}

function recordedCollectionDirty(
  job: DeliveryJob,
  draft: JobEditDraft["collectionRecord"],
): boolean {
  const record = job.collectionRecord;
  if (!record || !draft) {
    return false;
  }

  const previousTag = (record.tagNumber ?? job.tagNumber ?? "").trim();
  return (
    record.contentsConfirmed !== draft.contentsConfirmed ||
    record.receiptNumber !== draft.receiptNumber ||
    !sameIsoLocal(record.collectedAt, draft.collectedAt) ||
    previousTag !== draft.tagNumber.trim()
  );
}

function recordedDeliveryDirty(
  job: JobDeliveryRecord | null | undefined,
  draft: JobEditDraft["deliveryRecord"],
): boolean {
  if (!job || !draft) {
    return false;
  }

  if (job.noRecipient !== draft.noRecipient) {
    return true;
  }

  if (!job.noRecipient && !sameText(job.recipient, draft.recipient)) {
    return true;
  }

  return !sameIsoLocal(job.deliveredAt, draft.deliveredAt);
}

/** Recorded collection/delivery values changed — Save needs a reason. */
export function draftNeedsCorrectionReason(
  job: DeliveryJob,
  draft: JobEditDraft,
): boolean {
  return (
    recordedCollectionDirty(job, draft.collectionRecord) ||
    recordedDeliveryDirty(job.deliveryRecord, draft.deliveryRecord)
  );
}

export type JobEditValidation = {
  errors: Record<string, string>;
  payload?: UpdateJobPayload;
};

export function buildUpdatePayload(
  job: DeliveryJob,
  draft: JobEditDraft,
): JobEditValidation {
  const errors: Record<string, string> = {};
  if (!job.revision) {
    errors.revision = "Reload this job before saving — it has no revision yet.";
  }

  const isMilk = draft.jobType === "milk";
  const hasMother = isMilk && draft.motherInvolved === "yes";

  if (isMilk) {
    const millilitres = milkAmountToMillilitres(
      draft.milkAmount,
      draft.milkUnit,
    );
    if (millilitres === null || millilitres <= 0) {
      errors.milkAmount = "Enter how much milk is being moved.";
    } else if (
      draft.milkUnit === "ml" &&
      !Number.isInteger(Number(draft.milkAmount.trim()))
    ) {
      errors.milkAmount = "Millilitres must be a whole number";
    } else if (millilitres > MAX_MILK_MILLILITRES) {
      errors.milkAmount = `Quantity must be ${MAX_MILK_MILLILITRES} ml (100 L) or fewer`;
    }
    if (
      draft.collectionRecord &&
      draft.collectionRecord.tagNumber.trim() === ""
    ) {
      errors.tagNumber = "Enter the tag number";
    }
  }

  if (hasMother) {
    if (draft.mother.name.trim() === "" || draft.mother.phone.trim() === "") {
      errors.mother = "Enter the mother's name and telephone.";
    } else if (
      !isUkPhoneNumber(draft.mother.phone) ||
      ((draft.mother.secondaryPhone?.trim() ?? "") !== "" &&
        !isUkPhoneNumber(draft.mother.secondaryPhone ?? ""))
    ) {
      errors.mother = UK_PHONE_MESSAGE;
    }
  }

  if (draft.sender.name.trim() === "" || draft.sender.phone.trim() === "") {
    errors.sender = "Enter the caller's name and telephone.";
  } else if (!isUkPhoneNumber(draft.sender.phone)) {
    errors.sender = UK_PHONE_MESSAGE;
  }

  if (draft.contents.trim() === "") {
    errors.contents = "Choose the contents.";
  } else if (
    isOtherContents(draft.contents) &&
    draft.otherContents.trim() === ""
  ) {
    errors.otherContents = "Describe the other contents.";
  }

  if (draft.serviceAreas.length === 0) {
    errors.serviceAreas = "Choose at least one service area.";
  }

  if (
    !draft.collection.placeId ||
    !draft.collection.address ||
    draft.collection.latitude === undefined
  ) {
    errors.collection = "Choose a collection location.";
  }

  if (
    !draft.delivery.placeId ||
    !draft.delivery.address ||
    draft.delivery.latitude === undefined
  ) {
    errors.delivery = "Choose a delivery location.";
  }

  if (draftNeedsCorrectionReason(job, draft)) {
    if (draft.correctionReason.trim() === "") {
      errors.correctionReason =
        "Explain why this recorded collection or delivery value is being corrected.";
    }
  }

  if (Object.keys(errors).length > 0 || !job.revision) {
    return { errors };
  }

  const payload: UpdateJobPayload = { revision: job.revision };
  if (draftNeedsCorrectionReason(job, draft)) {
    payload.correctionReason = draft.correctionReason.trim();
  }

  const jobDetails: NonNullable<UpdateJobPayload["jobDetails"]> = {};
  const jobType: JobType = job.jobType === "milk" ? "milk" : "standard";
  if (draft.jobType !== jobType) {
    jobDetails.jobType = draft.jobType;
  }

  if (isMilk) {
    const millilitres = milkAmountToMillilitres(
      draft.milkAmount,
      draft.milkUnit,
    );
    if (millilitres !== null && (job.milkMillilitres ?? null) !== millilitres) {
      jobDetails.milkMillilitres = millilitres;
    }
  }

  if (isMilk && !hasMother && job.mother) {
    jobDetails.mother = null;
  }

  if (hasMother) {
    if ((job.isBereavement === true) !== draft.isBereavement) {
      jobDetails.isBereavement = draft.isBereavement;
    }
    if (
      !sameText(job.mother?.name, draft.mother.name) ||
      !samePhone(job.mother?.phone, draft.mother.phone) ||
      !samePhone(job.mother?.secondaryPhone, draft.mother.secondaryPhone) ||
      draft.jobType !== jobType
    ) {
      jobDetails.mother = {
        name: draft.mother.name.trim(),
        phone: storedPhone(draft.mother.phone),
        secondaryPhone: storedPhone(draft.mother.secondaryPhone) || null,
      };
    }
  }

  if (
    !sameText(job.sender.name, draft.sender.name) ||
    !samePhone(job.sender.phone, draft.sender.phone) ||
    !sameText(job.sender.organisation, draft.sender.organisation)
  ) {
    jobDetails.sender = {
      name: draft.sender.name.trim(),
      phone: storedPhone(draft.sender.phone),
      organisation: draft.sender.organisation?.trim() || null,
    };
  }

  if (draft.contents !== job.contents) {
    jobDetails.contents = draft.contents;
  }

  if (isOtherContents(draft.contents)) {
    const note = draft.otherContents.trim();
    if ((job.otherContents ?? "") !== note || draft.contents !== job.contents) {
      jobDetails.otherContents = note;
    }
  } else if (job.otherContents) {
    jobDetails.otherContents = null;
  }

  const areas = [...job.serviceAreas].sort().join(",");
  const draftAreas = [...draft.serviceAreas].sort().join(",");
  if (areas !== draftAreas) {
    jobDetails.serviceAreas = [...draft.serviceAreas];
  }

  if (!sameIsoLocal(job.scheduledCollectionAt, draft.scheduledCollectionAt)) {
    jobDetails.scheduledCollectionAt =
      draft.scheduledCollectionAt.trim() === ""
        ? null
        : (fromDateTimeLocalValue(draft.scheduledCollectionAt) ?? null);
  }

  if ((job.plannedRider?.id ?? null) !== (draft.plannedRiderId || null)) {
    payload.plannedRiderId = draft.plannedRiderId || null;
  }

  if (Object.keys(jobDetails).length > 0) {
    payload.jobDetails = jobDetails;
  }

  const collection: NonNullable<UpdateJobPayload["collection"]> = {};
  if (!sameLocation(job.collection, draft.collection)) {
    collection.placeId = draft.collection.placeId;
    collection.address = draft.collection.address;
    collection.postcode = draft.collection.postcode ?? null;
    collection.latitude = draft.collection.latitude;
    collection.longitude = draft.collection.longitude;
  }

  if (!sameText(job.collection.notes, draft.collection.notes)) {
    collection.notes = draft.collection.notes?.trim() || null;
  }

  if (
    !sameBloodBikeGroup(
      job.collection.bloodBikeGroup,
      draft.collection.bloodBikeGroup,
    )
  ) {
    collection.bloodBikeGroupId = draft.collection.bloodBikeGroup?.id ?? null;
  }

  if (!sameIsoLocal(job.estimatedCollectionAt, draft.estimatedCollectionAt)) {
    collection.estimatedCollectionAt =
      draft.estimatedCollectionAt.trim() === ""
        ? null
        : (fromDateTimeLocalValue(draft.estimatedCollectionAt) ?? null);
  }

  if (
    job.collectionRecord &&
    draft.collectionRecord &&
    recordedCollectionDirty(job, draft.collectionRecord)
  ) {
    const collectionRecord: NonNullable<
      NonNullable<UpdateJobPayload["collection"]>["collectionRecord"]
    > = {
      contentsConfirmed: draft.collectionRecord.contentsConfirmed,
      receiptNumber: draft.collectionRecord.receiptNumber.trim(),
      collectedAt:
        draft.collectionRecord.collectedAt.trim() === ""
          ? job.collectionRecord.collectedAt
          : (fromDateTimeLocalValue(draft.collectionRecord.collectedAt) ??
            job.collectionRecord.collectedAt),
    };
    if (draft.jobType === "milk") {
      collectionRecord.tagNumber = draft.collectionRecord.tagNumber.trim();
    }
    collection.collectionRecord = collectionRecord;
  }

  if (Object.keys(collection).length > 0) {
    payload.collection = collection;
  }

  const delivery: NonNullable<UpdateJobPayload["delivery"]> = {};
  if (!sameLocation(job.delivery, draft.delivery)) {
    delivery.placeId = draft.delivery.placeId;
    delivery.address = draft.delivery.address;
    delivery.postcode = draft.delivery.postcode ?? null;
    delivery.latitude = draft.delivery.latitude;
    delivery.longitude = draft.delivery.longitude;
  }

  if (!sameText(job.delivery.notes, draft.delivery.notes)) {
    delivery.notes = draft.delivery.notes?.trim() || null;
  }

  if (
    !sameBloodBikeGroup(
      job.delivery.bloodBikeGroup,
      draft.delivery.bloodBikeGroup,
    )
  ) {
    delivery.bloodBikeGroupId = draft.delivery.bloodBikeGroup?.id ?? null;
  }

  if (!sameIsoLocal(job.estimatedDeliveryAt, draft.estimatedDeliveryAt)) {
    delivery.estimatedDeliveryAt =
      draft.estimatedDeliveryAt.trim() === ""
        ? null
        : (fromDateTimeLocalValue(draft.estimatedDeliveryAt) ?? null);
  }

  if (
    job.deliveryRecord &&
    draft.deliveryRecord &&
    recordedDeliveryDirty(job.deliveryRecord, draft.deliveryRecord)
  ) {
    delivery.deliveryRecord = draft.deliveryRecord.noRecipient
      ? {
          noRecipient: true,
          recipient: null,
          deliveredAt:
            draft.deliveryRecord.deliveredAt.trim() === ""
              ? job.deliveryRecord.deliveredAt
              : (fromDateTimeLocalValue(draft.deliveryRecord.deliveredAt) ??
                job.deliveryRecord.deliveredAt),
        }
      : {
          noRecipient: false,
          recipient: draft.deliveryRecord.recipient.trim(),
          deliveredAt:
            draft.deliveryRecord.deliveredAt.trim() === ""
              ? job.deliveryRecord.deliveredAt
              : (fromDateTimeLocalValue(draft.deliveryRecord.deliveredAt) ??
                job.deliveryRecord.deliveredAt),
        };
  }

  if (Object.keys(delivery).length > 0) {
    payload.delivery = delivery;
  }

  if (
    !payload.jobDetails &&
    !payload.collection &&
    !payload.delivery &&
    !("plannedRiderId" in payload)
  ) {
    return { errors: { job: "Nothing to save." } };
  }

  return { errors: {}, payload };
}

/** First segment of a Places address as a short place title for display. */
export function placeTitle(address: string): string {
  const trimmed = address.trim();
  const comma = trimmed.indexOf(",");
  if (comma <= 0) {
    return trimmed;
  }

  return trimmed.slice(0, comma).trim();
}

export function placeSubtitle(
  address: string,
  postcode?: string | null,
): string {
  const trimmed = address.trim();
  const comma = trimmed.indexOf(",");
  const rest = comma > 0 ? trimmed.slice(comma + 1).trim() : "";
  if (!postcode) {
    return rest;
  }

  if (rest.toLowerCase().includes(postcode.toLowerCase())) {
    return rest;
  }

  return rest ? `${rest}, ${postcode}` : postcode;
}
