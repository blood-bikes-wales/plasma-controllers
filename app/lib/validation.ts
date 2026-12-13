import { z } from "zod";

type ParseFailure = {
  success: false;
  error: { issues: ReadonlyArray<{ path: PropertyKey[]; message: string }> };
};

type ParseResult<T> = { success: true; data: T } | ParseFailure;

/**
 * Reduces a failed zod `safeParse` result to the first error message per
 * top-level field, keyed by field name, for simple inline form display.
 */
export function fieldErrors<T>(result: ParseResult<T>): Record<string, string> {
  if (result.success) {
    return {};
  }

  const errors: Record<string, string> = {};
  for (const issue of result.error.issues) {
    const key = issue.path[0];
    if (typeof key === "string" && !(key in errors)) {
      errors[key] = issue.message;
    }
  }
  return errors;
}

export const UK_PHONE_MESSAGE =
  "Enter a valid UK phone number, for example 029 2074 7747";

/**
 * A UK phone number as a controller would type it. Spaces, hyphens and round
 * brackets are ignored and a leading +44 counts as 0. What remains must be 10
 * or 11 digits starting with 0, so landlines (029 2074 7747) and mobiles
 * (07700 900101) pass and international numbers do not.
 *
 * Mirrors `App\Rules\UkPhoneNumber` in plasma-api. Keep the two in step.
 */
/** Digits starting with 0, or null when the value is not a UK number. */
export function canonicalUkPhone(value: string): string | null {
  let number = value.trim().replace(/[ \-()]/g, "");
  if (number.startsWith("+44")) {
    number = `0${number.slice(3)}`;
  }

  return /^0\d{9,10}$/.test(number) ? number : null;
}

export function isUkPhoneNumber(value: string): boolean {
  return canonicalUkPhone(value) !== null;
}

/**
 * Readable grouping for a complete UK number. An 11-digit mobile is
 * 07700 900101, an 02 number is 029 2074 7747, and a 10-digit number is
 * 0800 123 456. Anything that is not a UK number stays as typed.
 */
export function formatUkPhoneDisplay(value: string): string {
  const canonical = canonicalUkPhone(value);
  if (!canonical) {
    return value;
  }

  return groupUkNationalNumber(canonical);
}

/**
 * While typing, only regroup a finished 11-digit number. Ten digits is a
 * valid UK number and also the step before the eleventh digit, so regrouping
 * it would move the cursor in the middle of an entry.
 */
export function formatUkPhoneInput(value: string): string {
  const canonical = canonicalUkPhone(value);
  if (!canonical || canonical.length !== 11) {
    return value;
  }

  return groupUkNationalNumber(canonical);
}

function groupUkNationalNumber(digits: string): string {
  if (digits.length === 10) {
    return `${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}`;
  }

  if (digits.startsWith("02")) {
    return `${digits.slice(0, 3)} ${digits.slice(3, 7)} ${digits.slice(7)}`;
  }

  if (digits.startsWith("07")) {
    return `${digits.slice(0, 5)} ${digits.slice(5)}`;
  }

  if (
    digits.startsWith("03") ||
    digits.startsWith("08") ||
    digits.startsWith("09") ||
    digits.startsWith("011") ||
    /^01[1-9]1/.test(digits)
  ) {
    return `${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}`;
  }

  return `${digits.slice(0, 5)} ${digits.slice(5)}`;
}

/** Reusable Zod rule for any phone input on a job form. */
export const ukPhoneSchema = z
  .string()
  .trim()
  .refine(isUkPhoneNumber, { message: UK_PHONE_MESSAGE });

const API_FIELD_MAP: Record<string, string> = {
  "sender.name": "senderName",
  "sender.phone": "senderPhone",
  "sender.organisation": "senderOrganisation",
  "collection.notes": "collectionNotes",
  "collection.bloodBikeGroupId": "collectionBloodBikeGroupId",
  "delivery.notes": "deliveryNotes",
  "delivery.bloodBikeGroupId": "deliveryBloodBikeGroupId",
  estimatedCollectionAt: "estimatedCollection",
  estimatedDeliveryAt: "estimatedDelivery",
  contents: "contents",
  otherContents: "otherContents",
  "jobDetails.otherContents": "otherContents",
  jobType: "jobType",
  milkMillilitres: "milkAmount",
  milkAmount: "milkAmount",
  isBereavement: "isBereavement",
  "mother.name": "motherName",
  "mother.phone": "motherPhone",
  "mother.secondaryPhone": "motherSecondaryPhone",
  serviceAreas: "serviceAreas",
  registration: "registration",
  area: "area",
  lastRecordedMileage: "lastRecordedMileage",
  last_recorded_mileage: "lastRecordedMileage",
  purchasedAt: "purchasedAt",
  purchased_at: "purchasedAt",
};

function formFieldForApiKey(key: string): string {
  const mapped = API_FIELD_MAP[key];
  if (mapped) {
    return mapped;
  }

  if (key.startsWith("collection")) {
    return "collection";
  }

  if (key.startsWith("delivery")) {
    return "delivery";
  }

  if (key.startsWith("serviceAreas")) {
    return "serviceAreas";
  }

  return key;
}

function firstErrorMessage(messages: unknown): string | null {
  if (!Array.isArray(messages)) {
    return null;
  }

  const [first] = messages;
  if (typeof first !== "string" || first.length === 0) {
    return null;
  }

  return first;
}

/**
 * Maps a Laravel 422 `{ errors: { "collection.placeId": ["…"] } }` body onto
 * top-level form field names used by the new-job drawer.
 */
export function apiFieldErrors(body: unknown): Record<string, string> {
  if (typeof body !== "object" || body === null || !("errors" in body)) {
    return {};
  }

  const { errors } = body as { errors: unknown };
  if (typeof errors !== "object" || errors === null) {
    return {};
  }

  const mapped: Record<string, string> = {};
  for (const [key, messages] of Object.entries(errors)) {
    const field = formFieldForApiKey(key);
    if (field in mapped) {
      continue;
    }

    const message = firstErrorMessage(messages);
    if (!message) {
      continue;
    }

    mapped[field] = message;
  }

  return mapped;
}
