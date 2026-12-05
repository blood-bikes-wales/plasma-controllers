import { describe, expect, it } from "vitest";

import { meta } from "./jobs-new";

describe("JobsNewPage", () => {
  it("exports page meta", () => {
    expect(meta({} as Parameters<typeof meta>[0])).toEqual([
      { title: "New job — Plasma Controller" },
    ]);
  });
});
