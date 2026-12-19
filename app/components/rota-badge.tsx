import { CalendarClock } from "lucide-react";

import { Badge } from "~/components/ui/badge";
import type { DeliveryJob } from "~/lib/jobs";
import { cn } from "~/lib/utils";

/**
 * "Rota: X" badge for a job a scheduled run created at 00:01, naming the Three
 * Rings rota its rider was found on. Renders nothing for a job made at the desk
 * or on an API that predates scheduled runs.
 */
export function RotaBadge({
  job,
  className,
}: {
  job: Pick<DeliveryJob, "scheduledRun">;
  className?: string;
}) {
  const rotaTitle = job.scheduledRun?.rotaTitle?.trim();
  if (!rotaTitle) {
    return null;
  }

  return (
    <Badge
      variant="outline"
      className={cn("h-6 gap-1.5 px-2.5 text-xs font-semibold", className)}
      title={`Created automatically by the scheduled run "${job.scheduledRun?.scheduleName}"`}
    >
      <CalendarClock aria-hidden="true" />
      Rota: {rotaTitle}
    </Badge>
  );
}
