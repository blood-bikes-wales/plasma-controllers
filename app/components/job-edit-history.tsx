import type { JobEdit } from "~/lib/jobs";
import { formatJobCreatedAt } from "~/lib/jobs";

function formatValue(value: unknown): string {
  if (value === null || value === undefined || value === "") {
    return "—";
  }

  if (typeof value === "boolean") {
    return value ? "Yes" : "No";
  }

  if (typeof value === "number") {
    return String(value);
  }

  if (typeof value === "string") {
    return value;
  }

  if (Array.isArray(value)) {
    return value.map(formatValue).join(", ");
  }

  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    if (typeof record.address === "string") {
      return typeof record.what3words === "string" && record.what3words !== ""
        ? `${record.address} (///${record.what3words})`
        : record.address;
    }
    if (typeof record.name === "string" && record.name.trim() !== "") {
      return record.name;
    }
    try {
      return JSON.stringify(value);
    } catch {
      return "—";
    }
  }

  return String(value);
}

function fieldLabel(field: string): string {
  const labels: Record<string, string> = {
    "sender.name": "Caller name",
    "sender.phone": "Caller telephone",
    "sender.organisation": "Caller organisation",
    "mother.name": "Mother's name",
    "mother.phone": "Mother's telephone",
    "mother.secondaryPhone": "Mother's second telephone",
    contents: "Contents",
    otherContents: "Other contents",
    serviceAreas: "Service areas",
    jobType: "Job type",
    milkMillilitres: "Milk quantity",
    isBereavement: "Bereavement",
    scheduledCollectionAt: "Arranged collection",
    plannedRider: "Assigned rider",
    "collection.location": "Collection location",
    "collection.notes": "Collection instructions",
    "collection.bloodBikeGroup": "Collection blood bike group",
    estimatedCollectionAt: "Estimated collection",
    "delivery.location": "Delivery location",
    "delivery.notes": "Delivery instructions",
    "delivery.bloodBikeGroup": "Delivery blood bike group",
    estimatedDeliveryAt: "Estimated delivery",
    "collectionRecord.contentsConfirmed": "Contents confirmed",
    "collectionRecord.receiptNumber": "Job receipt number",
    "collectionRecord.tagNumber": "Tag number",
    "collectionRecord.collectedAt": "Actual collection time",
    "deliveryRecord.recipient": "Recipient",
    "deliveryRecord.noRecipient": "No recipient",
    "deliveryRecord.deliveredAt": "Actual delivery time",
  };

  return labels[field] ?? field;
}

export function JobEditHistory({ edits }: { edits: JobEdit[] }) {
  if (edits.length === 0) {
    return null;
  }

  return (
    <section
      aria-label="Edit history"
      className="rounded-bb-card bg-bb-white p-5 ring-1 ring-bb-gray-200 dark:bg-card dark:ring-bb-gray-700"
    >
      <h2 className="mb-4 text-lg font-bold text-bb-gray-900 dark:text-bb-gray-100">
        Edit history
      </h2>
      <ol className="space-y-4">
        {edits.map((edit) => {
          const when = formatJobCreatedAt(edit.createdAt);
          const who = edit.actor.name || edit.actor.email || "Someone";

          return (
            <li
              key={edit.id}
              className="border-t border-bb-gray-100 pt-4 first:border-t-0 first:pt-0 dark:border-bb-gray-700"
            >
              <p className="text-base font-semibold text-bb-gray-900 dark:text-bb-gray-100">
                {who}
                {when ? (
                  <span className="font-normal text-bb-gray-500 dark:text-bb-gray-400">
                    {" "}
                    · {when}
                  </span>
                ) : null}
              </p>
              {edit.correctionReason ? (
                <p className="mt-1 text-base text-bb-gray-600 dark:text-bb-gray-300">
                  Reason: {edit.correctionReason}
                </p>
              ) : null}
              <ul className="mt-2 space-y-1 text-base text-bb-gray-700 dark:text-bb-gray-200">
                {edit.changes.map((change) => (
                  <li key={`${edit.id}-${change.field}`}>
                    <span className="font-medium">
                      {fieldLabel(change.field)}:
                    </span>{" "}
                    {formatValue(change.previous)} → {formatValue(change.next)}
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
