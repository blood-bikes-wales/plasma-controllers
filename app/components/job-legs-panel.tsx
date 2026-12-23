import { ChevronDown, ChevronUp } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";

import { EstimatedTime } from "~/components/estimated-time";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { What3wordsAddress } from "~/components/what3words-address";
import { jobStatusBadgeClass } from "~/lib/job-status-style";
import {
  type DeliveryJob,
  displayJobReference,
  waitingForLegMessage,
} from "~/lib/jobs";
import { addressWithPostcode } from "~/lib/postcode";
import { cn } from "~/lib/utils";

function LegSummary({ leg }: { leg: DeliveryJob }) {
  const waiting = waitingForLegMessage(leg);

  return (
    <div className="space-y-1 text-sm text-bb-gray-600 dark:text-bb-gray-300">
      <p>
        {addressWithPostcode(leg.collection.address, leg.collection.postcode)}
      </p>
      {leg.collection.what3words ? (
        <What3wordsAddress words={leg.collection.what3words} />
      ) : null}
      <p>{addressWithPostcode(leg.delivery.address, leg.delivery.postcode)}</p>
      {leg.delivery.what3words ? (
        <What3wordsAddress words={leg.delivery.what3words} />
      ) : null}
      <EstimatedTime label="Arrives" estimatedAt={leg.plannedArrivalAt} />
      {waiting ? (
        <p className="font-medium text-bb-gray-700 dark:text-bb-gray-200">
          {waiting}
        </p>
      ) : null}
    </div>
  );
}

export function JobLegsPanel({
  legs,
  defaultExpanded = false,
}: {
  legs: DeliveryJob[];
  defaultExpanded?: boolean;
}) {
  const [expanded, setExpanded] = useState(defaultExpanded);

  if (legs.length === 0) {
    return null;
  }

  return (
    <div className="border-t border-bb-gray-100 pt-4 dark:border-bb-gray-700">
      <Button
        type="button"
        variant="ghost"
        className="h-auto w-full justify-between px-0 py-1 text-left font-semibold text-bb-gray-900 hover:bg-transparent dark:text-bb-gray-100"
        aria-expanded={expanded}
        onClick={() => setExpanded((current) => !current)}
      >
        <span>Relay legs ({legs.length})</span>
        {expanded ? (
          <ChevronUp className="size-4 shrink-0" aria-hidden="true" />
        ) : (
          <ChevronDown className="size-4 shrink-0" aria-hidden="true" />
        )}
      </Button>

      {expanded ? (
        <ul className="mt-3 space-y-3">
          {legs.map((leg) => (
            <li
              key={leg.id}
              className="rounded-lg bg-bb-gray-50 p-3 ring-1 ring-bb-gray-200 dark:bg-muted/30 dark:ring-bb-gray-700"
            >
              <div className="mb-2 flex items-start justify-between gap-3">
                <Link
                  to={`/jobs/${leg.id}`}
                  className="font-mono text-sm font-semibold text-bb-cta hover:underline dark:text-primary"
                >
                  {displayJobReference(leg)}
                </Link>
                <Badge
                  className={cn("shrink-0", jobStatusBadgeClass(leg.status))}
                >
                  {leg.status}
                </Badge>
              </div>
              <LegSummary leg={leg} />
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
