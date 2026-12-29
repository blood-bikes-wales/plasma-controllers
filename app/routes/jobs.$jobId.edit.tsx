import { ArrowLeft } from "lucide-react";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Link,
  useBlocker,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router";
import { FieldError } from "~/components/field-error";
import { MotherInvolvedChoice } from "~/components/mother-involved-choice";
import { PlaceLocationField } from "~/components/place-location-field";
import { SearchableSelectField } from "~/components/searchable-select-field";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Textarea } from "~/components/ui/textarea";
import { useAuth } from "~/lib/auth";
import {
  type BloodBikeGroupOption,
  fetchBloodBikeGroups,
  NO_BLOOD_BIKE_GROUPS_MESSAGE,
  selectableBloodBikeGroups,
} from "~/lib/blood-bike-groups";
import { canManageJobs } from "~/lib/capabilities";
import { fetchJobContents, isMilkContents } from "~/lib/job-contents";
import {
  buildUpdatePayload,
  draftFromJob,
  draftIsDirty,
  draftNeedsCorrectionReason,
  type JobEditDraft,
  parseJobEditFocus,
} from "~/lib/job-edit";
import {
  type BloodBikeGroupRef,
  type DeliveryJob,
  fetchJobById,
  isAfterToday,
  isJobEditConflict,
  isOtherContents,
  jobErrorMessage,
  type MilkUnit,
  milkAmountToMillilitres,
  millilitresToMilkAmount,
  updateDeliveryJob,
} from "~/lib/jobs";
import { fetchServiceAreas, type ServiceAreaOption } from "~/lib/service-areas";
import { fetchVolunteers, type RiderOption } from "~/lib/shifts";
import { cn } from "~/lib/utils";
import { formatUkPhoneInput } from "~/lib/validation";

import type { Route } from "./+types/jobs.$jobId.edit";

export function meta({ params }: Route.MetaArgs) {
  return [{ title: `Edit job ${params.jobId} — Plasma Controller` }];
}

const SECTION_CLASS =
  "scroll-mt-24 space-y-4 rounded-bb-card bg-bb-white p-5 ring-1 ring-bb-gray-200 dark:bg-card dark:ring-bb-gray-700";

const LABEL_CLASS =
  "text-base font-medium text-bb-gray-900 dark:text-bb-gray-100";

const INPUT_CLASS = "min-h-12 text-lg";

/**
 * Picker for an optional journey-end handoff. Keeps a retired group that is
 * already on the job selectable until the controller clears or replaces it.
 */
function BloodBikeGroupField({
  id,
  label,
  hint,
  value,
  groups,
  current,
  error,
  onChange,
}: {
  id: string;
  label: string;
  hint: string;
  value: string | null;
  groups: BloodBikeGroupOption[];
  current: BloodBikeGroupRef | null | undefined;
  error?: string;
  onChange: (next: BloodBikeGroupRef | null) => void;
}) {
  const options = [...groups];
  if (current && !options.some((entry) => entry.id === current.id)) {
    options.unshift({ id: current.id, name: current.name });
  }

  return (
    <SearchableSelectField
      id={id}
      label={label}
      hint={hint}
      value={value}
      onChange={(nextId) => {
        if (!nextId) {
          onChange(null);
          return;
        }
        const match = options.find((entry) => entry.id === nextId);
        onChange(match ? { id: match.id, name: match.name } : null);
      }}
      options={options.map((entry) => ({
        value: entry.id,
        label: entry.name,
      }))}
      placeholder="No blood bike group"
      changeLabel="Clear"
      error={error}
      emptyMessage={
        options.length === 0 ? NO_BLOOD_BIKE_GROUPS_MESSAGE : undefined
      }
    />
  );
}

function riderOptions(
  volunteers: RiderOption[],
  job: DeliveryJob | null,
  selectedId: string | null,
): { value: string; label: string }[] {
  const options = volunteers.map((rider) => ({
    value: rider.id,
    label: rider.name,
  }));
  const current = job?.plannedRider;
  if (
    selectedId &&
    current &&
    current.id === selectedId &&
    !options.some((option) => option.value === current.id)
  ) {
    options.unshift({ value: current.id, label: current.name });
  }

  return options;
}

export default function JobEditPage() {
  const { jobId = "" } = useParams();
  const [searchParams] = useSearchParams();
  const focus = parseJobEditFocus(searchParams.get("focus"));
  const navigate = useNavigate();
  const { status, activeRole } = useAuth();
  const canManage = canManageJobs(activeRole);

  const [job, setJob] = useState<DeliveryJob | null>(null);
  const [draft, setDraft] = useState<JobEditDraft | null>(null);
  const [serviceAreas, setServiceAreas] = useState<ServiceAreaOption[]>([]);
  const [contentsOptions, setContentsOptions] = useState<string[]>([]);
  const [bloodBikeGroups, setBloodBikeGroups] = useState<
    BloodBikeGroupOption[]
  >([]);
  const [volunteers, setVolunteers] = useState<RiderOption[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [allowLeave, setAllowLeave] = useState(false);
  const allowLeaveRef = useRef(false);

  const detailsId = useId();
  const collectionId = useId();
  const deliveryId = useId();

  const load = useCallback(async () => {
    const [nextJob, areas, contents, groups, riders] = await Promise.all([
      fetchJobById(jobId),
      fetchServiceAreas(),
      fetchJobContents(),
      fetchBloodBikeGroups(),
      fetchVolunteers().catch(() => [] as RiderOption[]),
    ]);
    setJob(nextJob);
    setDraft(nextJob ? draftFromJob(nextJob) : null);
    setServiceAreas(areas);
    setContentsOptions(contents.map((entry) => entry.name));
    setBloodBikeGroups(selectableBloodBikeGroups(groups));
    setVolunteers(riders);
  }, [jobId]);

  useEffect(() => {
    if (status !== "authenticated") {
      return;
    }

    let cancelled = false;
    setIsLoading(true);
    setLoadError(null);
    void load()
      .catch((caught: unknown) => {
        if (!cancelled) {
          setLoadError(jobErrorMessage(caught, "Unable to load job."));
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
  }, [load, status]);

  useEffect(() => {
    if (isLoading || !draft) {
      return;
    }

    let id = detailsId;
    if (focus === "collection") {
      id = collectionId;
    }
    if (focus === "delivery") {
      id = deliveryId;
    }
    document.getElementById(id)?.scrollIntoView({ block: "start" });
  }, [collectionId, deliveryId, detailsId, draft, focus, isLoading]);

  const dirty = useMemo(() => {
    if (!job || !draft) {
      return false;
    }

    return draftIsDirty(job, draft);
  }, [draft, job]);

  const needsReason = useMemo(() => {
    if (!job || !draft) {
      return false;
    }

    return draftNeedsCorrectionReason(job, draft);
  }, [draft, job]);

  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty &&
      !allowLeave &&
      !allowLeaveRef.current &&
      currentLocation.pathname !== nextLocation.pathname,
  );

  useEffect(() => {
    if (!dirty) {
      return;
    }

    function onBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }

    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  function patchDraft(update: Partial<JobEditDraft>) {
    setDraft((current) => (current ? { ...current, ...update } : current));
    setSaveError(null);
    setFieldErrors({});
  }

  async function handleSave() {
    if (!job || !draft || isSaving) {
      return;
    }

    const validated = buildUpdatePayload(job, draft);
    if (!validated.payload) {
      setFieldErrors(validated.errors);
      setSaveError(
        validated.errors.job ?? "Check the highlighted fields and try again.",
      );
      return;
    }

    setIsSaving(true);
    setSaveError(null);
    setFieldErrors({});
    try {
      const updated = await updateDeliveryJob(job.id, validated.payload);
      allowLeaveRef.current = true;
      setAllowLeave(true);
      setJob(updated);
      setDraft(draftFromJob(updated));
      void navigate(`/jobs/${encodeURIComponent(updated.id)}`, {
        replace: true,
      });
    } catch (caught: unknown) {
      if (isJobEditConflict(caught)) {
        setSaveError(
          "Someone else changed this job. Your edits are still here — reload the job to see their changes, or save again after refreshing.",
        );
        return;
      }

      setSaveError(jobErrorMessage(caught, "Unable to save these changes."));
    } finally {
      setIsSaving(false);
    }
  }

  if (!canManage) {
    return (
      <p role="alert" className="py-12 text-center text-base text-bb-error">
        You do not have permission to edit jobs.
      </p>
    );
  }

  if (isLoading) {
    return (
      <p className="py-12 text-center text-base text-bb-gray-500">
        Loading editor…
      </p>
    );
  }

  if (loadError) {
    return (
      <p role="alert" className="py-12 text-center text-base text-bb-error">
        {loadError}
      </p>
    );
  }

  if (!job || !draft) {
    return (
      <div className="mx-auto max-w-3xl space-y-4 text-center">
        <p className="text-base text-bb-gray-500">Job not found.</p>
        <Button render={<Link to="/jobs" />} nativeButton={false}>
          Back to jobs
        </Button>
      </div>
    );
  }

  const backTo = `/jobs/${encodeURIComponent(job.id)}`;

  return (
    <div className="mx-auto max-w-3xl space-y-6 pb-28">
      <div>
        <Link
          to={backTo}
          className="inline-flex items-center gap-2 text-base font-semibold text-bb-cta hover:underline dark:text-primary"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Back to job
        </Link>
      </div>

      <header className="space-y-1">
        <h1 className="text-[1.75rem] font-extrabold text-bb-gray-900 dark:text-bb-gray-100">
          Edit {job.reference}
        </h1>
        <p className="text-base text-bb-gray-600 dark:text-bb-gray-300">
          Change the details below, then save. Nothing is updated until you
          press Save changes.
        </p>
      </header>

      {blocker.state === "blocked" ? (
        <div
          role="alertdialog"
          aria-labelledby="unsaved-title"
          className="rounded-bb-card bg-bb-warning-light p-4 ring-1 ring-bb-warning dark:bg-bb-warning/20"
        >
          <p
            id="unsaved-title"
            className="text-base font-semibold text-bb-gray-900 dark:text-bb-gray-100"
          >
            You have unsaved changes
          </p>
          <p className="mt-1 text-base text-bb-gray-700 dark:text-bb-gray-200">
            Leave without saving, or stay on this page.
          </p>
          <div className="mt-3 flex flex-wrap gap-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => blocker.reset?.()}
            >
              Stay
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => blocker.proceed?.()}
            >
              Leave without saving
            </Button>
          </div>
        </div>
      ) : null}

      <section
        id={detailsId}
        className={SECTION_CLASS}
        aria-labelledby={`${detailsId}-heading`}
      >
        <h2
          id={`${detailsId}-heading`}
          className="text-xl font-bold text-bb-gray-900 dark:text-bb-gray-100"
        >
          Job details
        </h2>

        <div className="space-y-2">
          <Label className={LABEL_CLASS}>Job type</Label>
          <div className="flex flex-wrap gap-4">
            {(
              [
                { value: "standard", label: "Standard" },
                { value: "milk", label: "Milk" },
              ] as const
            ).map((option) => (
              <label
                key={option.value}
                className="flex min-h-11 items-center gap-3 text-lg text-bb-gray-900 dark:text-bb-gray-100"
              >
                <input
                  type="radio"
                  name="job-type"
                  className="size-5 accent-bb-cta"
                  checked={draft.jobType === option.value}
                  onChange={() => {
                    if (option.value === "milk") {
                      const milkName =
                        contentsOptions.find((name) => isMilkContents(name)) ??
                        "Milk";
                      patchDraft({
                        jobType: "milk",
                        contents: milkName,
                        otherContents: "",
                      });
                      return;
                    }
                    patchDraft({
                      jobType: "standard",
                      isBereavement: false,
                      ...(isMilkContents(draft.contents)
                        ? { contents: "", otherContents: "" }
                        : {}),
                    });
                  }}
                />
                {option.label}
              </label>
            ))}
          </div>
        </div>

        {draft.jobType === "milk" ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="milk-amount" className={LABEL_CLASS}>
                Amount of milk
              </Label>
              <div className="flex flex-wrap items-center gap-3">
                <Input
                  id="milk-amount"
                  className={INPUT_CLASS}
                  type="number"
                  inputMode={draft.milkUnit === "ml" ? "numeric" : "decimal"}
                  step={draft.milkUnit === "ml" ? "1" : "0.001"}
                  min="0"
                  value={draft.milkAmount}
                  onChange={(event) =>
                    patchDraft({ milkAmount: event.target.value })
                  }
                  placeholder={
                    draft.milkUnit === "ml" ? "e.g. 175" : "e.g. 2.5"
                  }
                />
                <fieldset
                  aria-label="Unit"
                  className="m-0 flex shrink-0 overflow-hidden rounded-lg border border-bb-gray-300 p-0 dark:border-bb-gray-600"
                >
                  {(["L", "ml"] as const).map((option) => (
                    <button
                      key={option}
                      type="button"
                      aria-pressed={draft.milkUnit === option}
                      onClick={() => {
                        const nextUnit: MilkUnit = option;
                        if (nextUnit === draft.milkUnit) {
                          return;
                        }
                        const ml = milkAmountToMillilitres(
                          draft.milkAmount,
                          draft.milkUnit,
                        );
                        patchDraft({
                          milkUnit: nextUnit,
                          milkAmount:
                            ml === null
                              ? draft.milkAmount
                              : millilitresToMilkAmount(ml, nextUnit),
                        });
                      }}
                      className={
                        draft.milkUnit === option
                          ? "min-h-12 bg-bb-navy px-3 text-sm font-semibold text-white dark:bg-bb-navy-light"
                          : "min-h-12 bg-bb-white px-3 text-sm font-semibold text-bb-gray-700 hover:bg-bb-gray-50 dark:bg-card dark:text-bb-gray-200 dark:hover:bg-muted/50"
                      }
                    >
                      {option}
                    </button>
                  ))}
                </fieldset>
              </div>
              <FieldError message={fieldErrors.milkAmount} />
            </div>
            <MotherInvolvedChoice
              value={draft.motherInvolved}
              onChange={(motherInvolved) =>
                patchDraft({
                  motherInvolved,
                  ...(motherInvolved === "no" ? { isBereavement: false } : {}),
                })
              }
            />
            {draft.motherInvolved === "yes" ? (
              <label className="flex min-h-11 items-center gap-3 text-lg text-bb-gray-900 dark:text-bb-gray-100 sm:col-span-2">
                <input
                  type="checkbox"
                  className="size-5 accent-bb-cta"
                  checked={draft.isBereavement}
                  onChange={(event) =>
                    patchDraft({ isBereavement: event.target.checked })
                  }
                />
                Bereavement
              </label>
            ) : null}
          </div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="caller-name" className={LABEL_CLASS}>
              Caller name
            </Label>
            <Input
              id="caller-name"
              className={INPUT_CLASS}
              value={draft.sender.name}
              onChange={(event) =>
                patchDraft({
                  sender: { ...draft.sender, name: event.target.value },
                })
              }
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="caller-phone" className={LABEL_CLASS}>
              Caller telephone
            </Label>
            <Input
              id="caller-phone"
              className={INPUT_CLASS}
              value={draft.sender.phone}
              onChange={(event) =>
                patchDraft({
                  sender: {
                    ...draft.sender,
                    phone: formatUkPhoneInput(event.target.value),
                  },
                })
              }
            />
          </div>
        </div>
        <FieldError message={fieldErrors.sender} />

        <div className="space-y-2">
          <Label htmlFor="caller-org" className={LABEL_CLASS}>
            Caller organisation
          </Label>
          <Input
            id="caller-org"
            className={INPUT_CLASS}
            value={draft.sender.organisation ?? ""}
            onChange={(event) =>
              patchDraft({
                sender: {
                  ...draft.sender,
                  organisation: event.target.value,
                },
              })
            }
          />
        </div>

        {draft.jobType === "milk" && draft.motherInvolved === "yes" ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="mother-name" className={LABEL_CLASS}>
                Mother&apos;s name
              </Label>
              <Input
                id="mother-name"
                className={INPUT_CLASS}
                value={draft.mother.name}
                onChange={(event) =>
                  patchDraft({
                    mother: { ...draft.mother, name: event.target.value },
                  })
                }
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="mother-phone" className={LABEL_CLASS}>
                Mother&apos;s telephone
              </Label>
              <Input
                id="mother-phone"
                className={INPUT_CLASS}
                value={draft.mother.phone}
                onChange={(event) =>
                  patchDraft({
                    mother: {
                      ...draft.mother,
                      phone: formatUkPhoneInput(event.target.value),
                    },
                  })
                }
              />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="mother-phone-2" className={LABEL_CLASS}>
                Mother&apos;s second telephone
              </Label>
              <Input
                id="mother-phone-2"
                className={INPUT_CLASS}
                value={draft.mother.secondaryPhone ?? ""}
                onChange={(event) =>
                  patchDraft({
                    mother: {
                      ...draft.mother,
                      secondaryPhone: formatUkPhoneInput(event.target.value),
                    },
                  })
                }
              />
            </div>
            <FieldError message={fieldErrors.mother} />
          </div>
        ) : null}

        {draft.jobType !== "milk" ? (
          <>
            <div className="space-y-2">
              <Label htmlFor="contents" className={LABEL_CLASS}>
                Contents
              </Label>
              <select
                id="contents"
                className={cn(
                  INPUT_CLASS,
                  "w-full rounded-xl border border-bb-gray-300 bg-bb-white px-3 dark:border-bb-gray-600 dark:bg-card",
                )}
                value={draft.contents}
                onChange={(event) => {
                  const contents = event.target.value;
                  patchDraft({
                    contents,
                    ...(isOtherContents(contents) ? {} : { otherContents: "" }),
                  });
                }}
              >
                {draft.contents === "" ? (
                  <option value="">Choose the contents</option>
                ) : null}
                {[
                  ...(draft.contents !== "" ? [draft.contents] : []),
                  ...contentsOptions.filter(
                    (name) => name !== draft.contents && !isMilkContents(name),
                  ),
                ].map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
              <FieldError message={fieldErrors.contents} />
            </div>
            {isOtherContents(draft.contents) ? (
              <div className="space-y-2">
                <Label htmlFor="other-contents" className={LABEL_CLASS}>
                  Describe the contents
                </Label>
                <Input
                  id="other-contents"
                  className={INPUT_CLASS}
                  value={draft.otherContents}
                  onChange={(event) =>
                    patchDraft({ otherContents: event.target.value })
                  }
                />
                <FieldError message={fieldErrors.otherContents} />
              </div>
            ) : null}
          </>
        ) : null}

        <fieldset className="space-y-2">
          <legend className={LABEL_CLASS}>Service areas</legend>
          <div className="flex flex-wrap gap-3">
            {serviceAreas.map((area) => (
              <label
                key={area.code}
                className="flex min-h-11 items-center gap-3 rounded-xl px-1 text-lg text-bb-gray-900 dark:text-bb-gray-100"
              >
                <input
                  type="checkbox"
                  className="size-5 accent-bb-cta"
                  checked={draft.serviceAreas.includes(area.code)}
                  onChange={(event) => {
                    if (event.target.checked) {
                      patchDraft({
                        serviceAreas: [...draft.serviceAreas, area.code],
                      });
                      return;
                    }

                    patchDraft({
                      serviceAreas: draft.serviceAreas.filter(
                        (code) => code !== area.code,
                      ),
                    });
                  }}
                />
                {area.name}
              </label>
            ))}
          </div>
          <FieldError message={fieldErrors.serviceAreas} />
        </fieldset>

        <div className="space-y-2">
          <Label htmlFor="scheduled-collection" className={LABEL_CLASS}>
            Arranged collection
          </Label>
          <Input
            id="scheduled-collection"
            type="datetime-local"
            className={INPUT_CLASS}
            value={draft.scheduledCollectionAt}
            onChange={(event) =>
              patchDraft({ scheduledCollectionAt: event.target.value })
            }
          />
        </div>
        {isAfterToday(draft.scheduledCollectionAt) || draft.plannedRiderId ? (
          <SearchableSelectField
            id="edit-planned-rider"
            label="Assigned rider (optional)"
            hint="Any rider. They do not need to be logged on until the collection day."
            value={draft.plannedRiderId}
            onChange={(value) => patchDraft({ plannedRiderId: value })}
            options={riderOptions(volunteers, job, draft.plannedRiderId)}
            placeholder="No rider assigned"
            changeLabel="Clear"
            error={fieldErrors.plannedRiderId}
          />
        ) : null}
      </section>

      <section
        id={collectionId}
        className={SECTION_CLASS}
        aria-labelledby={`${collectionId}-heading`}
      >
        <h2
          id={`${collectionId}-heading`}
          className="text-xl font-bold text-bb-gray-900 dark:text-bb-gray-100"
        >
          Collection
        </h2>
        <PlaceLocationField
          id="edit-collection-place"
          label="Collect from"
          allowLocationShare
          value={draft.collection}
          onChange={(value) => {
            if (!value) {
              return;
            }
            patchDraft({
              collection: {
                ...value,
                notes: draft.collection.notes,
                bloodBikeGroup: draft.collection.bloodBikeGroup,
              },
            });
          }}
          error={fieldErrors.collection}
        />
        <div className="space-y-2">
          <Label htmlFor="collection-notes" className={LABEL_CLASS}>
            Collection instructions
          </Label>
          <Textarea
            id="collection-notes"
            className="min-h-24 text-lg"
            value={draft.collection.notes ?? ""}
            onChange={(event) =>
              patchDraft({
                collection: {
                  ...draft.collection,
                  notes: event.target.value,
                },
              })
            }
          />
        </div>
        <BloodBikeGroupField
          id="edit-collection-blood-bike-group"
          label="Blood bike group (optional)"
          hint="Only when collecting from another blood bike group."
          value={draft.collection.bloodBikeGroup?.id ?? null}
          groups={bloodBikeGroups}
          current={draft.collection.bloodBikeGroup}
          error={fieldErrors.collectionBloodBikeGroupId}
          onChange={(next) =>
            patchDraft({
              collection: {
                ...draft.collection,
                bloodBikeGroup: next,
              },
            })
          }
        />
        <div className="space-y-2">
          <Label htmlFor="estimated-collection" className={LABEL_CLASS}>
            Estimated collection
          </Label>
          <Input
            id="estimated-collection"
            type="datetime-local"
            className={INPUT_CLASS}
            value={draft.estimatedCollectionAt}
            onChange={(event) =>
              patchDraft({ estimatedCollectionAt: event.target.value })
            }
          />
        </div>
        {draft.collectionRecord ? (
          <div className="space-y-4 rounded-xl bg-bb-gray-50 p-4 dark:bg-muted/40">
            <p className="text-base font-semibold text-bb-gray-900 dark:text-bb-gray-100">
              Recorded collection
            </p>
            <label className="flex min-h-11 items-center gap-3 text-lg">
              <input
                type="checkbox"
                className="size-5 accent-bb-cta"
                checked={draft.collectionRecord.contentsConfirmed}
                onChange={(event) =>
                  patchDraft({
                    collectionRecord: {
                      ...draft.collectionRecord!,
                      contentsConfirmed: event.target.checked,
                    },
                  })
                }
              />
              Contents confirmed
            </label>
            <div className="space-y-2">
              <Label htmlFor="receipt-number" className={LABEL_CLASS}>
                Job receipt number
              </Label>
              <Input
                id="receipt-number"
                className={INPUT_CLASS}
                value={draft.collectionRecord.receiptNumber}
                onChange={(event) =>
                  patchDraft({
                    collectionRecord: {
                      ...draft.collectionRecord!,
                      receiptNumber: event.target.value,
                    },
                  })
                }
              />
            </div>
            {draft.jobType === "milk" ? (
              <div className="space-y-2">
                <Label htmlFor="tag-number-edit" className={LABEL_CLASS}>
                  Tag number
                </Label>
                <Input
                  id="tag-number-edit"
                  className={INPUT_CLASS}
                  value={draft.collectionRecord.tagNumber}
                  onChange={(event) =>
                    patchDraft({
                      collectionRecord: {
                        ...draft.collectionRecord!,
                        tagNumber: event.target.value,
                      },
                    })
                  }
                />
                <FieldError message={fieldErrors.tagNumber} />
              </div>
            ) : null}
            <div className="space-y-2">
              <Label htmlFor="collected-at-edit" className={LABEL_CLASS}>
                Actual collection time
              </Label>
              <Input
                id="collected-at-edit"
                type="datetime-local"
                className={INPUT_CLASS}
                value={draft.collectionRecord.collectedAt}
                onChange={(event) =>
                  patchDraft({
                    collectionRecord: {
                      ...draft.collectionRecord!,
                      collectedAt: event.target.value,
                    },
                  })
                }
              />
            </div>
          </div>
        ) : null}
      </section>

      <section
        id={deliveryId}
        className={SECTION_CLASS}
        aria-labelledby={`${deliveryId}-heading`}
      >
        <h2
          id={`${deliveryId}-heading`}
          className="text-xl font-bold text-bb-gray-900 dark:text-bb-gray-100"
        >
          Delivery
        </h2>
        <PlaceLocationField
          id="edit-delivery-place"
          label="Deliver to"
          value={draft.delivery}
          onChange={(value) => {
            if (!value) {
              return;
            }
            patchDraft({
              delivery: {
                ...value,
                notes: draft.delivery.notes,
                bloodBikeGroup: draft.delivery.bloodBikeGroup,
              },
            });
          }}
          error={fieldErrors.delivery}
        />
        <div className="space-y-2">
          <Label htmlFor="delivery-notes" className={LABEL_CLASS}>
            Delivery instructions
          </Label>
          <Textarea
            id="delivery-notes"
            className="min-h-24 text-lg"
            value={draft.delivery.notes ?? ""}
            onChange={(event) =>
              patchDraft({
                delivery: {
                  ...draft.delivery,
                  notes: event.target.value,
                },
              })
            }
          />
        </div>
        <BloodBikeGroupField
          id="edit-delivery-blood-bike-group"
          label="Blood bike group (optional)"
          hint="Only when delivering to another blood bike group."
          value={draft.delivery.bloodBikeGroup?.id ?? null}
          groups={bloodBikeGroups}
          current={draft.delivery.bloodBikeGroup}
          error={fieldErrors.deliveryBloodBikeGroupId}
          onChange={(next) =>
            patchDraft({
              delivery: {
                ...draft.delivery,
                bloodBikeGroup: next,
              },
            })
          }
        />
        <div className="space-y-2">
          <Label htmlFor="estimated-delivery" className={LABEL_CLASS}>
            Estimated delivery
          </Label>
          <Input
            id="estimated-delivery"
            type="datetime-local"
            className={INPUT_CLASS}
            value={draft.estimatedDeliveryAt}
            onChange={(event) =>
              patchDraft({ estimatedDeliveryAt: event.target.value })
            }
          />
        </div>
        {draft.deliveryRecord ? (
          <div className="space-y-4 rounded-xl bg-bb-gray-50 p-4 dark:bg-muted/40">
            <p className="text-base font-semibold text-bb-gray-900 dark:text-bb-gray-100">
              Recorded delivery
            </p>
            <label className="flex min-h-11 items-center gap-3 text-lg">
              <input
                type="checkbox"
                className="size-5 accent-bb-cta"
                checked={draft.deliveryRecord.noRecipient}
                onChange={(event) =>
                  patchDraft({
                    deliveryRecord: {
                      ...draft.deliveryRecord!,
                      noRecipient: event.target.checked,
                      recipient: event.target.checked
                        ? ""
                        : draft.deliveryRecord!.recipient,
                    },
                  })
                }
              />
              No person or recipient
            </label>
            <div className="space-y-2">
              <Label htmlFor="recipient-edit" className={LABEL_CLASS}>
                Recipient
              </Label>
              <Input
                id="recipient-edit"
                className={INPUT_CLASS}
                disabled={draft.deliveryRecord.noRecipient}
                value={draft.deliveryRecord.recipient}
                onChange={(event) =>
                  patchDraft({
                    deliveryRecord: {
                      ...draft.deliveryRecord!,
                      recipient: event.target.value,
                    },
                  })
                }
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="delivered-at-edit" className={LABEL_CLASS}>
                Actual delivery time
              </Label>
              <Input
                id="delivered-at-edit"
                type="datetime-local"
                className={INPUT_CLASS}
                value={draft.deliveryRecord.deliveredAt}
                onChange={(event) =>
                  patchDraft({
                    deliveryRecord: {
                      ...draft.deliveryRecord!,
                      deliveredAt: event.target.value,
                    },
                  })
                }
              />
            </div>
          </div>
        ) : null}
      </section>

      {needsReason ? (
        <section className={SECTION_CLASS}>
          <div className="space-y-2">
            <Label htmlFor="correction-reason" className={LABEL_CLASS}>
              Why are you correcting a recorded value?
            </Label>
            <Textarea
              id="correction-reason"
              className="min-h-24 text-lg"
              value={draft.correctionReason}
              onChange={(event) =>
                patchDraft({ correctionReason: event.target.value })
              }
            />
            <FieldError message={fieldErrors.correctionReason} />
          </div>
        </section>
      ) : null}

      {saveError ? (
        <p role="alert" className="text-base font-medium text-bb-error">
          {saveError}
        </p>
      ) : null}

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-bb-gray-200 bg-bb-white/95 px-4 py-4 backdrop-blur dark:border-bb-gray-700 dark:bg-card/95">
        <div className="mx-auto flex max-w-3xl flex-wrap gap-3">
          <Button
            type="button"
            className="min-h-12 flex-1 bg-bb-cta text-lg text-bb-white hover:bg-bb-cta/90 dark:bg-bb-cta"
            disabled={!dirty || isSaving}
            onClick={() => void handleSave()}
          >
            {isSaving ? "Saving…" : "Save changes"}
          </Button>
          <Button
            type="button"
            variant="outline"
            className="min-h-12 flex-1 text-lg"
            disabled={isSaving}
            render={<Link to={backTo} />}
            nativeButton={false}
          >
            Cancel
          </Button>
        </div>
      </div>
    </div>
  );
}
