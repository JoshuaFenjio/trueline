"use client";
import { useFormStatus } from "react-dom";
import type { ReactNode } from "react";

// Submit button for server-action forms: the instant it's pressed it shows a
// spinner and disables itself until the action finishes. (React handles these
// forms itself, so the route progress bar never sees the submit.)
export function SubmitButton({ children, className = "", pendingLabel, formAction, formNoValidate, style, ariaLabel }: {
  children: ReactNode; className?: string; pendingLabel?: string;
  formAction?: (fd: FormData) => void | Promise<void>; formNoValidate?: boolean; style?: React.CSSProperties; ariaLabel?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} aria-busy={pending} formAction={formAction} formNoValidate={formNoValidate} style={style} aria-label={ariaLabel}
      className={`inline-flex items-center justify-center gap-2 disabled:cursor-progress ${className}`}>
      {pending && <span className="spinner text-[13px]" aria-hidden="true" />}
      <span>{pending && pendingLabel ? pendingLabel : children}</span>
    </button>
  );
}
