/**
 * Job status colours match the legacy system controllers already recognise:
 * New/created = red, Allocated = amber, Collected = green, Delivered = blue.
 */

export function jobStatusBadgeClass(status: string): string {
  switch (status) {
    case "New":
      return "border-bb-primary/30 bg-bb-primary-light text-bb-cta dark:bg-bb-primary/20 dark:text-red-200";
    case "Allocated":
      // amber-900 on the warning background keeps contrast above 3:1.
      return "border-bb-warning-border bg-bb-warning-light text-amber-900 dark:bg-bb-warning/20 dark:text-amber-100";
    case "Collected":
      return "border-bb-success/30 bg-bb-success-light text-bb-success dark:bg-bb-success/20 dark:text-green-300";
    case "Delivered":
      return "border-bb-status-active-border bg-bb-status-active-bg text-bb-status-active-text dark:bg-bb-navy-light/30 dark:text-blue-200";
    case "Cancelled":
      return "border-bb-gray-300 bg-bb-gray-100 text-bb-gray-700 dark:bg-bb-gray-700 dark:text-bb-gray-100";
    default:
      return "border-bb-gray-200 bg-bb-white text-bb-gray-700 dark:bg-bb-gray-700 dark:text-bb-gray-100";
  }
}

/** Pale card surface matching the status badge tint. */
export function jobStatusCardClass(status: string): string {
  switch (status) {
    case "New":
      return "bg-bb-primary-light/70 ring-bb-primary/25 dark:bg-bb-primary/15 dark:ring-bb-primary/30";
    case "Allocated":
      return "bg-bb-warning-light/80 ring-bb-warning-border dark:bg-bb-warning/15 dark:ring-bb-warning/40";
    case "Collected":
      return "bg-bb-success-light/80 ring-bb-success/25 dark:bg-bb-success/15 dark:ring-bb-success/30";
    case "Delivered":
      return "bg-bb-status-active-bg/80 ring-bb-status-active-border dark:bg-bb-navy-light/20 dark:ring-bb-status-active-border/40";
    case "Cancelled":
      return "bg-bb-gray-100 ring-bb-gray-300 dark:bg-bb-gray-800 dark:ring-bb-gray-600";
    default:
      return "bg-bb-white ring-bb-gray-200 dark:bg-card dark:ring-bb-gray-700";
  }
}

type StepKey = "created" | "assigned" | "collected" | "delivered";
type StepState = "current" | "reached" | "upcoming";

const STEP_MARKERS: Record<
  StepKey,
  { fill: string; halo: string; currentLabel: string; reachedLabel: string }
> = {
  created: {
    fill: "border-bb-cta bg-bb-cta",
    halo: "shadow-[0_0_0_4px_rgba(185,28,28,0.2)] dark:shadow-[0_0_0_4px_rgba(237,47,69,0.25)]",
    currentLabel: "font-bold text-bb-cta dark:text-red-300",
    reachedLabel: "font-medium text-bb-cta/80 dark:text-red-300/80",
  },
  assigned: {
    fill: "border-bb-warning bg-bb-warning",
    halo: "shadow-[0_0_0_4px_rgba(217,119,6,0.25)] dark:shadow-[0_0_0_4px_rgba(251,191,36,0.25)]",
    currentLabel: "font-bold text-amber-900 dark:text-amber-200",
    reachedLabel: "font-medium text-amber-900/80 dark:text-amber-200/80",
  },
  collected: {
    fill: "border-bb-success bg-bb-success",
    halo: "shadow-[0_0_0_4px_rgba(5,150,105,0.25)] dark:shadow-[0_0_0_4px_rgba(52,211,153,0.25)]",
    currentLabel: "font-bold text-bb-success dark:text-green-300",
    reachedLabel: "font-medium text-bb-success/80 dark:text-green-300/80",
  },
  delivered: {
    fill: "border-bb-status-active-text bg-bb-status-active-text",
    halo: "shadow-[0_0_0_4px_rgba(29,78,216,0.2)] dark:shadow-[0_0_0_4px_rgba(147,197,253,0.25)]",
    currentLabel: "font-bold text-bb-status-active-text dark:text-blue-200",
    reachedLabel:
      "font-medium text-bb-status-active-text/80 dark:text-blue-200/80",
  },
};

/** Circle/label colours for each step on the job progress stepper. */
export function jobStatusStepClass(
  step: StepKey,
  state: StepState,
): { marker: string; label: string } {
  if (state === "upcoming") {
    return {
      marker:
        "border-bb-gray-300 bg-bb-gray-50 dark:border-bb-gray-600 dark:bg-card",
      label: "font-medium text-bb-gray-500 dark:text-bb-gray-400",
    };
  }

  const tone = STEP_MARKERS[step];
  if (state === "current") {
    return {
      marker: `${tone.fill} ${tone.halo}`,
      label: tone.currentLabel,
    };
  }

  return {
    marker: tone.fill,
    label: tone.reachedLabel,
  };
}
