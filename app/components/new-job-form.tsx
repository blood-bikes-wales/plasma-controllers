import { ChevronRight, Info, MapPin } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { z } from "zod";

import { FieldError } from "~/components/field-error";
import { MotherInvolvedChoice } from "~/components/mother-involved-choice";
import { PlaceLocationField } from "~/components/place-location-field";
import { SearchableSelectField } from "~/components/searchable-select-field";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Switch } from "~/components/ui/switch";
import { Textarea } from "~/components/ui/textarea";
import { ApiError } from "~/lib/api-client";
import {
  type BloodBikeGroupOption,
  fetchBloodBikeGroups,
  NO_BLOOD_BIKE_GROUPS_MESSAGE,
  selectableBloodBikeGroups,
} from "~/lib/blood-bike-groups";
import {
  fetchJobContents,
  isMilkContents,
  type JobContentOption,
  milkContentsName,
  NO_JOB_CONTENTS_MESSAGE,
  selectableJobContents,
  standardJobContents,
} from "~/lib/job-contents";
import { placeTitle } from "~/lib/job-edit";
import {
  type CreateJobPayload,
  combineDayAndTime,
  createDeliveryJob,
  type DeliveryJob,
  formatMilkQuantity,
  isAfterToday,
  isOtherContents,
  jobErrorMessage,
  MAX_MILK_MILLILITRES,
  type MilkUnit,
  type MotherInvolved,
  milkAmountToMillilitres,
  type PlaceLocation,
  todayDateInput,
} from "~/lib/jobs";
import type { PlacesLookup } from "~/lib/places";
import { outwardPostcode } from "~/lib/postcode";
import {
  lookupPostcodeArea as defaultLookupPostcodeArea,
  type PostcodeAreaMatch,
} from "~/lib/postcode-areas";
import { recordUsedLocations } from "~/lib/saved-locations";
import {
  fetchServiceAreas,
  type ServiceAreaOption,
  serviceAreaLabel,
} from "~/lib/service-areas";
import { fetchVolunteers, type RiderOption } from "~/lib/shifts";
import { cn } from "~/lib/utils";
import {
  apiFieldErrors,
  canonicalUkPhone,
  fieldErrors,
  formatUkPhoneInput,
  isUkPhoneNumber,
  UK_PHONE_MESSAGE,
  ukPhoneSchema,
} from "~/lib/validation";

const placeLocationSchema: z.ZodType<PlaceLocation> = z.object({
  placeId: z.string().min(1),
  address: z.string().min(1),
  postcode: z.string().nullish(),
  latitude: z.number(),
  longitude: z.number(),
  what3words: z.string().nullish(),
});

const NOTES_MAX = 500;
const NOTES_TOO_LONG = `Notes must be ${NOTES_MAX} characters or fewer`;

/** A blank time is valid; a filled one must be an HH:mm time-input value. */
const estimatedTimeSchema = z
  .string()
  .trim()
  .refine((value) => value === "" || /^([01]\d|2[0-3]):[0-5]\d$/.test(value), {
    message: "Enter a valid time",
  });

const JOB_TYPE_OPTIONS = [
  {
    value: "standard",
    label: "Standard job",
    description: "Blood, samples or other items.",
  },
  {
    value: "milk",
    label: "Milk collection",
    description: "Any milk transfer, with or without a mother.",
  },
] as const;

/**
 * Fields that only apply to one job type live in their own schema and are
 * checked by `validateTypeFields`, so a new Milk-only field is added here and
 * to `MilkSection`, not threaded through the whole form.
 */
const milkFieldsSchema = z.object({
  milkAmount: z.string(),
  milkUnit: z.enum(["L", "ml"]),
  isBereavement: z.boolean(),
  motherInvolved: z.enum(["yes", "no"]),
  motherName: z.string(),
  motherPhone: z.string(),
  motherSecondaryPhone: z.string(),
});

type MilkFieldKey = keyof typeof milkFieldsSchema.shape;

/** Every Milk-only form field, so leaving Milk can forget them together. */
const MILK_FIELD_KEYS = Object.keys(milkFieldsSchema.shape) as MilkFieldKey[];

/** Fields hidden when no mother is involved, so their errors go with them. */
const MOTHER_ERROR_KEYS = [
  "motherName",
  "motherPhone",
  "motherSecondaryPhone",
  "isBereavement",
  "mother",
] as const;

const MOTHER_NAME_REQUIRED = "Enter the mother's name";
const MOTHER_PHONE_REQUIRED = "Enter the mother's phone number";

const MILK_AMOUNT_REQUIRED = "Enter how much milk";
const MILK_AMOUNT_INVALID = "Enter a quantity greater than 0";
const MILK_AMOUNT_TOO_MANY = `Quantity must be ${MAX_MILK_MILLILITRES} ml (100 L) or fewer`;
const MILK_ML_INTEGER = "Millilitres must be a whole number";
const MILK_L_DECIMALS = "Litres can have at most 3 decimal places";

/** Parses the amount + unit into integer millilitres, or the message to show. */
function parseMilkQuantity(
  raw: string,
  unit: MilkUnit,
): { millilitres: number } | { error: string } {
  const trimmed = raw.trim();
  if (trimmed === "") {
    return { error: MILK_AMOUNT_REQUIRED };
  }

  const value = Number(trimmed);
  if (!Number.isFinite(value) || value <= 0) {
    return { error: MILK_AMOUNT_INVALID };
  }

  if (unit === "ml") {
    if (!Number.isInteger(value)) {
      return { error: MILK_ML_INTEGER };
    }
  } else if (Math.round(value * 1000) / 1000 !== value) {
    return { error: MILK_L_DECIMALS };
  }

  const millilitres = milkAmountToMillilitres(trimmed, unit);
  if (millilitres === null || millilitres <= 0) {
    return { error: MILK_AMOUNT_INVALID };
  }

  if (millilitres > MAX_MILK_MILLILITRES) {
    return { error: MILK_AMOUNT_TOO_MANY };
  }

  return { millilitres };
}

const newJobBaseSchema = z.object({
  jobType: z.enum(["standard", "milk"]),
  senderName: z.string().trim().min(1, "Enter the caller's name"),
  senderPhone: z
    .string()
    .trim()
    .min(1, "Enter a contact number")
    .pipe(ukPhoneSchema),
  senderOrganisation: z.string(),
  collection: placeLocationSchema
    .nullable()
    .refine((value): value is PlaceLocation => value !== null, {
      message: "Choose a collection location from the place search",
    }),
  delivery: placeLocationSchema
    .nullable()
    .refine((value): value is PlaceLocation => value !== null, {
      message: "Choose a delivery location from the place search",
    }),
  collectionNotes: z.string().trim().max(NOTES_MAX, NOTES_TOO_LONG),
  deliveryNotes: z.string().trim().max(NOTES_MAX, NOTES_TOO_LONG),
  collectionBloodBikeGroupId: z.string().nullable(),
  deliveryBloodBikeGroupId: z.string().nullable(),
  collectionDate: z.string().min(1, "Choose a collection date"),
  collectionTime: z.string(),
  plannedRiderId: z.string().nullable(),
  estimatedCollection: estimatedTimeSchema,
  estimatedDelivery: estimatedTimeSchema,
  contents: z.string().trim().min(1, "Choose the contents"),
  otherContents: z
    .string()
    .trim()
    .max(500, "Description must be 500 characters or fewer"),
  serviceAreas: z.array(z.string()).min(1, "Choose at least one service area"),
  ...milkFieldsSchema.shape,
});

function validateTypeFields(
  form: z.infer<typeof newJobBaseSchema>,
  ctx: z.RefinementCtx,
) {
  if (form.jobType !== "milk") {
    return;
  }

  const parsed = parseMilkQuantity(form.milkAmount, form.milkUnit);
  if ("error" in parsed) {
    ctx.addIssue({
      code: "custom",
      path: ["milkAmount"],
      message: parsed.error,
    });
  }

  if (form.motherInvolved !== "yes") {
    return;
  }

  if (form.motherName.trim() === "") {
    ctx.addIssue({
      code: "custom",
      path: ["motherName"],
      message: MOTHER_NAME_REQUIRED,
    });
  }

  const motherPhone = form.motherPhone.trim();
  if (motherPhone === "") {
    ctx.addIssue({
      code: "custom",
      path: ["motherPhone"],
      message: MOTHER_PHONE_REQUIRED,
    });
  }
  if (motherPhone !== "" && !isUkPhoneNumber(motherPhone)) {
    ctx.addIssue({
      code: "custom",
      path: ["motherPhone"],
      message: UK_PHONE_MESSAGE,
    });
  }

  // The second phone is optional, so it is only checked once something is typed.
  const secondaryPhone = form.motherSecondaryPhone.trim();
  if (secondaryPhone !== "" && !isUkPhoneNumber(secondaryPhone)) {
    ctx.addIssue({
      code: "custom",
      path: ["motherSecondaryPhone"],
      message: UK_PHONE_MESSAGE,
    });
  }
}

function validateCollectionSchedule(
  form: z.infer<typeof newJobBaseSchema>,
  ctx: z.RefinementCtx,
) {
  if (!isAfterToday(form.collectionDate)) {
    return;
  }

  if (form.collectionTime.trim() === "") {
    ctx.addIssue({
      code: "custom",
      path: ["collectionTime"],
      message: "Enter a collection time",
    });
  }
}

function validateOtherContents(
  form: z.infer<typeof newJobBaseSchema>,
  ctx: z.RefinementCtx,
) {
  if (!isOtherContents(form.contents)) {
    return;
  }

  if (form.otherContents.trim() === "") {
    ctx.addIssue({
      code: "custom",
      path: ["otherContents"],
      message: "Describe the other contents",
    });
  }
}

const newJobFormSchema = newJobBaseSchema
  .superRefine(validateTypeFields)
  .superRefine(validateCollectionSchedule)
  .superRefine(validateOtherContents);

type NewJobFormState = z.input<typeof newJobFormSchema>;

const EMPTY_FORM: NewJobFormState = {
  jobType: "standard",
  milkAmount: "",
  milkUnit: "L",
  isBereavement: false,
  motherInvolved: "yes",
  motherName: "",
  motherPhone: "",
  motherSecondaryPhone: "",
  senderName: "",
  senderPhone: "",
  senderOrganisation: "",
  collection: null,
  delivery: null,
  collectionNotes: "",
  deliveryNotes: "",
  collectionBloodBikeGroupId: null,
  deliveryBloodBikeGroupId: null,
  collectionDate: "",
  collectionTime: "",
  plannedRiderId: null,
  estimatedCollection: "",
  estimatedDelivery: "",
  contents: "",
  otherContents: "",
  serviceAreas: [],
};

type PlaceSlot = "collection" | "delivery";

const PLACE_SLOTS: readonly PlaceSlot[] = ["collection", "delivery"];

/** A service area ticked automatically because of a place. */
type AutoPick = { code: string; name: string };

type AutoPicks = Record<PlaceSlot, AutoPick | null>;

const NO_AUTO_PICKS: AutoPicks = { collection: null, delivery: null };

function otherSlot(slot: PlaceSlot): PlaceSlot {
  return slot === "collection" ? "delivery" : "collection";
}

/** Short sentences saying which ticked areas came from the chosen places. */
function autoPickHints(
  picks: AutoPicks,
  ticked: readonly string[],
  areas: readonly ServiceAreaOption[],
): string[] {
  const active = PLACE_SLOTS.flatMap((slot) => {
    const pick = picks[slot];
    return pick && ticked.includes(pick.code) ? [{ slot, pick }] : [];
  });

  const hints: string[] = [];
  for (const { slot, pick } of active) {
    const name = serviceAreaLabel(pick.code, areas);
    const label = name === pick.code ? pick.name : name;
    const sharing = active.filter((item) => item.pick.code === pick.code);
    if (sharing.length > 1 && slot === "collection") {
      hints.push(
        `${label} selected from the collection and delivery locations`,
      );
      continue;
    }
    if (sharing.length > 1) {
      continue;
    }
    hints.push(`${label} selected from the ${slot} location`);
  }

  return hints;
}

function FormSection({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <Card className="overflow-visible rounded-bb-card border-0 bg-bb-white py-0 shadow-none ring-1 ring-bb-gray-200 dark:bg-card dark:ring-bb-gray-700">
      <CardContent className="space-y-5 px-5 py-6 sm:px-6">
        <div className="space-y-1">
          <h2 className="text-xl font-bold text-bb-navy dark:text-bb-gray-100">
            {title}
          </h2>
          {description ? (
            <p className="text-base text-bb-gray-600 dark:text-bb-gray-300">
              {description}
            </p>
          ) : null}
        </div>
        {children}
      </CardContent>
    </Card>
  );
}

function InstructionsField({
  id,
  label,
  hint,
  value,
  onChange,
  error,
}: {
  id: string;
  label: string;
  hint: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
}) {
  const hintId = `${id}-hint`;
  return (
    <div className="space-y-2">
      <Label
        htmlFor={id}
        className="text-base font-semibold text-bb-gray-900 dark:text-bb-gray-100"
      >
        {label} <span className="font-normal text-bb-gray-500">(optional)</span>
      </Label>
      <p
        id={hintId}
        className="text-base text-bb-gray-600 dark:text-bb-gray-300"
      >
        {hint}
      </p>
      <Textarea
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={!!error}
        aria-describedby={hintId}
        className="min-h-24 text-base dark:bg-input/30"
      />
      <FieldError message={error} />
    </div>
  );
}

function EstimatedTimeField({
  id,
  label,
  hint,
  value,
  onChange,
  error,
}: {
  id: string;
  label: string;
  hint: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
}) {
  const hintId = `${id}-hint`;
  return (
    <div className="space-y-2">
      <Label
        htmlFor={id}
        className="text-base font-semibold text-bb-gray-900 dark:text-bb-gray-100"
      >
        {label} <span className="font-normal text-bb-gray-500">(optional)</span>
      </Label>
      <p
        id={hintId}
        className="text-base text-bb-gray-600 dark:text-bb-gray-300"
      >
        {hint}
      </p>
      <Input
        id={id}
        type="time"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={!!error}
        aria-describedby={hintId}
        className="h-12 min-h-11 text-base dark:bg-input/30"
      />
      <FieldError message={error} />
    </div>
  );
}

function ExpandableToggle({
  expanded,
  onToggle,
  label,
}: {
  expanded: boolean;
  onToggle: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      className="inline-flex min-h-11 items-center gap-1 text-base font-semibold text-bb-navy underline-offset-2 hover:underline dark:text-bb-navy-light"
      aria-expanded={expanded}
      onClick={onToggle}
    >
      <ChevronRight
        aria-hidden="true"
        className={cn("size-4 transition-transform", expanded && "rotate-90")}
      />
      {label}
    </button>
  );
}

function MilkSection({
  amount,
  unit,
  onAmountChange,
  onUnitChange,
  motherInvolved,
  onMotherInvolvedChange,
  isBereavement,
  onBereavementChange,
  error,
  bereavementError,
}: {
  amount: string;
  unit: MilkUnit;
  onAmountChange: (value: string) => void;
  onUnitChange: (unit: MilkUnit) => void;
  motherInvolved: MotherInvolved;
  onMotherInvolvedChange: (value: MotherInvolved) => void;
  isBereavement: boolean;
  onBereavementChange: (value: boolean) => void;
  error?: string;
  bereavementError?: string;
}) {
  const unitGroupId = useId();

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <Label
          htmlFor="milk-amount"
          className="text-bb-gray-700 dark:text-bb-gray-300"
        >
          Amount of milk
        </Label>
        <div className="flex flex-wrap items-center gap-3">
          <Input
            id="milk-amount"
            type="number"
            inputMode={unit === "ml" ? "numeric" : "decimal"}
            step={unit === "ml" ? "1" : "0.001"}
            min="0"
            value={amount}
            onChange={(event) => onAmountChange(event.target.value)}
            aria-invalid={!!error}
            className="h-11 min-w-0 flex-1 text-base dark:bg-input/30"
            placeholder={unit === "ml" ? "e.g. 175" : "e.g. 2.5"}
          />
          <fieldset
            aria-labelledby={unitGroupId}
            className="m-0 flex shrink-0 overflow-hidden rounded-lg border border-bb-gray-300 p-0 dark:border-bb-gray-600"
          >
            <legend id={unitGroupId} className="sr-only">
              Unit
            </legend>
            {(["L", "ml"] as const).map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={unit === option}
                onClick={() => onUnitChange(option)}
                className={
                  unit === option
                    ? "min-h-11 bg-bb-navy px-3 text-sm font-semibold text-white dark:bg-bb-navy-light"
                    : "min-h-11 bg-bb-white px-3 text-sm font-semibold text-bb-gray-700 hover:bg-bb-gray-50 dark:bg-card dark:text-bb-gray-200 dark:hover:bg-muted/50"
                }
              >
                {option}
              </button>
            ))}
          </fieldset>
        </div>
        <FieldError message={error} />
      </div>
      <MotherInvolvedChoice
        value={motherInvolved}
        onChange={onMotherInvolvedChange}
      />
      {motherInvolved === "yes" ? (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-4">
            <div className="space-y-0.5">
              <Label
                htmlFor="milk-bereavement"
                className="text-bb-gray-700 dark:text-bb-gray-300"
              >
                Bereavement
              </Label>
              <p className="text-sm text-bb-gray-500 dark:text-bb-gray-400">
                Gives the rider a discreet sensitivity notice.
              </p>
            </div>
            <Switch
              id="milk-bereavement"
              checked={isBereavement}
              onCheckedChange={onBereavementChange}
              aria-invalid={!!bereavementError}
            />
          </div>
          <FieldError message={bereavementError} />
        </div>
      ) : null}
    </div>
  );
}

function MotherContactSection({
  name,
  phone,
  secondaryPhone,
  onChange,
  errors,
}: {
  name: string;
  phone: string;
  secondaryPhone: string;
  onChange: (
    field: "motherName" | "motherPhone" | "motherSecondaryPhone",
    value: string,
  ) => void;
  errors: Record<string, string>;
}) {
  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <Label
          htmlFor="mother-name"
          className="text-bb-gray-700 dark:text-bb-gray-300"
        >
          Mother's name
        </Label>
        <Input
          id="mother-name"
          autoComplete="off"
          value={name}
          onChange={(event) => onChange("motherName", event.target.value)}
          aria-invalid={!!errors.motherName}
          className="h-11 text-base dark:bg-input/30"
        />
        <FieldError message={errors.motherName} />
      </div>
      <div className="space-y-2">
        <Label
          htmlFor="mother-phone"
          className="text-bb-gray-700 dark:text-bb-gray-300"
        >
          Mother's phone number
        </Label>
        <Input
          id="mother-phone"
          type="tel"
          autoComplete="off"
          value={phone}
          onChange={(event) =>
            onChange("motherPhone", formatUkPhoneInput(event.target.value))
          }
          aria-invalid={!!errors.motherPhone}
          className="h-11 text-base dark:bg-input/30"
          placeholder="e.g. 07700 900101"
        />
        <FieldError message={errors.motherPhone} />
      </div>
      <div className="space-y-2">
        <Label
          htmlFor="mother-phone-secondary"
          className="text-bb-gray-700 dark:text-bb-gray-300"
        >
          Second phone number{" "}
          <span className="font-normal text-bb-gray-500">(optional)</span>
        </Label>
        <Input
          id="mother-phone-secondary"
          type="tel"
          autoComplete="off"
          value={secondaryPhone}
          onChange={(event) =>
            onChange(
              "motherSecondaryPhone",
              formatUkPhoneInput(event.target.value),
            )
          }
          aria-invalid={!!errors.motherSecondaryPhone}
          className="h-11 text-base dark:bg-input/30"
          placeholder="e.g. 029 2074 7747"
        />
        <FieldError message={errors.motherSecondaryPhone} />
      </div>
    </div>
  );
}

function withStop(
  location: PlaceLocation,
  notes: string,
  bloodBikeGroupId: string | null,
): CreateJobPayload["collection"] {
  const trimmed = notes.trim();
  return {
    ...location,
    ...(trimmed ? { notes: trimmed } : {}),
    ...(bloodBikeGroupId ? { bloodBikeGroupId } : {}),
  };
}

function payloadFromForm(
  form: z.output<typeof newJobFormSchema>,
): CreateJobPayload {
  const organisation = form.senderOrganisation.trim();
  const sender = {
    name: form.senderName,
    phone: canonicalUkPhone(form.senderPhone) ?? form.senderPhone.trim(),
    organisation: organisation || undefined,
  };

  // Estimates and the arranged collection share the chosen calendar day.
  const collectionDay = new Date(
    `${form.collectionDate}T12:00:00`,
  ).toISOString();
  const scheduledCollectionAt = form.collectionTime.trim()
    ? combineDayAndTime(collectionDay, form.collectionTime)
    : undefined;
  const estimatedCollectionAt = combineDayAndTime(
    collectionDay,
    form.estimatedCollection,
  );
  const estimatedDeliveryAt = combineDayAndTime(
    collectionDay,
    form.estimatedDelivery,
  );

  const isMilk = form.jobType === "milk";
  const hasMother = isMilk && form.motherInvolved === "yes";
  const milk = isMilk
    ? parseMilkQuantity(form.milkAmount, form.milkUnit)
    : null;
  const secondaryPhone = canonicalUkPhone(form.motherSecondaryPhone);
  const mother = hasMother
    ? {
        name: form.motherName.trim(),
        phone: canonicalUkPhone(form.motherPhone) ?? form.motherPhone.trim(),
        ...(secondaryPhone ? { secondaryPhone } : {}),
      }
    : null;

  return {
    jobType: form.jobType,
    ...(milk && "millilitres" in milk
      ? { milkMillilitres: milk.millilitres }
      : {}),
    ...(mother ? { mother } : {}),
    // The API only accepts Bereavement on a milk job with a mother.
    ...(hasMother ? { isBereavement: form.isBereavement } : {}),
    sender,
    collection: withStop(
      form.collection,
      form.collectionNotes,
      form.collectionBloodBikeGroupId,
    ),
    delivery: withStop(
      form.delivery,
      form.deliveryNotes,
      form.deliveryBloodBikeGroupId,
    ),
    contents: form.contents,
    ...(isOtherContents(form.contents)
      ? { otherContents: form.otherContents.trim() }
      : {}),
    serviceAreas: form.serviceAreas,
    ...(scheduledCollectionAt ? { scheduledCollectionAt } : {}),
    ...(isAfterToday(form.collectionDate) && form.plannedRiderId
      ? { plannedRiderId: form.plannedRiderId }
      : {}),
    ...(estimatedCollectionAt ? { estimatedCollectionAt } : {}),
    ...(estimatedDeliveryAt ? { estimatedDeliveryAt } : {}),
  };
}

function applyCreateError(error: unknown): {
  fieldErrors: Record<string, string>;
  formError?: string;
} {
  if (error instanceof ApiError && error.status === 422) {
    const mapped = apiFieldErrors(error.body);
    if (Object.keys(mapped).length > 0) {
      return { fieldErrors: mapped };
    }
  }

  return {
    fieldErrors: {},
    formError: jobErrorMessage(error, "Could not create the job. Try again."),
  };
}

function createJobLabel(submitting: boolean): string {
  if (submitting) {
    return "Creating job…";
  }

  return "Create job";
}

const FIELD_ORDER = [
  "senderName",
  "senderPhone",
  "senderOrganisation",
  "jobType",
  "contents",
  "otherContents",
  "milkAmount",
  "isBereavement",
  "collection",
  "motherName",
  "motherPhone",
  "motherSecondaryPhone",
  "collectionNotes",
  "collectionBloodBikeGroupId",
  "collectionDate",
  "collectionTime",
  "plannedRiderId",
  "estimatedCollection",
  "delivery",
  "deliveryNotes",
  "deliveryBloodBikeGroupId",
  "estimatedDelivery",
  "serviceAreas",
] as const;

const FIELD_TARGET_IDS: Record<string, string> = {
  senderName: "caller-name",
  senderPhone: "contact-number",
  senderOrganisation: "organisation",
  jobType: "job-type-standard",
  contents: "contents",
  otherContents: "other-contents",
  milkAmount: "milk-amount",
  isBereavement: "milk-bereavement",
  collection: "collection-location",
  motherName: "mother-name",
  motherPhone: "mother-phone",
  motherSecondaryPhone: "mother-phone-secondary",
  collectionNotes: "collection-notes",
  collectionBloodBikeGroupId: "collection-blood-bike-group",
  collectionDate: "collection-date",
  collectionTime: "collection-time",
  plannedRiderId: "planned-rider",
  estimatedCollection: "estimated-collection",
  delivery: "delivery-location",
  deliveryNotes: "delivery-notes",
  deliveryBloodBikeGroupId: "delivery-blood-bike-group",
  estimatedDelivery: "estimated-delivery",
  serviceAreas: "service-areas",
};

function orderedErrorEntries(
  errors: Record<string, string>,
): [string, string][] {
  const remaining = { ...errors };
  const ordered: [string, string][] = [];
  for (const key of FIELD_ORDER) {
    if (!(key in remaining)) {
      continue;
    }
    ordered.push([key, remaining[key]]);
    delete remaining[key];
  }
  for (const [key, message] of Object.entries(remaining)) {
    ordered.push([key, message]);
  }
  return ordered;
}

function locationSummary(place: PlaceLocation | null): string {
  if (!place) {
    return "Not entered";
  }
  return placeTitle(place.address) || place.address;
}

function collectionTimingSummary(
  jobType: NewJobFormState["jobType"],
  estimated: string,
): string {
  if (estimated.trim() !== "") {
    return `Today · about ${estimated}`;
  }
  if (jobType === "milk") {
    return "Time to be agreed";
  }
  return "Today · Time not estimated";
}

type NewJobFormProps = {
  onCancel: () => void;
  onCreated?: (job: DeliveryJob) => void;
  placesLookup?: PlacesLookup;
  createJob?: (payload: CreateJobPayload) => Promise<DeliveryJob>;
  serviceAreas?: ServiceAreaOption[];
  /** The contents a controller can choose from. Fetched from the API when omitted. */
  jobContents?: JobContentOption[];
  /** Blood bike groups for optional handoffs. Fetched from the API when omitted. */
  bloodBikeGroups?: BloodBikeGroupOption[];
  lookupPostcodeArea?: (postcode: string) => Promise<PostcodeAreaMatch | null>;
};

function JobTypeChoice({
  value,
  onChange,
  error,
}: {
  value: NewJobFormState["jobType"];
  onChange: (value: NewJobFormState["jobType"]) => void;
  error?: string;
}) {
  return (
    <fieldset className="space-y-3">
      <legend className="sr-only">Job type</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        {JOB_TYPE_OPTIONS.map((option) => {
          const inputId = `job-type-${option.value}`;
          const selected = value === option.value;
          return (
            <label
              key={option.value}
              htmlFor={inputId}
              className={cn(
                "flex min-h-11 cursor-pointer gap-3 rounded-xl border-2 bg-bb-white p-4 dark:bg-card",
                selected
                  ? "border-bb-navy dark:border-bb-navy-light"
                  : "border-bb-gray-200 dark:border-bb-gray-700",
              )}
            >
              <input
                id={inputId}
                type="radio"
                name="job-type"
                value={option.value}
                checked={selected}
                onChange={() => onChange(option.value)}
                className="mt-1 size-5 shrink-0 accent-bb-navy"
              />
              <span className="space-y-1">
                <span className="block text-base font-semibold text-bb-gray-900 dark:text-bb-gray-100">
                  {option.label}
                </span>
                <span className="block text-base text-bb-gray-600 dark:text-bb-gray-300">
                  {option.description}
                </span>
              </span>
            </label>
          );
        })}
      </div>
      <FieldError message={error} />
    </fieldset>
  );
}

function JobSummary({
  form,
  serviceAreas,
}: {
  form: NewJobFormState;
  serviceAreas: ServiceAreaOption[];
}) {
  const jobTypeLabel =
    JOB_TYPE_OPTIONS.find((option) => option.value === form.jobType)?.label ??
    "Standard job";
  const areaLabels = form.serviceAreas.map((code) =>
    serviceAreaLabel(code, serviceAreas),
  );
  const showMilkQty = form.jobType === "milk" && form.milkAmount.trim() !== "";
  const milkSummary = showMilkQty
    ? formatMilkQuantity(
        milkAmountToMillilitres(form.milkAmount, form.milkUnit),
      )
    : "";
  const showBereavement =
    form.jobType === "milk" &&
    form.motherInvolved === "yes" &&
    form.isBereavement;
  const deliveryEstimate =
    form.estimatedDelivery.trim() !== ""
      ? `Today · about ${form.estimatedDelivery}`
      : null;

  return (
    <Card className="overflow-visible rounded-bb-card border-0 bg-bb-white py-0 shadow-none ring-1 ring-bb-gray-200 dark:bg-card dark:ring-bb-gray-700">
      <CardContent className="space-y-5 px-5 py-6">
        <h2 className="text-xl font-bold text-bb-navy dark:text-bb-gray-100">
          Check the job
        </h2>
        <Badge className="h-auto rounded-full bg-bb-navy-light/20 px-3 py-1 text-sm font-semibold text-bb-navy dark:bg-bb-navy/40 dark:text-bb-gray-100">
          {jobTypeLabel}
        </Badge>

        <ol className="relative space-y-4 border-l-2 border-bb-gray-200 pl-5 dark:border-bb-gray-700">
          <li className="relative">
            <MapPin
              aria-hidden="true"
              className="absolute -left-[1.7rem] top-0.5 size-5 text-bb-navy dark:text-bb-navy-light"
            />
            <p className="text-sm font-medium text-bb-gray-600 dark:text-bb-gray-300">
              Collect from
            </p>
            <p className="text-base font-semibold text-bb-gray-900 dark:text-bb-gray-100">
              {locationSummary(form.collection)}
            </p>
            {form.collection?.what3words &&
            !locationSummary(form.collection).startsWith(
              `///${form.collection.what3words}`,
            ) ? (
              <p className="text-sm text-bb-gray-600 dark:text-bb-gray-300">
                {`///${form.collection.what3words}`}
              </p>
            ) : null}
          </li>
          <li className="relative">
            <MapPin
              aria-hidden="true"
              className="absolute -left-[1.7rem] top-0.5 size-5 text-bb-navy dark:text-bb-navy-light"
            />
            <p className="text-sm font-medium text-bb-gray-600 dark:text-bb-gray-300">
              Deliver to
            </p>
            <p className="text-base font-semibold text-bb-gray-900 dark:text-bb-gray-100">
              {locationSummary(form.delivery)}
            </p>
            {form.delivery?.what3words &&
            !locationSummary(form.delivery).startsWith(
              `///${form.delivery.what3words}`,
            ) ? (
              <p className="text-sm text-bb-gray-600 dark:text-bb-gray-300">
                {`///${form.delivery.what3words}`}
              </p>
            ) : null}
          </li>
        </ol>

        <dl className="space-y-3 text-base">
          <div>
            <dt className="text-bb-gray-600 dark:text-bb-gray-300">Contents</dt>
            <dd className="font-semibold text-bb-gray-900 dark:text-bb-gray-100">
              {form.contents.trim() !== "" ? form.contents : "Not chosen"}
            </dd>
          </div>
          {showMilkQty && milkSummary ? (
            <div>
              <dt className="text-bb-gray-600 dark:text-bb-gray-300">
                Milk quantity
              </dt>
              <dd className="font-semibold text-bb-gray-900 dark:text-bb-gray-100">
                {milkSummary}
              </dd>
            </div>
          ) : null}
          <div>
            <dt className="text-bb-gray-600 dark:text-bb-gray-300">
              Requested by
            </dt>
            <dd className="font-semibold text-bb-gray-900 dark:text-bb-gray-100">
              {form.senderName.trim() !== ""
                ? form.senderName.trim()
                : "Not entered"}
            </dd>
          </div>
          <div>
            <dt className="text-bb-gray-600 dark:text-bb-gray-300">
              Collection
            </dt>
            <dd className="font-semibold text-bb-gray-900 dark:text-bb-gray-100">
              {collectionTimingSummary(form.jobType, form.estimatedCollection)}
            </dd>
            {form.jobType === "milk" &&
            form.estimatedCollection.trim() === "" ? (
              <p className="mt-1 text-sm text-bb-gray-600 dark:text-bb-gray-300">
                Agree a time with the mother after the job is created.
              </p>
            ) : null}
          </div>
          {deliveryEstimate ? (
            <div>
              <dt className="text-bb-gray-600 dark:text-bb-gray-300">
                Delivery estimate
              </dt>
              <dd className="font-semibold text-bb-gray-900 dark:text-bb-gray-100">
                {deliveryEstimate}
              </dd>
            </div>
          ) : null}
          <div>
            <dt className="text-bb-gray-600 dark:text-bb-gray-300">
              Service areas
            </dt>
            <dd className="font-semibold text-bb-gray-900 dark:text-bb-gray-100">
              {areaLabels.length > 0 ? areaLabels.join(", ") : "Not selected"}
            </dd>
          </div>
          {showBereavement ? (
            <div>
              <dt className="text-bb-gray-600 dark:text-bb-gray-300">Note</dt>
              <dd className="font-semibold text-bb-gray-900 dark:text-bb-gray-100">
                Bereavement collection — rider will see a sensitivity notice
              </dd>
            </div>
          ) : null}
        </dl>

        <p className="flex gap-2 text-base text-bb-gray-600 dark:text-bb-gray-300">
          <Info
            aria-hidden="true"
            className="mt-0.5 size-5 shrink-0 text-bb-navy dark:text-bb-navy-light"
          />
          <span>The job will be created before a rider is assigned.</span>
        </p>
      </CardContent>
    </Card>
  );
}

export function NewJobForm({
  onCancel,
  onCreated,
  placesLookup,
  createJob = createDeliveryJob,
  serviceAreas: serviceAreasProp,
  jobContents: jobContentsProp,
  bloodBikeGroups: bloodBikeGroupsProp,
  lookupPostcodeArea = defaultLookupPostcodeArea,
}: NewJobFormProps) {
  const errorSummaryId = useId();
  const [form, setForm] = useState<NewJobFormState>(() => ({
    ...EMPTY_FORM,
    collectionDate: todayDateInput(),
  }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | undefined>();
  const [submitting, setSubmitting] = useState(false);
  const [serviceAreas, setServiceAreas] = useState<ServiceAreaOption[]>(
    serviceAreasProp ?? [],
  );
  const [areasError, setAreasError] = useState<string | undefined>();
  const [jobContents, setJobContents] = useState<JobContentOption[] | null>(
    jobContentsProp ? selectableJobContents(jobContentsProp) : null,
  );
  const [contentsError, setContentsError] = useState<string | undefined>();
  const [contentsReload, setContentsReload] = useState(0);
  const [bloodBikeGroups, setBloodBikeGroups] = useState<
    BloodBikeGroupOption[] | null
  >(
    bloodBikeGroupsProp ? selectableBloodBikeGroups(bloodBikeGroupsProp) : null,
  );
  const [bloodBikeGroupsError, setBloodBikeGroupsError] = useState<
    string | undefined
  >();
  const [bloodBikeGroupsReload, setBloodBikeGroupsReload] = useState(0);
  const [volunteers, setVolunteers] = useState<RiderOption[] | null>(null);
  const [volunteersError, setVolunteersError] = useState<string | undefined>();
  const futureCollection = isAfterToday(form.collectionDate);
  const [autoPicks, setAutoPicks] = useState<AutoPicks>(NO_AUTO_PICKS);
  const [showCollectionEstimate, setShowCollectionEstimate] = useState(false);
  const [showDeliveryEstimate, setShowDeliveryEstimate] = useState(false);
  const [showServiceAreaEditor, setShowServiceAreaEditor] = useState(false);
  const submittingRef = useRef(false);

  const autoRef = useRef<AutoPicks>(NO_AUTO_PICKS);
  const manualRef = useRef<Set<string>>(new Set());
  const lookupIds = useRef<Record<PlaceSlot, number>>({
    collection: 0,
    delivery: 0,
  });
  const serviceAreasRef = useRef(serviceAreas);
  serviceAreasRef.current = serviceAreas;
  const lookupRef = useRef(lookupPostcodeArea);
  lookupRef.current = lookupPostcodeArea;

  useEffect(() => {
    if (serviceAreasProp) {
      setServiceAreas(serviceAreasProp);
      return;
    }

    let cancelled = false;
    void fetchServiceAreas()
      .then((areas) => {
        if (!cancelled) {
          setServiceAreas(areas);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setAreasError("Unable to load service areas.");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [serviceAreasProp]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: contentsReload only exists to re-run this fetch ("Try again").
  useEffect(() => {
    if (jobContentsProp) {
      setJobContents(selectableJobContents(jobContentsProp));
      return;
    }

    let cancelled = false;
    setContentsError(undefined);
    void fetchJobContents()
      .then((entries) => {
        if (!cancelled) {
          setJobContents(selectableJobContents(entries));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setContentsError("Unable to load the contents list.");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [jobContentsProp, contentsReload]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: bloodBikeGroupsReload only exists to re-run this fetch ("Try again").
  useEffect(() => {
    if (bloodBikeGroupsProp) {
      setBloodBikeGroups(selectableBloodBikeGroups(bloodBikeGroupsProp));
      return;
    }

    let cancelled = false;
    setBloodBikeGroupsError(undefined);
    void fetchBloodBikeGroups()
      .then((entries) => {
        if (!cancelled) {
          setBloodBikeGroups(selectableBloodBikeGroups(entries));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setBloodBikeGroupsError("Unable to load blood bike groups.");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [bloodBikeGroupsProp, bloodBikeGroupsReload]);

  useEffect(() => {
    if (!futureCollection) {
      return;
    }

    let cancelled = false;
    setVolunteersError(undefined);
    void fetchVolunteers()
      .then((entries) => {
        if (!cancelled) {
          setVolunteers(entries);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setVolunteersError("Unable to load riders.");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [futureCollection]);

  useEffect(() => {
    if (errors.estimatedCollection) {
      setShowCollectionEstimate(true);
    }
    if (errors.estimatedDelivery) {
      setShowDeliveryEstimate(true);
    }
    if (errors.serviceAreas || areasError) {
      setShowServiceAreaEditor(true);
    }
  }, [errors, areasError]);

  function updateField<K extends keyof NewJobFormState>(
    field: K,
    value: NewJobFormState[K],
  ) {
    setForm((current) => ({ ...current, [field]: value }));
    setErrors((current) => {
      if (!(field in current)) {
        return current;
      }
      const next = { ...current };
      delete next[field];
      return next;
    });
  }

  function handleJobTypeChange(jobType: NewJobFormState["jobType"]) {
    setForm((current) => {
      if (jobType === "milk") {
        return {
          ...current,
          jobType,
          contents: milkContentsName(jobContents),
          otherContents: "",
        };
      }
      return {
        ...current,
        jobType,
        ...(isMilkContents(current.contents)
          ? { contents: "", otherContents: "" }
          : {}),
      };
    });
    setErrors((current) => {
      const next = { ...current };
      delete next.jobType;
      if (jobType === "milk") {
        delete next.contents;
        delete next.otherContents;
        return Object.keys(next).length === Object.keys(current).length
          ? current
          : next;
      }
      for (const key of MILK_FIELD_KEYS) {
        delete next[key];
      }
      return Object.keys(next).length === Object.keys(current).length
        ? current
        : next;
    });
  }

  function handleMotherInvolvedChange(motherInvolved: MotherInvolved) {
    setForm((current) => ({
      ...current,
      motherInvolved,
      ...(motherInvolved === "no" ? { isBereavement: false } : {}),
    }));
    if (motherInvolved === "yes") {
      return;
    }
    setErrors((current) => {
      const next = { ...current };
      for (const key of MOTHER_ERROR_KEYS) {
        delete next[key];
      }
      return Object.keys(next).length === Object.keys(current).length
        ? current
        : next;
    });
  }

  function removeServiceAreas(codes: string[]) {
    if (codes.length === 0) {
      return;
    }
    setForm((current) => ({
      ...current,
      serviceAreas: current.serviceAreas.filter(
        (value) => !codes.includes(value),
      ),
    }));
  }

  function addAutoServiceArea(code: string) {
    setForm((current) =>
      current.serviceAreas.includes(code)
        ? current
        : { ...current, serviceAreas: [...current.serviceAreas, code] },
    );
    setErrors((current) => {
      if (!("serviceAreas" in current)) {
        return current;
      }
      const next = { ...current };
      delete next.serviceAreas;
      return next;
    });
  }

  function applyAreaMatch(slot: PlaceSlot, match: PostcodeAreaMatch) {
    const known = serviceAreasRef.current;
    const unknown =
      known.length > 0 && !known.some((area) => area.code === match.areaCode);
    if (unknown || manualRef.current.has(match.areaCode)) {
      return;
    }

    autoRef.current = {
      ...autoRef.current,
      [slot]: { code: match.areaCode, name: match.areaFullName },
    };
    setAutoPicks(autoRef.current);
    addAutoServiceArea(match.areaCode);
  }

  function startAreaLookup(slot: PlaceSlot, place: PlaceLocation) {
    const outward = outwardPostcode(place.postcode);
    if (!outward) {
      return;
    }

    lookupIds.current[slot] += 1;
    const lookupId = lookupIds.current[slot];
    void lookupRef
      .current(outward)
      .then((match) => {
        if (match && lookupIds.current[slot] === lookupId) {
          applyAreaMatch(slot, match);
        }
      })
      .catch(() => {
        // A failed lookup changes nothing; areas can still be ticked by hand.
      });
  }

  function handlePlaceChange(slot: PlaceSlot, next: PlaceLocation | null) {
    updateField(slot, next);

    lookupIds.current[slot] += 1;

    const previous = autoRef.current[slot];
    if (previous) {
      autoRef.current = { ...autoRef.current, [slot]: null };
      setAutoPicks(autoRef.current);
      const stillNeeded =
        autoRef.current[otherSlot(slot)]?.code === previous.code;
      if (!stillNeeded && !manualRef.current.has(previous.code)) {
        removeServiceAreas([previous.code]);
      }
    }

    if (next) {
      startAreaLookup(slot, next);
    }
  }

  function toggleServiceArea(area: string) {
    manualRef.current.add(area);
    if (PLACE_SLOTS.some((slot) => autoRef.current[slot]?.code === area)) {
      autoRef.current = {
        collection:
          autoRef.current.collection?.code === area
            ? null
            : autoRef.current.collection,
        delivery:
          autoRef.current.delivery?.code === area
            ? null
            : autoRef.current.delivery,
      };
      setAutoPicks(autoRef.current);
    }

    setForm((current) => {
      if (current.serviceAreas.includes(area)) {
        return {
          ...current,
          serviceAreas: current.serviceAreas.filter((value) => value !== area),
        };
      }

      return {
        ...current,
        serviceAreas: [...current.serviceAreas, area],
      };
    });
    setErrors((current) => {
      if (!("serviceAreas" in current)) {
        return current;
      }
      const next = { ...current };
      delete next.serviceAreas;
      return next;
    });
  }

  function focusField(targetId: string) {
    const el = document.getElementById(targetId);
    if (!el) {
      return;
    }
    el.focus();
    el.scrollIntoView({ block: "center", behavior: "smooth" });
  }

  async function handleCreate() {
    if (submittingRef.current) {
      return;
    }

    const result = newJobFormSchema.safeParse(form);
    if (!result.success) {
      const nextErrors = fieldErrors(result);
      setErrors(nextErrors);
      setFormError(undefined);
      if (nextErrors.estimatedCollection) {
        setShowCollectionEstimate(true);
      }
      if (nextErrors.estimatedDelivery) {
        setShowDeliveryEstimate(true);
      }
      if (nextErrors.serviceAreas) {
        setShowServiceAreaEditor(true);
      }
      window.requestAnimationFrame(() => {
        document.getElementById(errorSummaryId)?.focus();
      });
      return;
    }

    setErrors({});
    setFormError(undefined);
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const job = await createJob(payloadFromForm(result.data));
      recordUsedLocations([job.collection, job.delivery]);
      onCreated?.(job);
    } catch (error) {
      const applied = applyCreateError(error);
      setErrors(applied.fieldErrors);
      setFormError(applied.formError);
      if (applied.fieldErrors.serviceAreas) {
        setShowServiceAreaEditor(true);
      }
      window.requestAnimationFrame(() => {
        document.getElementById(errorSummaryId)?.focus();
      });
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  const errorEntries = orderedErrorEntries(errors);
  const showErrorSummary = Boolean(formError) || errorEntries.length > 0;
  const selectedAreaLabels = form.serviceAreas.map((code) =>
    serviceAreaLabel(code, serviceAreas),
  );
  const isMilk = form.jobType === "milk";

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <header className="space-y-2">
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex min-h-11 items-center gap-2 text-base font-semibold text-bb-cta hover:underline dark:text-primary"
        >
          <ChevronRight aria-hidden="true" className="size-4 rotate-180" />
          Back to jobs
        </button>
        <div className="space-y-1">
          <h1 className="text-[1.75rem] font-extrabold text-bb-navy dark:text-bb-gray-100">
            New job
          </h1>
          <p className="text-base text-bb-gray-600 dark:text-bb-gray-300">
            Take the caller&apos;s details, then follow the journey from
            collection to delivery.
          </p>
        </div>
      </header>

      {/* noValidate: Zod owns validation, so Litres (step 0.1) shows our inline errors, not the browser's step popover. */}
      <form
        noValidate
        className="space-y-6"
        onSubmit={(event) => {
          event.preventDefault();
          void handleCreate();
        }}
      >
        {showErrorSummary ? (
          <div
            id={errorSummaryId}
            role="alert"
            tabIndex={-1}
            className="space-y-2 rounded-xl border border-bb-error bg-bb-error-light px-4 py-4 outline-none"
          >
            <p className="text-base font-semibold text-bb-error">
              There is a problem
            </p>
            {formError ? (
              <p className="text-base text-bb-error">{formError}</p>
            ) : null}
            {errorEntries.length > 0 ? (
              <ul className="list-disc space-y-1 pl-5 text-base text-bb-error">
                {errorEntries.map(([field, message]) => {
                  const href = FIELD_TARGET_IDS[field] ?? field;
                  return (
                    <li key={field}>
                      <a
                        href={`#${href}`}
                        className="font-semibold underline"
                        onClick={(event) => {
                          event.preventDefault();
                          focusField(href);
                        }}
                      >
                        {message}
                      </a>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </div>
        ) : null}

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start xl:grid-cols-[minmax(0,1fr)_24rem]">
          <div className="space-y-6">
            <FormSection
              title="Who is requesting the job?"
              description="The person calling, who may be different from the collection contact."
            >
              <div className="grid gap-5 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label
                    htmlFor="caller-name"
                    className="text-base font-semibold text-bb-gray-900 dark:text-bb-gray-100"
                  >
                    Caller&apos;s name
                  </Label>
                  <Input
                    id="caller-name"
                    autoComplete="name"
                    value={form.senderName}
                    onChange={(event) =>
                      updateField("senderName", event.target.value)
                    }
                    aria-invalid={!!errors.senderName}
                    className="h-12 min-h-11 text-base dark:bg-input/30"
                  />
                  <FieldError message={errors.senderName} />
                </div>
                <div className="space-y-2">
                  <Label
                    htmlFor="contact-number"
                    className="text-base font-semibold text-bb-gray-900 dark:text-bb-gray-100"
                  >
                    Contact number
                  </Label>
                  <Input
                    id="contact-number"
                    type="tel"
                    autoComplete="tel"
                    value={form.senderPhone}
                    onChange={(event) =>
                      updateField(
                        "senderPhone",
                        formatUkPhoneInput(event.target.value),
                      )
                    }
                    aria-invalid={!!errors.senderPhone}
                    aria-describedby="contact-number-hint"
                    className="h-12 min-h-11 text-base dark:bg-input/30"
                  />
                  <p
                    id="contact-number-hint"
                    className="text-base text-bb-gray-600 dark:text-bb-gray-300"
                  >
                    A number you can call back.
                  </p>
                  <FieldError message={errors.senderPhone} />
                </div>
              </div>
              <div className="space-y-2">
                <Label
                  htmlFor="organisation"
                  className="text-base font-semibold text-bb-gray-900 dark:text-bb-gray-100"
                >
                  Hospital or organisation{" "}
                  <span className="font-normal text-bb-gray-500">
                    (optional)
                  </span>
                </Label>
                <Input
                  id="organisation"
                  value={form.senderOrganisation}
                  onChange={(event) =>
                    updateField("senderOrganisation", event.target.value)
                  }
                  aria-invalid={!!errors.senderOrganisation}
                  className="h-12 min-h-11 text-base dark:bg-input/30"
                />
                <FieldError message={errors.senderOrganisation} />
              </div>
            </FormSection>

            <FormSection
              title="What needs transporting?"
              description="Choose the job type and the items being collected."
            >
              <JobTypeChoice
                value={form.jobType}
                onChange={handleJobTypeChange}
                error={errors.jobType}
              />
              {!isMilk ? (
                <>
                  <SearchableSelectField
                    id="contents"
                    label="Contents"
                    value={form.contents || null}
                    onChange={(value) => {
                      const next = value ?? "";
                      updateField("contents", next);
                      if (!isOtherContents(next)) {
                        updateField("otherContents", "");
                      }
                    }}
                    options={standardJobContents(jobContents ?? []).map(
                      (entry) => ({
                        value: entry.name,
                        label: entry.name,
                      }),
                    )}
                    placeholder={
                      jobContents === null && !contentsError
                        ? "Loading…"
                        : "Choose the contents"
                    }
                    error={errors.contents}
                    emptyMessage={
                      jobContents !== null && !contentsError
                        ? NO_JOB_CONTENTS_MESSAGE
                        : undefined
                    }
                  />
                  {isOtherContents(form.contents) ? (
                    <div className="space-y-2">
                      <Label htmlFor="other-contents">
                        Describe the contents
                      </Label>
                      <Input
                        id="other-contents"
                        value={form.otherContents}
                        onChange={(event) =>
                          updateField("otherContents", event.target.value)
                        }
                        aria-invalid={!!errors.otherContents}
                        className="h-11 text-base dark:bg-input/30"
                        placeholder="What is being moved?"
                      />
                      <FieldError message={errors.otherContents} />
                    </div>
                  ) : null}
                  {contentsError ? (
                    <div className="flex flex-wrap items-center gap-3">
                      <p
                        role="alert"
                        className="text-base font-medium text-bb-error"
                      >
                        {contentsError}
                      </p>
                      <Button
                        type="button"
                        variant="outline"
                        className="h-11 min-h-11 rounded-bb-button px-4"
                        onClick={() => setContentsReload((count) => count + 1)}
                      >
                        Try again
                      </Button>
                    </div>
                  ) : null}
                </>
              ) : null}
              {isMilk ? (
                <MilkSection
                  amount={form.milkAmount}
                  unit={form.milkUnit}
                  onAmountChange={(value) => updateField("milkAmount", value)}
                  onUnitChange={(unit) => updateField("milkUnit", unit)}
                  motherInvolved={form.motherInvolved}
                  onMotherInvolvedChange={handleMotherInvolvedChange}
                  isBereavement={form.isBereavement}
                  onBereavementChange={(value) =>
                    updateField("isBereavement", value)
                  }
                  error={errors.milkAmount}
                  bereavementError={errors.isBereavement}
                />
              ) : null}
            </FormSection>

            <FormSection
              title="Where are we collecting from?"
              description="Choose the hospital or address, then add any instructions."
            >
              <PlaceLocationField
                id="collection-location"
                label="Collect from"
                value={form.collection}
                onChange={(next) => handlePlaceChange("collection", next)}
                error={errors.collection}
                lookup={placesLookup}
                allowLocationShare
              />
              {isMilk && form.motherInvolved === "yes" ? (
                <div className="space-y-3 rounded-xl bg-bb-gray-50 p-4 dark:bg-bb-gray-900/40">
                  <p className="text-base text-bb-gray-600 dark:text-bb-gray-300">
                    These details are separate from the caller&apos;s and will
                    be used to agree collection with the mother.
                  </p>
                  <MotherContactSection
                    name={form.motherName}
                    phone={form.motherPhone}
                    secondaryPhone={form.motherSecondaryPhone}
                    onChange={updateField}
                    errors={errors}
                  />
                </div>
              ) : null}
              <InstructionsField
                id="collection-notes"
                label="Collection instructions"
                hint="For example, which department to visit or where to park."
                value={form.collectionNotes}
                onChange={(value) => updateField("collectionNotes", value)}
                error={errors.collectionNotes}
              />
              <SearchableSelectField
                id="collection-blood-bike-group"
                label="Blood bike group (optional)"
                hint="Only when collecting from another blood bike group."
                value={form.collectionBloodBikeGroupId}
                onChange={(value) =>
                  updateField("collectionBloodBikeGroupId", value)
                }
                options={(bloodBikeGroups ?? []).map((entry) => ({
                  value: entry.id,
                  label: entry.name,
                }))}
                placeholder={
                  bloodBikeGroups === null && !bloodBikeGroupsError
                    ? "Loading…"
                    : "No blood bike group"
                }
                changeLabel="Clear"
                error={errors.collectionBloodBikeGroupId}
                emptyMessage={
                  bloodBikeGroups !== null && !bloodBikeGroupsError
                    ? NO_BLOOD_BIKE_GROUPS_MESSAGE
                    : undefined
                }
              />
              {bloodBikeGroupsError ? (
                <div className="flex flex-wrap items-center gap-3">
                  <p
                    role="alert"
                    className="text-base font-medium text-bb-error"
                  >
                    {bloodBikeGroupsError}
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    className="h-11 rounded-bb-button px-4"
                    onClick={() =>
                      setBloodBikeGroupsReload((count) => count + 1)
                    }
                  >
                    Try again
                  </Button>
                </div>
              ) : null}
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="collection-date">Collection date</Label>
                  <Input
                    id="collection-date"
                    type="date"
                    value={form.collectionDate}
                    onChange={(event) =>
                      updateField("collectionDate", event.target.value)
                    }
                    aria-invalid={!!errors.collectionDate}
                    className="h-11 text-base dark:bg-input/30"
                  />
                  <FieldError message={errors.collectionDate} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="collection-time">
                    Collection time
                    {futureCollection || isMilk ? "" : " (optional)"}
                  </Label>
                  <Input
                    id="collection-time"
                    type="time"
                    value={form.collectionTime}
                    onChange={(event) =>
                      updateField("collectionTime", event.target.value)
                    }
                    aria-invalid={!!errors.collectionTime}
                    className="h-11 text-base dark:bg-input/30"
                  />
                  <FieldError message={errors.collectionTime} />
                </div>
              </div>
              {futureCollection ? (
                <SearchableSelectField
                  id="planned-rider"
                  label="Assigned rider (optional)"
                  hint="Any rider. They do not need to be logged on yet."
                  value={form.plannedRiderId}
                  onChange={(value) => updateField("plannedRiderId", value)}
                  options={(volunteers ?? []).map((rider) => ({
                    value: rider.id,
                    label: rider.name,
                  }))}
                  placeholder={
                    volunteers === null && !volunteersError
                      ? "Loading…"
                      : "No rider assigned"
                  }
                  changeLabel="Clear"
                  error={errors.plannedRiderId}
                  emptyMessage={
                    volunteers !== null && !volunteersError
                      ? "No riders are in the directory."
                      : undefined
                  }
                />
              ) : null}
              {futureCollection && volunteersError ? (
                <p role="alert" className="text-base font-medium text-bb-error">
                  {volunteersError}
                </p>
              ) : null}
              <div className="space-y-3">
                <ExpandableToggle
                  expanded={showCollectionEstimate}
                  onToggle={() =>
                    setShowCollectionEstimate((current) => !current)
                  }
                  label="Add an estimated collection time (optional)"
                />
                {showCollectionEstimate ? (
                  <EstimatedTimeField
                    id="estimated-collection"
                    label="Estimated collection time"
                    hint="This estimate is for the collection day. It is not an agreed or actual collection time."
                    value={form.estimatedCollection}
                    onChange={(value) =>
                      updateField("estimatedCollection", value)
                    }
                    error={errors.estimatedCollection}
                  />
                ) : null}
              </div>
            </FormSection>

            <FormSection
              title="Where are we delivering to?"
              description="Choose the destination and anything the rider needs to know."
            >
              <PlaceLocationField
                id="delivery-location"
                label="Deliver to"
                value={form.delivery}
                onChange={(next) => handlePlaceChange("delivery", next)}
                error={errors.delivery}
                lookup={placesLookup}
              />
              <InstructionsField
                id="delivery-notes"
                label="Delivery instructions"
                hint="For example, the ward, reception desk or entrance to use."
                value={form.deliveryNotes}
                onChange={(value) => updateField("deliveryNotes", value)}
                error={errors.deliveryNotes}
              />
              <SearchableSelectField
                id="delivery-blood-bike-group"
                label="Blood bike group (optional)"
                hint="Only when delivering to another blood bike group."
                value={form.deliveryBloodBikeGroupId}
                onChange={(value) =>
                  updateField("deliveryBloodBikeGroupId", value)
                }
                options={(bloodBikeGroups ?? []).map((entry) => ({
                  value: entry.id,
                  label: entry.name,
                }))}
                placeholder={
                  bloodBikeGroups === null && !bloodBikeGroupsError
                    ? "Loading…"
                    : "No blood bike group"
                }
                changeLabel="Clear"
                error={errors.deliveryBloodBikeGroupId}
                emptyMessage={
                  bloodBikeGroups !== null && !bloodBikeGroupsError
                    ? NO_BLOOD_BIKE_GROUPS_MESSAGE
                    : undefined
                }
              />
              <div className="space-y-3">
                <ExpandableToggle
                  expanded={showDeliveryEstimate}
                  onToggle={() =>
                    setShowDeliveryEstimate((current) => !current)
                  }
                  label="Add an estimated delivery time (optional)"
                />
                {showDeliveryEstimate ? (
                  <EstimatedTimeField
                    id="estimated-delivery"
                    label="Estimated delivery time"
                    hint="This estimate is for the collection day. Actual delivery time is recorded later."
                    value={form.estimatedDelivery}
                    onChange={(value) =>
                      updateField("estimatedDelivery", value)
                    }
                    error={errors.estimatedDelivery}
                  />
                ) : null}
              </div>
            </FormSection>

            <FormSection
              title="Service areas"
              description="Selected from the collection and delivery locations. Check they cover the journey."
            >
              <div id="service-areas" className="space-y-3">
                {selectedAreaLabels.length > 0 ? (
                  <ul className="space-y-1 text-base font-semibold text-bb-gray-900 dark:text-bb-gray-100">
                    {selectedAreaLabels.map((label) => (
                      <li key={label}>{label}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-base text-bb-gray-600 dark:text-bb-gray-300">
                    Choose locations to suggest the service areas.
                  </p>
                )}
                {autoPickHints(autoPicks, form.serviceAreas, serviceAreas).map(
                  (hint) => (
                    <p
                      key={hint}
                      role="status"
                      className="text-base text-bb-gray-600 dark:text-bb-gray-300"
                    >
                      {hint}
                    </p>
                  ),
                )}
                <ExpandableToggle
                  expanded={showServiceAreaEditor}
                  onToggle={() =>
                    setShowServiceAreaEditor((current) => !current)
                  }
                  label="Change service areas"
                />
                {showServiceAreaEditor ? (
                  <fieldset className="space-y-2">
                    <legend className="sr-only">Service area choices</legend>
                    {serviceAreas.map((area) => (
                      <label
                        key={area.code}
                        className="flex min-h-11 items-center gap-3 rounded-xl px-1 text-base font-medium text-bb-gray-900 dark:text-bb-gray-100"
                      >
                        <input
                          type="checkbox"
                          className="size-5 shrink-0 rounded border-bb-gray-300 accent-bb-cta"
                          checked={form.serviceAreas.includes(area.code)}
                          onChange={() => toggleServiceArea(area.code)}
                        />
                        {area.name}
                      </label>
                    ))}
                  </fieldset>
                ) : null}
                <FieldError message={errors.serviceAreas ?? areasError} />
              </div>
            </FormSection>

            <div className="space-y-6 lg:hidden">
              <JobSummary form={form} serviceAreas={serviceAreas} />
            </div>

            <div className="space-y-3 pb-8">
              <Button
                type="submit"
                disabled={submitting}
                className="h-14 min-h-14 w-full rounded-bb-button bg-bb-cta text-lg font-bold text-bb-white hover:bg-[#991B1B] sm:w-auto sm:min-w-56"
              >
                {createJobLabel(submitting)}
              </Button>
              <div>
                <button
                  type="button"
                  className="inline-flex min-h-11 items-center text-base font-semibold text-bb-navy underline-offset-2 hover:underline dark:text-bb-navy-light"
                  onClick={onCancel}
                >
                  Cancel
                </button>
              </div>
              <p className="text-base text-bb-gray-600 dark:text-bb-gray-300">
                Nothing is saved until you create the job. Check the summary
                before creating.
              </p>
            </div>
          </div>

          <aside className="hidden lg:block">
            <div className="sticky top-24">
              <JobSummary form={form} serviceAreas={serviceAreas} />
            </div>
          </aside>
        </div>
      </form>
    </div>
  );
}
