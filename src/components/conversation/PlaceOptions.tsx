"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";

import { Button } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { hasZhuyin, isInputMethodKey } from "@/lib/chat/display";
import { cn } from "@/lib/utils";

export interface PlaceFact {
  text: string;
  /** Something to notice before choosing: closed that day, already planned. */
  warn?: boolean;
}

export interface PlaceOptionItem {
  id: string;
  name: string;
  facts: readonly PlaceFact[];
}

/** 「其他」: the traveler's own words, to search this step's places again. */
export interface PlaceSearch {
  open: boolean;
  onOpen: () => void;
  text: string;
  onTextChange: (text: string) => void;
  onSearch: () => void;
  searching: boolean;
  /** Can't search at all, e.g. today's messages are used up. */
  disabled?: boolean;
  /** Why the last search changed nothing, or why there can't be one. */
  message?: string;
  maxLength: number;
  placeholder?: string;
}

export interface PlaceOptionsProps {
  /** What is being chosen, for screen readers. */
  label: string;
  options: readonly PlaceOptionItem[];
  value: string;
  onValueChange: (id: string) => void;
  disabled?: boolean;
  search: PlaceSearch;
  className?: string;
}

/** A place's facts on one line, wrapping on a narrow card. */
export function PlaceFacts({
  facts,
  className,
}: {
  facts: readonly PlaceFact[];
  className?: string;
}) {
  return (
    <span
      className={cn(
        "flex flex-wrap gap-x-2 text-xs text-muted-foreground",
        className,
      )}
    >
      {facts.map((fact) => (
        <span key={fact.text} className={cn(fact.warn && "text-warning")}>
          {fact.text}
        </span>
      ))}
    </span>
  );
}

function SearchForm({ search }: { search: PlaceSearch }) {
  const id = useId();
  const composing = useRef(false);
  const compositionEndedAt = useRef(-Infinity);
  const [zhuyinHint, setZhuyinHint] = useState(false);
  const unpicked = hasZhuyin(search.text);
  const canSearch =
    !search.searching && !search.disabled && search.text.trim().length > 0;

  const submit = () => {
    if (!canSearch) return;
    if (unpicked) setZhuyinHint(true);
    else search.onSearch();
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    // An Enter that picks a character belongs to the input method.
    const ime = {
      composing: composing.current,
      msSinceCompositionEnd: e.timeStamp - compositionEndedAt.current,
    };
    if (e.key !== "Enter" || isInputMethodKey(e.nativeEvent, ime)) return;
    e.preventDefault();
    submit();
  };

  return (
    <Field className="p-3">
      <FieldLabel htmlFor={id}>想找什麼？</FieldLabel>
      <div className="flex gap-2">
        <Input
          id={id}
          autoFocus
          value={search.text}
          maxLength={search.maxLength}
          placeholder={search.placeholder}
          disabled={search.disabled}
          // Not disabled while searching, which would drop the focus.
          readOnly={search.searching}
          aria-describedby={search.message ? `${id}-message` : undefined}
          onChange={(e) => {
            setZhuyinHint(false);
            search.onTextChange(e.target.value);
          }}
          onKeyDown={onKeyDown}
          onCompositionStart={() => (composing.current = true)}
          onCompositionEnd={(e) => {
            composing.current = false;
            compositionEndedAt.current = e.timeStamp;
          }}
          className="h-11 flex-1 sm:h-10"
        />
        <Button
          variant="outline"
          loading={search.searching}
          disabled={!canSearch}
          onClick={submit}
          className="h-11 sm:h-10"
        >
          {search.searching ? "重找中…" : "重找"}
        </Button>
      </div>
      {zhuyinHint && unpicked && (
        <FieldDescription className="text-xs">
          還有沒選完的注音，選好字再重找。
        </FieldDescription>
      )}
      {search.message && (
        <FieldError id={`${id}-message`} className="text-xs">
          {search.message}
        </FieldError>
      )}
    </Field>
  );
}

/** The places found for one change, one to choose, and 「其他」 to search again. */
export function PlaceOptions({
  label,
  options,
  value,
  onValueChange,
  disabled,
  search,
  className,
}: PlaceOptionsProps) {
  const group = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(search.open);
  // New places close the field that had the focus: hand it to the chosen one,
  // which also reads it out.
  useEffect(() => {
    if (wasOpen.current && !search.open)
      group.current
        ?.querySelector<HTMLElement>('[role="radio"][data-state="checked"]')
        ?.focus();
    wasOpen.current = search.open;
  }, [search.open]);

  return (
    <div
      data-slot="place-options"
      className={cn(
        "divide-y divide-border overflow-hidden rounded-lg border border-border",
        className,
      )}
    >
      <RadioGroup
        ref={group}
        aria-label={label}
        value={value}
        onValueChange={onValueChange}
        disabled={disabled || search.searching}
        className="gap-0 divide-y divide-border"
      >
        {options.map((option) => (
          <label
            key={option.id}
            className={cn(
              "group flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2 transition-colors hover:bg-accent",
              "has-data-[state=checked]:bg-accent has-disabled:cursor-not-allowed has-disabled:opacity-50",
              "has-focus-visible:ring-2 has-focus-visible:ring-ring has-focus-visible:ring-inset",
            )}
          >
            <RadioGroupItem
              value={option.id}
              className="focus-visible:ring-0 focus-visible:ring-offset-0 disabled:opacity-100"
            />
            <span className="min-w-0 flex-1 break-words">
              <span className="block text-sm text-foreground group-has-data-[state=checked]:font-medium">
                {option.name}
              </span>
              <PlaceFacts
                facts={option.facts}
                className="group-has-data-[state=checked]:text-foreground"
              />
            </span>
          </label>
        ))}
      </RadioGroup>
      {search.open ? (
        <SearchForm search={search} />
      ) : (
        <button
          type="button"
          disabled={disabled}
          onClick={search.onOpen}
          className="flex min-h-11 w-full items-center px-3 pl-10 text-left text-sm text-muted-foreground transition-colors outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset disabled:opacity-50"
        >
          其他…
        </button>
      )}
    </div>
  );
}
