import { ApiError, apiFetch } from "~/lib/api-client";

/**
 * One entry in the trustee-managed list of blood bike groups.
 *
 * `active` and `sortOrder` are only sent to callers who can manage the list
 * (trustee, admin); job pickers only need `id` and `name`.
 */
export type BloodBikeGroupOption = {
  id: string;
  name: string;
  active?: boolean;
  sortOrder?: number;
};

/** A managed entry, where the API always includes the management fields. */
export type ManagedBloodBikeGroup = BloodBikeGroupOption & {
  active: boolean;
  sortOrder: number;
};

export type CreateBloodBikeGroupPayload = {
  name: string;
  sortOrder?: number;
  active?: boolean;
};

export type UpdateBloodBikeGroupPayload = Partial<CreateBloodBikeGroupPayload>;

type DataList<T> = { data: T[] };

export const NO_BLOOD_BIKE_GROUPS_MESSAGE =
  "No blood bike groups have been set up. Ask a trustee to add some.";

/** The entries a caller may see: active ones for pickers, all for managers. */
export async function fetchBloodBikeGroups(): Promise<BloodBikeGroupOption[]> {
  const body =
    await apiFetch<DataList<BloodBikeGroupOption>>("/blood-bike-groups");
  return body.data;
}

export async function createBloodBikeGroup(
  payload: CreateBloodBikeGroupPayload,
): Promise<ManagedBloodBikeGroup> {
  return apiFetch<ManagedBloodBikeGroup>("/blood-bike-groups", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateBloodBikeGroup(
  id: string,
  payload: UpdateBloodBikeGroupPayload,
): Promise<ManagedBloodBikeGroup> {
  return apiFetch<ManagedBloodBikeGroup>(`/blood-bike-groups/${id}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

/**
 * The entries a controller may pick on New/Edit Job. Managers are sent retired
 * entries too, and the API rejects them on a new handoff, so they are dropped
 * here. An entry without `active` is a picker entry, so it stays.
 */
export function selectableBloodBikeGroups(
  entries: readonly BloodBikeGroupOption[],
): BloodBikeGroupOption[] {
  return entries.filter((entry) => entry.active !== false);
}

/** Keeps the list in the order the API returns it: sort order, then name. */
export function sortBloodBikeGroups<T extends BloodBikeGroupOption>(
  entries: T[],
): T[] {
  return [...entries].sort(
    (a, b) =>
      (a.sortOrder ?? 0) - (b.sortOrder ?? 0) ||
      a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
  );
}

export function bloodBikeGroupErrorMessage(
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
