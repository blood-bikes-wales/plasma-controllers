import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError, apiFetch } from "~/lib/api-client";
import {
  cancellationReasonErrorMessage,
  cancellationReasonNeedsNote,
  createCancellationReason,
  fetchCancellationReasons,
  selectableCancellationReasons,
  sortCancellationReasons,
  updateCancellationReason,
} from "~/lib/cancellation-reasons";

vi.mock("~/lib/api-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("~/lib/api-client")>()),
  apiFetch: vi.fn(),
}));

describe("cancellation reasons API", () => {
  beforeEach(() => {
    vi.mocked(apiFetch).mockReset();
  });

  it("fetches the entries from /cancellation-reasons", async () => {
    vi.mocked(apiFetch).mockResolvedValue({
      data: [{ id: "g1", name: "Caller cancelled" }],
    });

    await expect(fetchCancellationReasons()).resolves.toEqual([
      { id: "g1", name: "Caller cancelled" },
    ]);
    expect(apiFetch).toHaveBeenCalledWith("/cancellation-reasons");
  });

  it("creates an entry with POST", async () => {
    const created = {
      id: "g1",
      name: "Area closed",
      active: true,
      sortOrder: 1,
    };
    vi.mocked(apiFetch).mockResolvedValue(created);

    await expect(
      createCancellationReason({ name: "Area closed" }),
    ).resolves.toEqual(created);
    expect(apiFetch).toHaveBeenCalledWith("/cancellation-reasons", {
      method: "POST",
      body: JSON.stringify({ name: "Area closed" }),
    });
  });

  it("renames or deactivates an entry with PATCH", async () => {
    vi.mocked(apiFetch).mockResolvedValue({});

    await updateCancellationReason("g1", { active: false });

    expect(apiFetch).toHaveBeenCalledWith("/cancellation-reasons/g1", {
      method: "PATCH",
      body: JSON.stringify({ active: false }),
    });
  });
});

describe("sortCancellationReasons", () => {
  it("orders by sort order, then name ignoring case, without mutating", () => {
    const entries = [
      { id: "3", name: "contents unsupported", sortOrder: 2 },
      { id: "1", name: "Area closed", sortOrder: 2 },
      { id: "2", name: "Caller cancelled", sortOrder: 1 },
    ];

    expect(sortCancellationReasons(entries).map((entry) => entry.id)).toEqual([
      "2",
      "1",
      "3",
    ]);
    expect(entries[0].id).toBe("3");
  });
});

describe("selectableCancellationReasons", () => {
  it("drops retired entries and keeps picker entries without an active flag", () => {
    expect(
      selectableCancellationReasons([
        { id: "1", name: "Caller cancelled", active: true },
        { id: "2", name: "Retired reason", active: false },
        { id: "3", name: "Area closed" },
      ]).map((entry) => entry.name),
    ).toEqual(["Caller cancelled", "Area closed"]);
  });
});

describe("cancellationReasonErrorMessage", () => {
  it("prefers the API message, then the error message, then the fallback", () => {
    expect(
      cancellationReasonErrorMessage(
        new ApiError(422, "Already exists."),
        "Fallback",
      ),
    ).toBe("Already exists.");
    expect(
      cancellationReasonErrorMessage(new Error("Network down"), "Fallback"),
    ).toBe("Network down");
    expect(cancellationReasonErrorMessage("nope", "Fallback")).toBe("Fallback");
  });
});

describe("cancellationReasonNeedsNote", () => {
  it("is true only for Other, ignoring case and spaces", () => {
    expect(cancellationReasonNeedsNote("Other")).toBe(true);
    expect(cancellationReasonNeedsNote("  other ")).toBe(true);
    expect(cancellationReasonNeedsNote("Other reason")).toBe(false);
    expect(cancellationReasonNeedsNote("Caller cancelled")).toBe(false);
    expect(cancellationReasonNeedsNote(undefined)).toBe(false);
  });
});
