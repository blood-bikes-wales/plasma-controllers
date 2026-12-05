import { describe, expect, it } from "vitest";
import {
  jobStatusBadgeClass,
  jobStatusCardClass,
  jobStatusStepClass,
} from "./job-status-style";

describe("jobStatusBadgeClass", () => {
  it("uses red for New, amber for Allocated, green for Collected, blue for Delivered", () => {
    expect(jobStatusBadgeClass("New")).toContain("bg-bb-primary-light");
    expect(jobStatusBadgeClass("New")).toContain("text-bb-cta");

    expect(jobStatusBadgeClass("Allocated")).toContain("bg-bb-warning-light");
    expect(jobStatusBadgeClass("Allocated")).toContain("text-amber-900");

    expect(jobStatusBadgeClass("Collected")).toContain("bg-bb-success-light");
    expect(jobStatusBadgeClass("Collected")).toContain("text-bb-success");

    expect(jobStatusBadgeClass("Delivered")).toContain(
      "bg-bb-status-active-bg",
    );
    expect(jobStatusBadgeClass("Delivered")).toContain(
      "text-bb-status-active-text",
    );
  });

  it("keeps Cancelled muted so it is not confused with New", () => {
    expect(jobStatusBadgeClass("Cancelled")).toContain("bg-bb-gray-100");
    expect(jobStatusBadgeClass("Cancelled")).not.toContain(
      "bg-bb-primary-light",
    );
  });
});

describe("jobStatusCardClass", () => {
  it("tints the card with a pale version of each status colour", () => {
    expect(jobStatusCardClass("New")).toContain("bg-bb-primary-light");
    expect(jobStatusCardClass("Allocated")).toContain("bg-bb-warning-light");
    expect(jobStatusCardClass("Collected")).toContain("bg-bb-success-light");
    expect(jobStatusCardClass("Delivered")).toContain("bg-bb-status-active-bg");
  });
});

describe("jobStatusStepClass", () => {
  it("colours each reached step to match the legacy status palette", () => {
    expect(jobStatusStepClass("created", "current").marker).toContain(
      "bg-bb-cta",
    );
    expect(jobStatusStepClass("assigned", "reached").marker).toContain(
      "bg-bb-warning",
    );
    expect(jobStatusStepClass("collected", "reached").marker).toContain(
      "bg-bb-success",
    );
    expect(jobStatusStepClass("delivered", "current").marker).toContain(
      "bg-bb-status-active-text",
    );
  });
});
