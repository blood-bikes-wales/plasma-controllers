import { formatEstimatedTime } from "~/lib/jobs";
import { cn } from "~/lib/utils";

/**
 * One "Estimated collection: Today, 09:30" line. Renders nothing when there is
 * no estimate, so a job without one shows no line at all.
 */
export function EstimatedTime({
  label,
  estimatedAt,
  className,
}: {
  label: string;
  estimatedAt: string | null | undefined;
  className?: string;
}) {
  const formatted = formatEstimatedTime(estimatedAt);
  if (!formatted) {
    return null;
  }

  return (
    <p className={cn("text-sm text-bb-gray-700", className)}>
      {label}: {formatted}
    </p>
  );
}
