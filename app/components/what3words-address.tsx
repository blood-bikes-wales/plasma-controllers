import { what3wordsUrl } from "~/lib/what3words";

export function What3wordsAddress({ words }: { words: string }) {
  return (
    <a
      href={what3wordsUrl(words)}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex min-h-11 items-center font-semibold text-bb-navy underline-offset-2 hover:underline dark:text-bb-navy-light"
    >
      {`///${words}`}
    </a>
  );
}
