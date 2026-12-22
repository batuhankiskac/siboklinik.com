"use client";

import { useSyncExternalStore } from "react";
import { useFormStatus } from "react-dom";

const subscribe = () => () => {};

interface SubmitButtonProps {
  children: React.ReactNode;
  pendingText?: string;
  className?: string;
  confirmMessage?: string;
  pending?: boolean;
  // Disables without switching to pendingText (e.g. a sibling action is running).
  disabled?: boolean;
}

export default function SubmitButton({
  children,
  pendingText = "Kaydediliyor...",
  className,
  confirmMessage,
  pending: pendingOverride,
  disabled = false,
}: SubmitButtonProps) {
  // Disabled in the server HTML. A submit before React is ready would skip the
  // confirmation (React replays it afterwards) or lose the typed text (the
  // browser sends the form itself).
  const ready = useSyncExternalStore(subscribe, () => true, () => false);
  const status = useFormStatus();
  const pending = pendingOverride ?? status.pending;

  return (
    <button
      type="submit"
      disabled={!ready || pending || disabled}
      className={className}
      onClick={(event) => {
        if (confirmMessage && !window.confirm(confirmMessage)) {
          event.preventDefault();
        }
      }}
    >
      {pending ? pendingText : children}
    </button>
  );
}
