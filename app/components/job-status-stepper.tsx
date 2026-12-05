import { jobStatusStepClass } from "~/lib/job-status-style";
import type { DeliveryJob } from "~/lib/jobs";
import { cn } from "~/lib/utils";

const STEPS = [
  { key: "created", label: "Created" },
  { key: "assigned", label: "Assigned" },
  { key: "collected", label: "Collected" },
  { key: "delivered", label: "Delivered" },
] as const;

function activeStepIndex(status: string): number {
  switch (status) {
    case "New":
      return 0;
    case "Allocated":
      return 1;
    case "Collected":
      return 2;
    case "Delivered":
      return 3;
    default:
      return -1;
  }
}

/**
 * Journey progress for a normal job. Drawn as a non-interactive stepper so it
 * is not mistaken for tabs. Hidden for cancelled jobs.
 *
 * Viewing a job means it already exists, so Created is always reached.
 * Step colours match the legacy status pills people recognise.
 */
export function JobStatusStepper({
  job,
}: {
  job: Pick<DeliveryJob, "status">;
}) {
  if (job.status === "Cancelled") {
    return null;
  }

  // Floor at Created: any open job has been created.
  const reached = Math.max(activeStepIndex(String(job.status)), 0);

  return (
    <fieldset
      aria-label="Job progress"
      className="m-0 w-full max-w-xl border-0 p-0"
    >
      <div className="relative">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-3 right-[12.5%] left-[12.5%] h-px bg-bb-gray-200 dark:bg-bb-gray-700"
        />
        <ol className="relative z-10 flex justify-between">
          {STEPS.map((step, index) => {
            const isCurrent = index === reached;
            let state: "current" | "reached" | "upcoming" = "upcoming";
            if (isCurrent) {
              state = "current";
            }
            if (!isCurrent && index < reached) {
              state = "reached";
            }
            const tone = jobStatusStepClass(step.key, state);

            return (
              <li
                key={step.key}
                className="flex min-w-0 flex-1 flex-col items-center gap-2"
              >
                <span
                  className={cn(
                    "flex size-6 items-center justify-center rounded-full border-2",
                    tone.marker,
                  )}
                  aria-hidden="true"
                />
                <span
                  className={cn(
                    "text-center text-base whitespace-nowrap",
                    tone.label,
                  )}
                  aria-current={isCurrent ? "step" : undefined}
                >
                  {step.label}
                </span>
              </li>
            );
          })}
        </ol>
      </div>
    </fieldset>
  );
}
