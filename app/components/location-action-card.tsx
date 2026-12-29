import type { ReactNode } from "react";

type LocationActionCardProps = {
  title: ReactNode;
  description: string;
  action: ReactNode;
};

export function LocationActionCard({
  title,
  description,
  action,
}: LocationActionCardProps) {
  return (
    <div className="flex h-full flex-col justify-between gap-3 rounded-xl border border-dashed border-bb-gray-300 bg-bb-gray-50 px-3.5 py-2.5 dark:border-bb-gray-700 dark:bg-bb-gray-900/40">
      <div className="space-y-0.5">
        <p className="text-sm font-medium text-bb-gray-800 dark:text-bb-gray-100">
          {title}
        </p>
        <p className="text-xs text-bb-gray-600 dark:text-bb-gray-300">
          {description}
        </p>
      </div>
      {action}
    </div>
  );
}
