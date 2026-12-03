"use client";

import { startTransition, useActionState, type FormEvent } from "react";
import type { ActionState } from "./action-state";

type Action = (prev: ActionState, formData: FormData) => Promise<ActionState>;

/**
 * Like useActionState, but submits via onSubmit so React does NOT reset the form
 * after the action (React 19 resets <form action> forms, wiping input on validation errors).
 * `beforeSubmit` can run client validation; return false to cancel.
 */
export function useFormAction(action: Action, beforeSubmit?: (fd: FormData) => boolean) {
  const [state, dispatch, pending] = useActionState(action, {});
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    if (beforeSubmit && !beforeSubmit(fd)) return;
    startTransition(() => dispatch(fd));
  };
  return [state, onSubmit, pending] as const;
}
