import { CalendarClock, Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";

import { FieldError } from "~/components/field-error";
import { MotherInvolvedChoice } from "~/components/mother-involved-choice";
import { PlaceLocationField } from "~/components/place-location-field";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Textarea } from "~/components/ui/textarea";
import { ApiError } from "~/lib/api-client";
import { useAuth } from "~/lib/auth";
import {
  type BloodBikeGroupOption,
  fetchBloodBikeGroups,
  selectableBloodBikeGroups,
} from "~/lib/blood-bike-groups";
import { canManageScheduledJobs } from "~/lib/capabilities";
import {
  fetchJobContents,
  isMilkContents,
  type JobContentOption,
  milkContentsName,
  selectableJobContents,
  standardJobContents,
} from "~/lib/job-contents";
import {
  isOtherContents as isOtherContentsName,
  JOB_TYPES,
  type JobType,
  MAX_MILK_MILLILITRES,
  type MotherInvolved,
  type PlaceLocation,
} from "~/lib/jobs";
import {
  createScheduledJobSchedule,
  deleteScheduledJobSchedule,
  describeRecurrence,
  fetchScheduledJobSchedules,
  hasAnyRecurrence,
  NO_SCHEDULED_JOBS_MESSAGE,
  normaliseWeekdaySlugs,
  type ScheduledJobSchedule,
  type ScheduledJobSchedulePayload,
  type ScheduleJob,
  scheduledJobScheduleErrorMessage,
  updateScheduledJobSchedule,
  type WeekdaySlug,
} from "~/lib/scheduled-job-schedules";
import { fetchServiceAreas, type ServiceAreaOption } from "~/lib/service-areas";
import { formatUkPhoneInput, isUkPhoneNumber } from "~/lib/validation";

import type { Route } from "./+types/operations.scheduled-jobs";

export function meta(_args: Route.MetaArgs) {
  return [{ title: "Scheduled runs — Plasma Controller" }];
}

/** A fixed job while it is being edited in the form, before conversion to the API shape. */
type JobDraft = {
  key: string;
  jobType: JobType;
  pickupTime: string;
  senderName: string;
  senderPhone: string;
  senderOrganisation: string;
  milkAmount: string;
  motherInvolved: MotherInvolved;
  motherName: string;
  motherPhone: string;
  motherSecondaryPhone: string;
  isBereavement: boolean;
  collection: PlaceLocation | null;
  collectionNotes: string;
  collectionBloodBikeGroupId: string;
  delivery: PlaceLocation | null;
  deliveryNotes: string;
  deliveryBloodBikeGroupId: string;
  contents: string;
  otherContents: string;
};

type ScheduleFormState = {
  name: string;
  serviceAreas: string[];
  runsDays: WeekdaySlug[];
  runsBankHolidays: boolean;
  runsOnDate: string;
  rotaTitle: string;
  jobs: JobDraft[];
};

const WEEKDAY_CHECKBOXES: ReadonlyArray<{ slug: WeekdaySlug; label: string }> =
  [
    { slug: "monday", label: "Mondays" },
    { slug: "tuesday", label: "Tuesdays" },
    { slug: "wednesday", label: "Wednesdays" },
    { slug: "thursday", label: "Thursdays" },
    { slug: "friday", label: "Fridays" },
    { slug: "saturday", label: "Saturdays" },
    { slug: "sunday", label: "Sundays" },
  ];

function newDraftKey(): string {
  return `draft-${Math.random().toString(36).slice(2)}-${Date.now()}`;
}

function emptyJobDraft(): JobDraft {
  return {
    key: newDraftKey(),
    jobType: "standard",
    pickupTime: "",
    senderName: "",
    senderPhone: "",
    senderOrganisation: "",
    milkAmount: "",
    motherInvolved: "yes",
    motherName: "",
    motherPhone: "",
    motherSecondaryPhone: "",
    isBereavement: false,
    collection: null,
    collectionNotes: "",
    collectionBloodBikeGroupId: "",
    delivery: null,
    deliveryNotes: "",
    deliveryBloodBikeGroupId: "",
    contents: "",
    otherContents: "",
  };
}

function emptyScheduleForm(): ScheduleFormState {
  return {
    name: "",
    serviceAreas: [],
    runsDays: [],
    runsBankHolidays: false,
    runsOnDate: "",
    rotaTitle: "",
    jobs: [emptyJobDraft()],
  };
}

function jobToDraft(job: ScheduleJob): JobDraft {
  return {
    key: job.id ?? newDraftKey(),
    jobType: job.jobType,
    pickupTime: job.pickupTime ?? "",
    senderName: job.sender.name,
    senderPhone: job.sender.phone,
    senderOrganisation: job.sender.organisation ?? "",
    milkAmount: job.milkMillilitres != null ? String(job.milkMillilitres) : "",
    motherInvolved: job.jobType === "milk" && !job.mother ? "no" : "yes",
    motherName: job.mother?.name ?? "",
    motherPhone: job.mother?.phone ?? "",
    motherSecondaryPhone: job.mother?.secondaryPhone ?? "",
    isBereavement: !!job.isBereavement,
    collection: {
      placeId: job.collection.placeId,
      address: job.collection.address,
      postcode: job.collection.postcode ?? null,
      latitude: job.collection.latitude,
      longitude: job.collection.longitude,
      ...(job.collection.what3words
        ? { what3words: job.collection.what3words }
        : {}),
    },
    collectionNotes: job.collection.notes ?? "",
    collectionBloodBikeGroupId: job.collection.bloodBikeGroupId ?? "",
    delivery: {
      placeId: job.delivery.placeId,
      address: job.delivery.address,
      postcode: job.delivery.postcode ?? null,
      latitude: job.delivery.latitude,
      longitude: job.delivery.longitude,
      ...(job.delivery.what3words
        ? { what3words: job.delivery.what3words }
        : {}),
    },
    deliveryNotes: job.delivery.notes ?? "",
    deliveryBloodBikeGroupId: job.delivery.bloodBikeGroupId ?? "",
    contents: job.contents,
    otherContents: job.otherContents ?? "",
  };
}

function scheduleToForm(schedule: ScheduledJobSchedule): ScheduleFormState {
  return {
    name: schedule.name,
    serviceAreas: schedule.serviceAreas,
    runsDays: normaliseWeekdaySlugs(schedule.recurrence.days),
    runsBankHolidays: schedule.recurrence.bankHolidays,
    runsOnDate: schedule.recurrence.onDate ?? "",
    rotaTitle: schedule.rotaTitle ?? "",
    jobs:
      schedule.jobs.length > 0
        ? schedule.jobs.map(jobToDraft)
        : [emptyJobDraft()],
  };
}

/** Client-side check mirroring the API so obvious mistakes are caught before submit. */
function draftProblems(form: ScheduleFormState): string[] {
  const problems: string[] = [];

  if (form.name.trim() === "") {
    problems.push("Enter a name for the recurring run.");
  }
  if (form.serviceAreas.length === 0) {
    problems.push("Choose at least one service area.");
  }
  if (
    !hasAnyRecurrence({
      days: form.runsDays,
      bankHolidays: form.runsBankHolidays,
      onDate: form.runsOnDate || null,
    })
  ) {
    problems.push(
      "Choose at least one day this run happens, or a single date.",
    );
  }
  if (form.jobs.length === 0) {
    problems.push("Add at least one fixed job.");
  }

  form.jobs.forEach((job, index) => {
    const label = `Job ${index + 1}`;
    if (job.pickupTime === "") {
      problems.push(`${label}: enter a pickup time.`);
    }
    if (job.senderName.trim() === "") {
      problems.push(`${label}: enter the sender's name.`);
    }
    if (!isUkPhoneNumber(job.senderPhone)) {
      problems.push(`${label}: enter a valid UK phone number for the sender.`);
    }
    if (!job.collection) {
      problems.push(`${label}: choose a collection location.`);
    }
    if (!job.delivery) {
      problems.push(`${label}: choose a delivery location.`);
    }
    if (job.contents.trim() === "") {
      problems.push(`${label}: choose the contents.`);
    }
    if (isOtherContentsName(job.contents) && job.otherContents.trim() === "") {
      problems.push(`${label}: describe the other contents.`);
    }
    if (job.jobType === "milk") {
      const amount = Number(job.milkAmount);
      if (!job.milkAmount || Number.isNaN(amount) || amount <= 0) {
        problems.push(`${label}: enter how much milk is being collected.`);
      }
      if (amount > MAX_MILK_MILLILITRES) {
        problems.push(`${label}: milk quantity is too large.`);
      }
    }
    if (job.jobType === "milk" && job.motherInvolved === "yes") {
      if (job.motherName.trim() === "") {
        problems.push(`${label}: enter the mother's name.`);
      }
      if (!isUkPhoneNumber(job.motherPhone)) {
        problems.push(
          `${label}: enter a valid UK phone number for the mother.`,
        );
      }
    }
  });

  return problems;
}

function draftToPayloadJob(job: JobDraft): ScheduleJob {
  const hasMother = job.jobType === "milk" && job.motherInvolved === "yes";
  return {
    jobType: job.jobType,
    pickupTime: job.pickupTime,
    sender: {
      name: job.senderName.trim(),
      phone: job.senderPhone,
      organisation: job.senderOrganisation.trim() || null,
    },
    mother: hasMother
      ? {
          name: job.motherName.trim(),
          phone: job.motherPhone,
          secondaryPhone: job.motherSecondaryPhone || null,
        }
      : null,
    milkMillilitres:
      job.jobType === "milk" && job.milkAmount
        ? Math.round(Number(job.milkAmount))
        : null,
    isBereavement: hasMother ? job.isBereavement : false,
    collection: {
      ...(job.collection as PlaceLocation),
      notes: job.collectionNotes.trim() || null,
      bloodBikeGroupId: job.collectionBloodBikeGroupId || null,
    },
    delivery: {
      ...(job.delivery as PlaceLocation),
      notes: job.deliveryNotes.trim() || null,
      bloodBikeGroupId: job.deliveryBloodBikeGroupId || null,
    },
    contents: job.contents,
    otherContents: isOtherContentsName(job.contents)
      ? job.otherContents.trim() || null
      : null,
  };
}

function formToPayload(form: ScheduleFormState): ScheduledJobSchedulePayload {
  return {
    name: form.name.trim(),
    serviceAreas: form.serviceAreas,
    runsDays: form.runsDays,
    runsBankHolidays: form.runsBankHolidays,
    runsOnDate: form.runsOnDate || null,
    rotaTitle: form.rotaTitle.trim() || null,
    jobs: form.jobs.map(draftToPayloadJob),
  };
}

/** Flattens a 422 body's field errors into readable bullet points. */
function apiValidationMessages(error: unknown): string[] {
  if (!(error instanceof ApiError) || error.status !== 422) {
    return [];
  }

  const body = error.body;
  if (typeof body !== "object" || body === null || !("errors" in body)) {
    return [];
  }

  const { errors } = body as { errors: unknown };
  if (typeof errors !== "object" || errors === null) {
    return [];
  }

  const messages: string[] = [];
  for (const value of Object.values(errors)) {
    if (Array.isArray(value)) {
      for (const message of value) {
        if (typeof message === "string") {
          messages.push(message);
        }
      }
    }
  }

  return messages;
}

const INPUT_CLASS = "h-11 text-base dark:bg-input/30";
const SELECT_CLASS =
  "h-11 w-full rounded-md border border-bb-gray-300 bg-bb-white px-3 text-base dark:border-bb-gray-600 dark:bg-input/30";

function JobTypeSelect({
  value,
  onChange,
}: {
  value: JobType;
  onChange: (value: JobType) => void;
}) {
  return (
    <select
      aria-label="Job type"
      className={SELECT_CLASS}
      value={value}
      onChange={(event) => onChange(event.target.value as JobType)}
    >
      {JOB_TYPES.map((type) => (
        <option key={type} value={type}>
          {type === "milk" ? "Milk" : "Standard"}
        </option>
      ))}
    </select>
  );
}

function ContentsSelect({
  value,
  onChange,
  contents,
}: {
  value: string;
  onChange: (value: string) => void;
  contents: JobContentOption[];
}) {
  return (
    <select
      aria-label="Contents"
      className={SELECT_CLASS}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      <option value="">Choose contents…</option>
      {contents.map((content) => (
        <option key={content.id} value={content.name}>
          {content.name}
        </option>
      ))}
    </select>
  );
}

function BloodBikeGroupSelect({
  value,
  onChange,
  groups,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  groups: { id: string; name: string }[];
  label: string;
}) {
  if (groups.length === 0) {
    return null;
  }

  return (
    <div className="space-y-2">
      <Label className="text-bb-gray-700 dark:text-bb-gray-300">{label}</Label>
      <select
        className={SELECT_CLASS}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">None</option>
        {groups.map((group) => (
          <option key={group.id} value={group.id}>
            {group.name}
          </option>
        ))}
      </select>
    </div>
  );
}

function JobDraftCard({
  job,
  index,
  onChange,
  onRemove,
  canRemove,
  contents,
  bloodBikeGroups,
}: {
  job: JobDraft;
  index: number;
  onChange: (next: JobDraft) => void;
  onRemove: () => void;
  canRemove: boolean;
  contents: JobContentOption[];
  bloodBikeGroups: { id: string; name: string }[];
}) {
  function set<K extends keyof JobDraft>(key: K, value: JobDraft[K]) {
    onChange({ ...job, [key]: value });
  }

  return (
    <Card className="rounded-bb-card border-0 bg-bb-white py-4 shadow-none ring-1 ring-bb-gray-200 dark:bg-card dark:ring-bb-gray-700">
      <CardContent className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-bb-gray-900 dark:text-bb-gray-100">
            Job {index + 1}
          </h3>
          {canRemove ? (
            <Button
              type="button"
              variant="outline"
              className="h-9 rounded-bb-button px-3"
              aria-label={`Remove job ${index + 1}`}
              onClick={onRemove}
            >
              <Trash2 className="size-4" />
            </Button>
          ) : null}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label className="text-bb-gray-700 dark:text-bb-gray-300">
              Job type
            </Label>
            <JobTypeSelect
              value={job.jobType}
              onChange={(value) => {
                if (value === "milk") {
                  onChange({
                    ...job,
                    jobType: "milk",
                    contents: milkContentsName(contents),
                    otherContents: "",
                  });
                  return;
                }
                onChange({
                  ...job,
                  jobType: "standard",
                  ...(isMilkContents(job.contents)
                    ? { contents: "", otherContents: "" }
                    : {}),
                });
              }}
            />
          </div>
          <div className="space-y-2">
            <Label
              htmlFor={`pickup-time-${job.key}`}
              className="text-bb-gray-700 dark:text-bb-gray-300"
            >
              Pickup time
            </Label>
            <Input
              id={`pickup-time-${job.key}`}
              type="time"
              required
              className={INPUT_CLASS}
              value={job.pickupTime}
              onChange={(event) => set("pickupTime", event.target.value)}
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label
              htmlFor={`sender-name-${job.key}`}
              className="text-bb-gray-700 dark:text-bb-gray-300"
            >
              Sender name
            </Label>
            <Input
              id={`sender-name-${job.key}`}
              className={INPUT_CLASS}
              value={job.senderName}
              onChange={(event) => set("senderName", event.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label
              htmlFor={`sender-phone-${job.key}`}
              className="text-bb-gray-700 dark:text-bb-gray-300"
            >
              Sender phone
            </Label>
            <Input
              id={`sender-phone-${job.key}`}
              className={INPUT_CLASS}
              value={job.senderPhone}
              onChange={(event) =>
                set("senderPhone", formatUkPhoneInput(event.target.value))
              }
            />
          </div>
        </div>
        <div className="space-y-2">
          <Label
            htmlFor={`sender-org-${job.key}`}
            className="text-bb-gray-700 dark:text-bb-gray-300"
          >
            Sender organisation (optional)
          </Label>
          <Input
            id={`sender-org-${job.key}`}
            className={INPUT_CLASS}
            value={job.senderOrganisation}
            onChange={(event) => set("senderOrganisation", event.target.value)}
          />
        </div>

        {job.jobType === "milk" ? (
          <div className="space-y-4 rounded-xl border border-bb-gray-200 p-3 dark:border-bb-gray-700">
            <div className="space-y-2">
              <Label
                htmlFor={`milk-amount-${job.key}`}
                className="text-bb-gray-700 dark:text-bb-gray-300"
              >
                Milk amount (ml)
              </Label>
              <Input
                id={`milk-amount-${job.key}`}
                type="number"
                min={1}
                max={MAX_MILK_MILLILITRES}
                className={INPUT_CLASS}
                value={job.milkAmount}
                onChange={(event) => set("milkAmount", event.target.value)}
              />
            </div>
            <MotherInvolvedChoice
              value={job.motherInvolved}
              onChange={(motherInvolved) =>
                onChange({
                  ...job,
                  motherInvolved,
                  ...(motherInvolved === "no" ? { isBereavement: false } : {}),
                })
              }
            />
            {job.motherInvolved === "yes" ? (
              <>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label
                      htmlFor={`mother-name-${job.key}`}
                      className="text-bb-gray-700 dark:text-bb-gray-300"
                    >
                      Mother's name
                    </Label>
                    <Input
                      id={`mother-name-${job.key}`}
                      className={INPUT_CLASS}
                      value={job.motherName}
                      onChange={(event) =>
                        set("motherName", event.target.value)
                      }
                    />
                  </div>
                  <div className="space-y-2">
                    <Label
                      htmlFor={`mother-phone-${job.key}`}
                      className="text-bb-gray-700 dark:text-bb-gray-300"
                    >
                      Mother's phone
                    </Label>
                    <Input
                      id={`mother-phone-${job.key}`}
                      className={INPUT_CLASS}
                      value={job.motherPhone}
                      onChange={(event) =>
                        set(
                          "motherPhone",
                          formatUkPhoneInput(event.target.value),
                        )
                      }
                    />
                  </div>
                </div>
                <label className="flex min-h-11 items-center gap-3 text-base font-medium text-bb-gray-900 dark:text-bb-gray-100">
                  <input
                    type="checkbox"
                    className="size-5 shrink-0 rounded border-bb-gray-300 accent-bb-cta"
                    checked={job.isBereavement}
                    onChange={(event) =>
                      set("isBereavement", event.target.checked)
                    }
                  />
                  Bereavement job
                </label>
              </>
            ) : null}
          </div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-3">
            <PlaceLocationField
              id={`collection-${job.key}`}
              label="Collection location"
              value={job.collection}
              onChange={(value) => set("collection", value)}
            />
            <Textarea
              placeholder="Collection notes (optional)"
              value={job.collectionNotes}
              onChange={(event) => set("collectionNotes", event.target.value)}
            />
            <BloodBikeGroupSelect
              label="Collection handoff (optional)"
              value={job.collectionBloodBikeGroupId}
              onChange={(value) => set("collectionBloodBikeGroupId", value)}
              groups={bloodBikeGroups}
            />
          </div>
          <div className="space-y-3">
            <PlaceLocationField
              id={`delivery-${job.key}`}
              label="Delivery location"
              value={job.delivery}
              onChange={(value) => set("delivery", value)}
            />
            <Textarea
              placeholder="Delivery notes (optional)"
              value={job.deliveryNotes}
              onChange={(event) => set("deliveryNotes", event.target.value)}
            />
            <BloodBikeGroupSelect
              label="Delivery handoff (optional)"
              value={job.deliveryBloodBikeGroupId}
              onChange={(value) => set("deliveryBloodBikeGroupId", value)}
              groups={bloodBikeGroups}
            />
          </div>
        </div>

        {job.jobType !== "milk" ? (
          <>
            <div className="space-y-2">
              <Label className="text-bb-gray-700 dark:text-bb-gray-300">
                Contents
              </Label>
              <ContentsSelect
                value={job.contents}
                onChange={(value) => set("contents", value)}
                contents={standardJobContents(contents)}
              />
            </div>
            {isOtherContentsName(job.contents) ? (
              <div className="space-y-2">
                <Label
                  htmlFor={`other-contents-${job.key}`}
                  className="text-bb-gray-700 dark:text-bb-gray-300"
                >
                  Describe the other contents
                </Label>
                <Input
                  id={`other-contents-${job.key}`}
                  className={INPUT_CLASS}
                  value={job.otherContents}
                  onChange={(event) => set("otherContents", event.target.value)}
                />
              </div>
            ) : null}
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}

function ScheduleForm({
  form,
  onChange,
  serviceAreas,
  contents,
  bloodBikeGroups,
}: {
  form: ScheduleFormState;
  onChange: (next: ScheduleFormState) => void;
  serviceAreas: ServiceAreaOption[];
  contents: JobContentOption[];
  bloodBikeGroups: { id: string; name: string }[];
}) {
  function set<K extends keyof ScheduleFormState>(
    key: K,
    value: ScheduleFormState[K],
  ) {
    onChange({ ...form, [key]: value });
  }

  function toggleArea(code: string) {
    set(
      "serviceAreas",
      form.serviceAreas.includes(code)
        ? form.serviceAreas.filter((value) => value !== code)
        : [...form.serviceAreas, code],
    );
  }

  function toggleDay(slug: WeekdaySlug) {
    const next = form.runsDays.includes(slug)
      ? form.runsDays.filter((day) => day !== slug)
      : [...form.runsDays, slug];
    set("runsDays", normaliseWeekdaySlugs(next));
  }

  function updateJob(index: number, next: JobDraft) {
    set(
      "jobs",
      form.jobs.map((job, i) => (i === index ? next : job)),
    );
  }

  function removeJob(index: number) {
    set(
      "jobs",
      form.jobs.filter((_, i) => i !== index),
    );
  }

  function addJob() {
    set("jobs", [...form.jobs, emptyJobDraft()]);
  }

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Label
          htmlFor="schedule-name"
          className="text-bb-gray-700 dark:text-bb-gray-300"
        >
          Name
        </Label>
        <Input
          id="schedule-name"
          className={INPUT_CLASS}
          placeholder="e.g. Weekday morning milk run"
          value={form.name}
          onChange={(event) => set("name", event.target.value)}
        />
      </div>

      <div className="space-y-2">
        <Label className="text-bb-gray-700 dark:text-bb-gray-300">
          Service areas
        </Label>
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
                onChange={() => toggleArea(area.code)}
              />
              {area.name}
            </label>
          ))}
        </fieldset>
      </div>

      <div className="space-y-2">
        <Label className="text-bb-gray-700 dark:text-bb-gray-300">
          When this run happens
        </Label>
        <fieldset className="space-y-1">
          <legend className="sr-only">Weekdays</legend>
          {WEEKDAY_CHECKBOXES.map(({ slug, label }) => (
            <label
              key={slug}
              className="flex min-h-11 items-center gap-3 text-base font-medium text-bb-gray-900 dark:text-bb-gray-100"
            >
              <input
                type="checkbox"
                className="size-5 shrink-0 rounded border-bb-gray-300 accent-bb-cta"
                checked={form.runsDays.includes(slug)}
                onChange={() => toggleDay(slug)}
              />
              {label}
            </label>
          ))}
          <label className="flex min-h-11 items-center gap-3 text-base font-medium text-bb-gray-900 dark:text-bb-gray-100">
            <input
              type="checkbox"
              className="size-5 shrink-0 rounded border-bb-gray-300 accent-bb-cta"
              checked={form.runsBankHolidays}
              onChange={(event) =>
                set("runsBankHolidays", event.target.checked)
              }
            />
            Bank holidays
          </label>
        </fieldset>
        <div className="space-y-2">
          <Label
            htmlFor="schedule-on-date"
            className="text-bb-gray-700 dark:text-bb-gray-300"
          >
            Plus a single extra date (optional)
          </Label>
          <Input
            id="schedule-on-date"
            type="date"
            className={`${INPUT_CLASS} w-fit`}
            value={form.runsOnDate}
            onChange={(event) => set("runsOnDate", event.target.value)}
          />
        </div>
      </div>

      <div className="space-y-2">
        <Label
          htmlFor="schedule-rota-title"
          className="text-bb-gray-700 dark:text-bb-gray-300"
        >
          Three Rings rota name (must match exactly, ignoring case)
        </Label>
        <Input
          id="schedule-rota-title"
          className={INPUT_CLASS}
          aria-describedby="schedule-rota-title-hint"
          value={form.rotaTitle}
          onChange={(event) => set("rotaTitle", event.target.value)}
        />
        <p
          id="schedule-rota-title-hint"
          className="text-sm text-bb-gray-500 dark:text-bb-gray-400"
        >
          At 00:01 on each run day, the jobs are created and assigned to the one
          rider on this rota. Without a rota name, the run is never created
          automatically.
        </p>
      </div>

      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <Label className="text-bb-gray-700 dark:text-bb-gray-300">
            Fixed jobs
          </Label>
          <Button
            type="button"
            variant="outline"
            className="h-9 rounded-bb-button px-3"
            onClick={addJob}
          >
            <Plus className="size-4" />
            Add job
          </Button>
        </div>
        {form.jobs.map((job, index) => (
          <JobDraftCard
            key={job.key}
            job={job}
            index={index}
            onChange={(next) => updateJob(index, next)}
            onRemove={() => removeJob(index)}
            canRemove={form.jobs.length > 1}
            contents={contents}
            bloodBikeGroups={bloodBikeGroups}
          />
        ))}
      </div>
    </div>
  );
}

export default function OperationsScheduledJobsPage() {
  const { activeRole } = useAuth();
  const canManage = canManageScheduledJobs(activeRole);

  const [schedules, setSchedules] = useState<ScheduledJobSchedule[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [serviceAreas, setServiceAreas] = useState<ServiceAreaOption[]>([]);
  const [contents, setContents] = useState<JobContentOption[]>([]);
  const [bloodBikeGroups, setBloodBikeGroups] = useState<
    BloodBikeGroupOption[]
  >([]);

  const [mode, setMode] = useState<"list" | "create" | "edit">("list");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<ScheduleFormState>(emptyScheduleForm());
  const [formProblems, setFormProblems] = useState<string[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: reloadKey only exists to re-run this fetch ("Try again").
  useEffect(() => {
    if (!canManage) {
      return;
    }

    let cancelled = false;
    setIsLoading(true);

    void Promise.all([
      fetchScheduledJobSchedules(),
      fetchServiceAreas(),
      fetchJobContents(),
      fetchBloodBikeGroups(),
    ])
      .then(([nextSchedules, nextAreas, nextContents, nextGroups]) => {
        if (!cancelled) {
          setSchedules(nextSchedules);
          setServiceAreas(nextAreas);
          setContents(selectableJobContents(nextContents));
          setBloodBikeGroups(selectableBloodBikeGroups(nextGroups));
          setLoadError(null);
        }
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setLoadError(
            scheduledJobScheduleErrorMessage(
              caught,
              "Unable to load scheduled runs.",
            ),
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [canManage, reloadKey]);

  function startCreate() {
    setForm(emptyScheduleForm());
    setFormProblems([]);
    setFormError(null);
    setEditingId(null);
    setMode("create");
  }

  function startEdit(schedule: ScheduledJobSchedule) {
    setForm(scheduleToForm(schedule));
    setFormProblems([]);
    setFormError(null);
    setEditingId(schedule.id);
    setMode("edit");
  }

  function cancelForm() {
    setMode("list");
    setEditingId(null);
    setFormProblems([]);
    setFormError(null);
  }

  async function handleSave() {
    const problems = draftProblems(form);
    if (problems.length > 0) {
      setFormProblems(problems);
      return;
    }

    setFormProblems([]);
    setFormError(null);
    setSaving(true);

    try {
      const payload = formToPayload(form);
      if (mode === "edit" && editingId) {
        const updated = await updateScheduledJobSchedule(editingId, payload);
        setSchedules((current) =>
          current.map((schedule) =>
            schedule.id === updated.id ? updated : schedule,
          ),
        );
        setStatusMessage(`Saved ${updated.name}.`);
      } else {
        const created = await createScheduledJobSchedule(payload);
        setSchedules((current) => [...current, created]);
        setStatusMessage(`Added ${created.name}.`);
      }
      setMode("list");
      setEditingId(null);
    } catch (caught: unknown) {
      const apiProblems = apiValidationMessages(caught);
      if (apiProblems.length > 0) {
        setFormProblems(apiProblems);
      } else {
        setFormError(
          scheduledJobScheduleErrorMessage(
            caught,
            "Unable to save the scheduled run.",
          ),
        );
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(schedule: ScheduledJobSchedule) {
    setStatusMessage(null);
    setLoadError(null);

    try {
      const updated = await updateScheduledJobSchedule(schedule.id, {
        active: !schedule.active,
      });
      setSchedules((current) =>
        current.map((entry) => (entry.id === updated.id ? updated : entry)),
      );
      setStatusMessage(
        updated.active
          ? `Reactivated ${updated.name}.`
          : `Deactivated ${updated.name}.`,
      );
    } catch (caught: unknown) {
      setLoadError(
        scheduledJobScheduleErrorMessage(
          caught,
          "Unable to update the scheduled run.",
        ),
      );
    }
  }

  async function handleDelete(schedule: ScheduledJobSchedule) {
    if (
      typeof window !== "undefined" &&
      !window.confirm(`Delete "${schedule.name}"? This cannot be undone.`)
    ) {
      return;
    }

    setStatusMessage(null);
    setLoadError(null);

    try {
      await deleteScheduledJobSchedule(schedule.id);
      setSchedules((current) =>
        current.filter((entry) => entry.id !== schedule.id),
      );
      setStatusMessage(`Deleted ${schedule.name}.`);
    } catch (caught: unknown) {
      setLoadError(
        scheduledJobScheduleErrorMessage(
          caught,
          "Unable to delete the scheduled run.",
        ),
      );
    }
  }

  if (!canManage) {
    return (
      <div className="space-y-4 px-5 py-6">
        <h1 className="text-2xl font-extrabold text-bb-gray-900 dark:text-bb-gray-100">
          Operations
        </h1>
        <p className="text-sm text-bb-gray-600 dark:text-bb-gray-300">
          You do not have permission to manage scheduled runs.
        </p>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="space-y-4 px-5 pb-5 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <CalendarClock className="size-6 text-bb-cta dark:text-primary" />
              <h2 className="text-xl font-bold text-bb-gray-900 dark:text-bb-gray-100">
                Scheduled runs
              </h2>
            </div>
            <p className="mt-1 text-sm text-bb-gray-500 dark:text-bb-gray-400">
              Recurring job templates. A controller instantiates each run onto
              the board when it is due; this screen only manages the schedule.
            </p>
          </div>
          {mode === "list" ? (
            <Button
              type="button"
              className="h-11 rounded-bb-button px-4"
              onClick={startCreate}
            >
              <Plus className="size-4" />
              Add scheduled run
            </Button>
          ) : null}
        </div>

        {loadError ? (
          <div className="flex flex-wrap items-center gap-3">
            <p role="alert" className="text-sm font-medium text-bb-error">
              {loadError}
            </p>
            <Button
              type="button"
              variant="outline"
              className="h-11 rounded-bb-button px-4"
              disabled={isLoading}
              onClick={() => setReloadKey((count) => count + 1)}
            >
              Try again
            </Button>
          </div>
        ) : null}

        {statusMessage ? (
          <p role="status" className="text-sm font-medium text-bb-success">
            {statusMessage}
          </p>
        ) : null}

        {mode === "list" ? (
          <>
            {isLoading ? (
              <p className="text-sm text-bb-gray-500 dark:text-bb-gray-400">
                Loading scheduled runs…
              </p>
            ) : null}

            {!isLoading && !loadError && schedules.length === 0 ? (
              <p className="text-sm text-bb-gray-500 dark:text-bb-gray-400">
                {NO_SCHEDULED_JOBS_MESSAGE}
              </p>
            ) : null}

            <ul className="space-y-3">
              {schedules.map((schedule) => (
                <li key={schedule.id}>
                  <Card className="rounded-bb-card border-0 bg-bb-white py-4 shadow-none ring-1 ring-bb-gray-200 dark:bg-card dark:ring-bb-gray-700">
                    <CardContent className="space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-base font-semibold text-bb-gray-900 dark:text-bb-gray-100">
                              {schedule.name}
                            </span>
                            {schedule.active ? null : (
                              <Badge variant="secondary">Inactive</Badge>
                            )}
                          </div>
                          <p className="mt-1 text-sm text-bb-gray-600 dark:text-bb-gray-300">
                            {describeRecurrence(schedule.recurrence)}
                          </p>
                          <p className="mt-1 text-sm text-bb-gray-500 dark:text-bb-gray-400">
                            {schedule.serviceAreas
                              .map(
                                (code) =>
                                  serviceAreas.find(
                                    (area) => area.code === code,
                                  )?.name ?? code,
                              )
                              .join(", ")}{" "}
                            · {schedule.jobs.length}{" "}
                            {schedule.jobs.length === 1 ? "job" : "jobs"}
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            className="h-9 rounded-bb-button px-3"
                            onClick={() => startEdit(schedule)}
                          >
                            Edit
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            className="h-9 rounded-bb-button px-3"
                            onClick={() => void handleToggleActive(schedule)}
                          >
                            {schedule.active ? "Deactivate" : "Reactivate"}
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            className="h-9 rounded-bb-button px-3"
                            aria-label={`Delete ${schedule.name}`}
                            onClick={() => void handleDelete(schedule)}
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <div className="space-y-4">
            <ScheduleForm
              form={form}
              onChange={setForm}
              serviceAreas={serviceAreas}
              contents={contents}
              bloodBikeGroups={bloodBikeGroups}
            />

            {formProblems.length > 0 ? (
              <ul className="space-y-1">
                {formProblems.map((problem) => (
                  <li key={problem}>
                    <FieldError message={problem} />
                  </li>
                ))}
              </ul>
            ) : null}
            {formError ? <FieldError message={formError} /> : null}

            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                disabled={saving}
                className="h-11 rounded-bb-button px-4"
                onClick={() => void handleSave()}
              >
                {saving ? "Saving…" : "Save scheduled run"}
              </Button>
              <Button
                type="button"
                variant="outline"
                className="h-11 rounded-bb-button px-4"
                onClick={cancelForm}
              >
                Cancel
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
