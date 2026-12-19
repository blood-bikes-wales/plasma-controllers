import { ApiError, apiFetch } from "~/lib/api-client";

/**
 * One entry in the trustee-managed list of reasons for cancelling a job.
 *
 * `active` and `sortOrder` are only sent to callers who can manage the list
 * (trustee, admin); the cancel form only needs `id` and `name`.
 */
export type CancellationReasonOption = {
  id: string;
  name: string;
  active?: boolean;
  sortOrder?: number;
};

/** A managed entry, where the API always includes the management fields. */
export type ManagedCancellationReason = CancellationReasonOption & {
  active: boolean;
  sortOrder: number;
};

export type CreateCancellationReasonPayload = {
  name: string;
  sortOrder?: number;
  active?: boolean;
};

export type UpdateCancellationReasonPayload =
  Partial<CreateCancellationReasonPayload>;

type DataList<T> = { data: T[] };

export const NO_CANCELLATION_REASONS_MESSAGE =
  "No cancellation reasons have been set up. Ask a trustee to add some.";

/** The entries a caller may see: active ones for the cancel form, all for managers. */
export async function fetchCancellationReasons(): Promise<
  CancellationReasonOption[]
> {
  const body = await apiFetch<DataList<CancellationReasonOption>>(
    "/cancellation-reasons",
  );
  return body.data;
}

export async function createCancellationReason(
  payload: CreateCancellationReasonPayload,
): Promise<ManagedCancellationReason> {
  return apiFetch<ManagedCancellationReason>("/cancellation-reasons", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateCancellationReason(
  id: string,
  payload: UpdateCancellationReasonPayload,
): Promise<ManagedCancellationReason> {
  return apiFetch<ManagedCancellationReason>(`/cancellation-reasons/${id}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

/**
 * The reasons a controller may pick when cancelling. Managers are sent retired
 * entries too, and the API rejects them, so they are dropped here. An entry
 * without `active` is a picker entry, so it stays.
 */
export function selectableCancellationReasons(
  entries: readonly CancellationReasonOption[],
): CancellationReasonOption[] {
  return entries.filter((entry) => entry.active !== false);
}

/** "Other" is the one reason the API requires a note for. */
export function cancellationReasonNeedsNote(name: string | undefined): boolean {
  return name?.trim().toLowerCase() === "other";
}

/** Keeps the list in the order the API returns it: sort order, then name. */
export function sortCancellationReasons<T extends CancellationReasonOption>(
  entries: T[],
): T[] {
  return [...entries].sort(
    (a, b) =>
      (a.sortOrder ?? 0) - (b.sortOrder ?? 0) ||
      a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
  );
}

export function cancellationReasonErrorMessage(
  error: unknown,
  fallback: string,
): string {
  if (error instanceof ApiError && error.message.length > 0) {
    return error.message;
  }

  if (error instanceof Error && error.message.length > 0) {
    return error.message;
  }

  return fallback;
}
