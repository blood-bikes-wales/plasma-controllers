import { Search } from "lucide-react";
import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";

import { FieldError } from "~/components/field-error";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { cn } from "~/lib/utils";

export type SearchableSelectOption = {
  value: string;
  label: string;
};

type SearchableSelectFieldProps = {
  id: string;
  label: string;
  value: string | null;
  onChange: (value: string | null) => void;
  options: SearchableSelectOption[];
  placeholder?: string;
  error?: string;
  emptyMessage?: string;
  disabled?: boolean;
  /** Short hint under the label. */
  hint?: string;
  /** Label for the clear control when a value is selected. Default "Change". */
  changeLabel?: string;
  /**
   * When false, focusing an empty field does not expand the full option list.
   * Typing still filters, and `revealAllLabel` can show every option on demand.
   * Default true (existing consumers keep today’s behaviour).
   */
  openOnEmptyFocus?: boolean;
  /** Button that expands the full available list without typing. */
  revealAllLabel?: string;
  /**
   * `compact` ignores spaces/case so bike registrations match when typed with
   * or without spaces. Default `includes` keeps ordinary substring matching.
   */
  matchMode?: "includes" | "compact";
  /** Show a search icon in the empty field. */
  showSearchIcon?: boolean;
  /** Described-by ids (hints and errors) for the input. */
  "aria-describedby"?: string;
};

const OPTION_BUTTON_CLASS =
  "flex min-h-11 w-full rounded-lg px-3 py-2.5 text-left text-base font-medium text-bb-gray-900 hover:bg-bb-gray-50 dark:text-bb-gray-100 dark:hover:bg-muted/50";

const SUGGESTION_PANEL_CLASS =
  "max-h-60 space-y-1 overflow-y-auto rounded-xl border border-bb-gray-200 bg-bb-white p-1 dark:border-bb-gray-700 dark:bg-card";

function compactKey(value: string): string {
  return value.replace(/\s+/g, "").toLowerCase();
}

function filterOptions(
  options: SearchableSelectOption[],
  query: string,
  matchMode: "includes" | "compact",
): SearchableSelectOption[] {
  const trimmed = query.trim();
  if (trimmed.length === 0) {
    return options;
  }

  if (matchMode === "compact") {
    const needle = compactKey(trimmed);
    return options.filter((option) =>
      compactKey(option.label).includes(needle),
    );
  }

  const lower = trimmed.toLowerCase();
  return options.filter((option) => option.label.toLowerCase().includes(lower));
}

export function SearchableSelectField({
  id,
  label,
  value,
  onChange,
  options,
  placeholder = "Search or select…",
  error,
  emptyMessage,
  disabled = false,
  hint,
  changeLabel = "Change",
  openOnEmptyFocus = true,
  revealAllLabel,
  matchMode = "includes",
  showSearchIcon = false,
  "aria-describedby": ariaDescribedBy,
}: SearchableSelectFieldProps) {
  const listboxId = useId();
  const hintId = useId();
  const listRef = useRef<HTMLDivElement>(null);
  // Blur closes the list after a short delay so option clicks can land first.
  // Cancel the timer on focus / reveal, otherwise "Show available bikes" flashes
  // open then the pending blur from leaving the input closes it again.
  const blurTimeoutRef = useRef<number | null>(null);
  const [query, setQuery] = useState("");
  const [focused, setFocused] = useState(false);
  const [revealAll, setRevealAll] = useState(false);
  // The option highlighted with the arrow keys, kept by VALUE (never by
  // position) so a list that changes under the user (options refetched, the
  // filter narrowed) cannot move the highlight onto a different option.
  const [activeValue, setActiveValue] = useState<string | null>(null);

  function clearBlurTimeout() {
    if (blurTimeoutRef.current === null) {
      return;
    }
    window.clearTimeout(blurTimeoutRef.current);
    blurTimeoutRef.current = null;
  }

  useEffect(() => {
    return () => {
      if (blurTimeoutRef.current === null) {
        return;
      }
      window.clearTimeout(blurTimeoutRef.current);
      blurTimeoutRef.current = null;
    };
  }, []);

  const selected = options.find((option) => option.value === value);
  const filtered = filterOptions(options, query, matchMode);
  const queryOpen = query.trim().length > 0;
  const showSuggestions =
    focused &&
    !value &&
    filtered.length > 0 &&
    (openOnEmptyFocus || queryOpen || revealAll);
  // Where the highlight sits in the current list: -1 when nothing is
  // highlighted or the highlighted option is no longer listed.
  const activeIndex =
    activeValue === null
      ? -1
      : filtered.findIndex((option) => option.value === activeValue);

  const describedBy = [hint ? hintId : null, ariaDescribedBy]
    .filter(Boolean)
    .join(" ");

  // Forget a highlight whose option has left the list, so it cannot come back
  // by surprise if that option later returns.
  useEffect(() => {
    if (activeValue !== null && activeIndex === -1) {
      setActiveValue(null);
    }
  }, [activeValue, activeIndex]);

  // Keep the highlighted option visible when arrowing through a long list.
  useEffect(() => {
    if (!showSuggestions || activeIndex < 0) {
      return;
    }

    const option = listRef.current?.querySelector('[aria-selected="true"]');
    if (option && typeof option.scrollIntoView === "function") {
      option.scrollIntoView({ block: "nearest" });
    }
  }, [showSuggestions, activeIndex]);

  useEffect(() => {
    if (!showSuggestions) {
      return;
    }

    const list = listRef.current;
    if (list && typeof list.scrollIntoView === "function") {
      list.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }, [showSuggestions]);

  function selectOption(option: SearchableSelectOption) {
    onChange(option.value);
    setQuery("");
    setActiveValue(null);
    setFocused(false);
    setRevealAll(false);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    // An IME (or an Android predictive keyboard, which reports keyCode 229) uses
    // Enter and the arrows to pick its own candidates. That is never a choice
    // here, so leave the event alone.
    if (event.nativeEvent.isComposing || event.keyCode === 229) {
      return;
    }

    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (filtered.length === 0) {
        return;
      }

      setFocused(true);
      if (!openOnEmptyFocus && !queryOpen) {
        setRevealAll(true);
      }
      const step = event.key === "ArrowDown" ? 1 : -1;
      const from = activeIndex;
      let next = (from + step + filtered.length) % filtered.length;
      if (from === -1 && step === 1) {
        next = 0;
      }
      if (from === -1 && step === -1) {
        next = filtered.length - 1;
      }
      setActiveValue(filtered[next].value);
      return;
    }

    if (event.key !== "Enter") {
      return;
    }

    // Never submit an enclosing form from here.
    event.preventDefault();

    // Selecting can commit a choice at once (for example allocating a job), so
    // Enter only counts when it is deliberate: an option highlighted with the
    // arrow keys (and still listed), or a typed filter whose first match is
    // taken. Enter on an empty box with nothing highlighted does nothing.
    const highlighted = activeIndex >= 0 ? filtered[activeIndex] : undefined;
    const chosen =
      highlighted ?? (query.trim() === "" ? undefined : filtered[0]);
    if (!chosen) {
      return;
    }

    selectOption(chosen);
  }

  if (selected) {
    return (
      <div className="space-y-2">
        <Label
          htmlFor={id}
          className="text-base font-semibold text-bb-gray-900 dark:text-bb-gray-100"
        >
          {label}
        </Label>
        {hint ? (
          <p
            id={hintId}
            className="text-base text-bb-gray-600 dark:text-bb-gray-300"
          >
            {hint}
          </p>
        ) : null}
        <div className="flex items-start gap-2">
          <Input
            id={id}
            readOnly
            value={selected.label}
            aria-invalid={!!error}
            aria-describedby={describedBy || undefined}
            className="h-12 min-h-11 flex-1 px-3 text-base dark:bg-input/30"
          />
          <Button
            type="button"
            variant="outline"
            disabled={disabled}
            className="h-12 min-h-11 shrink-0 rounded-bb-button px-4 text-base font-semibold"
            onClick={() => onChange(null)}
          >
            {changeLabel}
          </Button>
        </div>
        <FieldError message={error} />
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <Label
        htmlFor={id}
        className="text-base font-semibold text-bb-gray-900 dark:text-bb-gray-100"
      >
        {label}
      </Label>
      {hint ? (
        <p
          id={hintId}
          className="text-base text-bb-gray-600 dark:text-bb-gray-300"
        >
          {hint}
        </p>
      ) : null}
      <div className="relative">
        {showSearchIcon ? (
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-bb-gray-500"
            aria-hidden="true"
          />
        ) : null}
        <Input
          id={id}
          role="combobox"
          aria-expanded={showSuggestions}
          aria-controls={listboxId}
          aria-activedescendant={
            showSuggestions && activeIndex >= 0
              ? `${listboxId}-${activeIndex}`
              : undefined
          }
          aria-autocomplete="list"
          aria-invalid={!!error}
          aria-describedby={describedBy || undefined}
          autoComplete="off"
          value={query}
          disabled={disabled || options.length === 0}
          placeholder={placeholder}
          className={cn(
            "h-12 min-h-11 px-3 text-base dark:bg-input/30",
            showSearchIcon && "pl-10",
          )}
          onChange={(event) => {
            setQuery(event.target.value);
            setActiveValue(null);
            setRevealAll(false);
          }}
          onFocus={() => {
            clearBlurTimeout();
            setFocused(true);
          }}
          onBlur={() => {
            clearBlurTimeout();
            blurTimeoutRef.current = window.setTimeout(() => {
              blurTimeoutRef.current = null;
              setFocused(false);
              setActiveValue(null);
              setRevealAll(false);
            }, 150);
          }}
          onKeyDown={handleKeyDown}
        />
      </div>
      {revealAllLabel && !disabled && options.length > 0 ? (
        <Button
          type="button"
          variant="link"
          className="h-auto min-h-11 justify-start px-0 text-base font-semibold text-bb-cta"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            clearBlurTimeout();
            setRevealAll(true);
            setFocused(true);
            document.getElementById(id)?.focus();
          }}
        >
          {revealAllLabel}
        </Button>
      ) : null}
      {showSuggestions ? (
        <div
          ref={listRef}
          id={listboxId}
          role="listbox"
          className={SUGGESTION_PANEL_CLASS}
        >
          {filtered.map((option, index) => (
            <button
              key={option.value}
              id={`${listboxId}-${index}`}
              type="button"
              role="option"
              aria-selected={index === activeIndex}
              className={cn(
                OPTION_BUTTON_CLASS,
                index === activeIndex && "bg-bb-gray-50 dark:bg-muted/50",
              )}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => selectOption(option)}
            >
              {option.label}
            </button>
          ))}
        </div>
      ) : null}
      {options.length === 0 && emptyMessage ? (
        <p className="text-base text-bb-gray-600 dark:text-bb-gray-300">
          {emptyMessage}
        </p>
      ) : null}
      <FieldError message={error} />
    </div>
  );
}
