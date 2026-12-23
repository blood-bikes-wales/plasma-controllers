import { vi } from "vitest";

import type { AuthUser } from "~/lib/auth";
import type { FleetBike } from "~/lib/bikes";
import { Role } from "~/lib/roles";

import { mockAuthUser } from "./auth-fixtures";
import { mockServiceAreas } from "./service-area-fixtures";

export const mockFleetBikes: FleetBike[] = [
  {
    id: "11111111-1111-1111-1111-111111111111",
    registration: "CF12 ABC",
    area: "E",
    status: "active",
    lastRecordedMileage: 15234,
    purchasedAt: "2024-03-15",
  },
  {
    id: "22222222-2222-2222-2222-222222222222",
    registration: "CF34 DEF",
    area: "NW",
    status: "retired",
    lastRecordedMileage: 9820,
    retiredAt: "2026-08-01T12:00:00.000Z",
  },
];

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function filterManagedBikes(url: string, bikes: FleetBike[]): FleetBike[] {
  const params = new URL(url, "http://localhost").searchParams;
  const status = params.get("status");
  const area = params.get("area");

  return bikes.filter((bike) => {
    if (status === "active" && bike.status !== "active") {
      return false;
    }

    if (status === "retired" && bike.status !== "retired") {
      return false;
    }

    if (area && bike.area !== area) {
      return false;
    }

    return true;
  });
}

export function stubBikesFetch(
  user: AuthUser = { ...mockAuthUser, roles: [Role.Trustee] },
  bikes: FleetBike[] = mockFleetBikes,
) {
  const store = [...bikes];

  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method?.toUpperCase() ?? "GET";

    if (url.includes("/me")) {
      return jsonResponse(user);
    }

    if (url.includes("/service-areas") && method === "GET") {
      return jsonResponse({ data: mockServiceAreas });
    }

    if (url.includes("/bikes") && method === "GET") {
      return jsonResponse({ data: filterManagedBikes(url, bikes) });
    }

    if (
      url.includes("/bikes") &&
      method === "POST" &&
      url.endsWith("/return-to-lockup")
    ) {
      const bikeId = url.split("/bikes/")[1]?.split("/")[0] ?? "";
      const index = store.findIndex((bike) => bike.id === bikeId);
      if (index === -1 || store[index].keptAt !== "home") {
        return jsonResponse(
          {
            message: "This bike is not kept at home.",
            errors: { bike: ["This bike is not kept at home."] },
          },
          422,
        );
      }

      store[index] = {
        ...store[index],
        keptAt: "lockup",
        keptAtHomeByRiderId: null,
        keptAtHomeByRiderName: null,
      };

      return jsonResponse(store[index]);
    }

    if (
      url.includes("/bikes") &&
      method === "POST" &&
      url.endsWith("/retire")
    ) {
      const bikeId = url.split("/bikes/")[1]?.split("/")[0] ?? "";
      const index = store.findIndex((bike) => bike.id === bikeId);
      if (index === -1) {
        return jsonResponse({ message: "Not found" }, 404);
      }

      store[index] = {
        ...store[index],
        status: "retired",
        retiredAt: new Date().toISOString(),
      };

      return jsonResponse(store[index]);
    }

    if (url.includes("/bikes") && method === "POST") {
      const body = JSON.parse(String(init?.body ?? "{}")) as {
        registration?: string;
        area?: string;
        lastRecordedMileage?: number;
        purchasedAt?: string;
      };

      const created: FleetBike = {
        id: "33333333-3333-3333-3333-333333333333",
        registration: body.registration ?? "NEW BIKE",
        area: body.area ?? "E",
        status: "active",
        lastRecordedMileage: body.lastRecordedMileage ?? 0,
        purchasedAt: body.purchasedAt,
      };
      store.push(created);
      return jsonResponse(created, 201);
    }

    if (url.includes("/bikes/") && method === "PATCH") {
      const bikeId = url.split("/bikes/")[1]?.split("?")[0] ?? "";
      const index = store.findIndex((bike) => bike.id === bikeId);
      if (index === -1) {
        return jsonResponse({ message: "Not found" }, 404);
      }

      const body = JSON.parse(String(init?.body ?? "{}")) as {
        registration?: string;
        area?: string;
        purchasedAt?: string;
      };

      store[index] = {
        ...store[index],
        registration: body.registration ?? store[index].registration,
        area: body.area ?? store[index].area,
        purchasedAt: body.purchasedAt ?? store[index].purchasedAt,
      };

      return jsonResponse(store[index]);
    }

    return jsonResponse({ message: "Not found" }, 404);
  });
}
