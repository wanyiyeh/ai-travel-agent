"use client";

import { useId, type ReactNode } from "react";

import { cn } from "@/lib/utils";

/** Props a control inside `Field` must spread so the label and messages connect. */
export interface FieldControlProps {
  id: string;
  "aria-describedby"?: string;
  "aria-invalid"?: true;
}

export interface FieldProps {
  label: ReactNode;
  /** Shown after the label as "（選填）". */
  optional?: boolean;
  /** Help text under the control; replaced by `error` when there is one. */
  hint?: ReactNode;
  error?: ReactNode;
  className?: string;
  children: (control: FieldControlProps) => ReactNode;
}

/**
 * Label, control and help/error text for one form value.
 *
 *   <Field label="去程日期" hint="當地時間">
 *     {(control) => <Input type="date" {...control} />}
 *   </Field>
 */
export function Field({ label, optional = false, hint, error, className, children }: FieldProps) {
  const id = useId();
  const messageId = `${id}-message`;
  const message = error ?? hint;
  return (
    <div data-slot="field" className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className="text-xs font-medium text-muted-foreground">
        {label}
        {optional && <span className="font-normal">（選填）</span>}
      </label>
      {children({
        id,
        "aria-describedby": message ? messageId : undefined,
        "aria-invalid": error ? true : undefined,
      })}
      {message && (
        <p
          id={messageId}
          className={cn("text-2xs", error ? "text-destructive" : "text-muted-foreground")}
          aria-live={error ? "polite" : undefined}
        >
          {message}
        </p>
      )}
    </div>
  );
}
