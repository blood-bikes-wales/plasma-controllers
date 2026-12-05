import { apiFetch } from "~/lib/api-client";

export type ServiceAreaOption = {
  code: string;
  name: string;
};

type DataList<T> = { data: T[] };

export async function fetchServiceAreas(): Promise<ServiceAreaOption[]> {
  const body = await apiFetch<DataList<ServiceAreaOption>>("/service-areas");
  return body.data;
}

export function serviceAreaLabel(
  code: string,
  areas: readonly ServiceAreaOption[] = [],
): string {
  const match = areas.find((area) => area.code === code);
  if (match) {
    return match.name;
  }

  return code;
}

/** Readable area list for a rider, e.g. "East area, Central area". */
export function formatRiderAreas(
  areaCodes: readonly string[],
  areas: readonly ServiceAreaOption[] = [],
): string {
  if (areaCodes.length === 0) {
    return "No area in Three Rings";
  }

  return areaCodes
    .map((code) => {
      const name = serviceAreaLabel(code, areas);
      if (name.toLowerCase().endsWith(" area")) {
        return name;
      }

      return `${name} area`;
    })
    .join(", ");
}
