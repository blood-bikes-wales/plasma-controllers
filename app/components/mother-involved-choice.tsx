import { useId } from "react";

import { FieldError } from "~/components/field-error";
import type { MotherInvolved } from "~/lib/jobs";
import { cn } from "~/lib/utils";

const OPTIONS = [
  { value: "yes", label: "Yes" },
  { value: "no", label: "No" },
] as const;

/**
 * Asks whether a milk job involves a mother. "No" covers hospital-to-hospital
 * and milk-bank-to-milk-bank transfers, which have no mother to contact.
 */
export function MotherInvolvedChoice({
  value,
  onChange,
  error,
}: {
  value: MotherInvolved;
  onChange: (value: MotherInvolved) => void;
  error?: string;
}) {
  const id = useId();
  const hintId = `${id}-hint`;

  return (
    <fieldset className="space-y-2" aria-describedby={hintId}>
      <legend className="text-base font-semibold text-bb-gray-900 dark:text-bb-gray-100">
        Is a mother involved?
      </legend>
      <p id={hintId} className="text-sm text-bb-gray-600 dark:text-bb-gray-300">
        Choose No for hospital-to-hospital or milk bank transfers.
      </p>
      <div className="flex flex-wrap gap-3">
        {OPTIONS.map((option) => {
          const inputId = `${id}-${option.value}`;
          const selected = value === option.value;
          return (
            <label
              key={option.value}
              htmlFor={inputId}
              className={cn(
                "flex min-h-11 min-w-24 cursor-pointer items-center gap-3 rounded-xl border-2 bg-bb-white px-4 dark:bg-card",
                selected
                  ? "border-bb-navy dark:border-bb-navy-light"
                  : "border-bb-gray-200 dark:border-bb-gray-700",
              )}
            >
              <input
                id={inputId}
                type="radio"
                name={`${id}-mother-involved`}
                value={option.value}
                checked={selected}
                onChange={() => onChange(option.value)}
                className="size-5 shrink-0 accent-bb-navy"
              />
              <span className="text-base font-semibold text-bb-gray-900 dark:text-bb-gray-100">
                {option.label}
              </span>
            </label>
          );
        })}
      </div>
      <FieldError message={error} />
    </fieldset>
  );
}
