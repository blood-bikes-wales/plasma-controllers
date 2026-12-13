import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError, apiFetch } from "~/lib/api-client";
import {
  bloodBikeGroupErrorMessage,
  createBloodBikeGroup,
  fetchBloodBikeGroups,
  selectableBloodBikeGroups,
  sortBloodBikeGroups,
  updateBloodBikeGroup,
} from "~/lib/blood-bike-groups";

vi.mock("~/lib/api-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("~/lib/api-client")>()),
  apiFetch: vi.fn(),
}));

describe("blood bike groups API", () => {
  beforeEach(() => {
    vi.mocked(apiFetch).mockReset();
  });

  it("fetches the entries from /blood-bike-groups", async () => {
    vi.mocked(apiFetch).mockResolvedValue({
      data: [{ id: "g1", name: "Freewheelers" }],
    });

    await expect(fetchBloodBikeGroups()).resolves.toEqual([
      { id: "g1", name: "Freewheelers" },
    ]);
    expect(apiFetch).toHaveBeenCalledWith("/blood-bike-groups");
  });

  it("creates an entry with POST", async () => {
    const created = {
      id: "g1",
      name: "Northumbria",
      active: true,
      sortOrder: 1,
    };
    vi.mocked(apiFetch).mockResolvedValue(created);

    await expect(
      createBloodBikeGroup({ name: "Northumbria" }),
    ).resolves.toEqual(created);
    expect(apiFetch).toHaveBeenCalledWith("/blood-bike-groups", {
      method: "POST",
      body: JSON.stringify({ name: "Northumbria" }),
    });
  });

  it("renames or deactivates an entry with PATCH", async () => {
    vi.mocked(apiFetch).mockResolvedValue({});

    await updateBloodBikeGroup("g1", { active: false });

    expect(apiFetch).toHaveBeenCalledWith("/blood-bike-groups/g1", {
      method: "PATCH",
      body: JSON.stringify({ active: false }),
    });
  });
});

describe("sortBloodBikeGroups", () => {
  it("orders by sort order, then name ignoring case, without mutating", () => {
    const entries = [
      { id: "3", name: "yorkshire", sortOrder: 2 },
      { id: "1", name: "Northumbria", sortOrder: 2 },
      { id: "2", name: "Freewheelers", sortOrder: 1 },
    ];

    expect(sortBloodBikeGroups(entries).map((entry) => entry.id)).toEqual([
      "2",
      "1",
      "3",
    ]);
    expect(entries[0].id).toBe("3");
  });
});

describe("selectableBloodBikeGroups", () => {
  it("drops retired entries and keeps picker entries without an active flag", () => {
    expect(
      selectableBloodBikeGroups([
        { id: "1", name: "Freewheelers", active: true },
        { id: "2", name: "Retired group", active: false },
        { id: "3", name: "Northumbria" },
      ]).map((entry) => entry.name),
    ).toEqual(["Freewheelers", "Northumbria"]);
  });
});

describe("bloodBikeGroupErrorMessage", () => {
  it("prefers the API message, then the error message, then the fallback", () => {
    expect(
      bloodBikeGroupErrorMessage(
        new ApiError(422, "Already exists."),
        "Fallback",
      ),
    ).toBe("Already exists.");
    expect(
      bloodBikeGroupErrorMessage(new Error("Network down"), "Fallback"),
    ).toBe("Network down");
    expect(bloodBikeGroupErrorMessage("nope", "Fallback")).toBe("Fallback");
  });
});
