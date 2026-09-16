"use client";

import { LoaderCircle, Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import {
  CurriculumPrimaryButton,
  CurriculumSecondaryButton,
  RequiredMark,
} from "@/components/academics/mutation-form-helpers";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { createAdminUser } from "@/lib/accounts/client";
import {
  MANAGED_ROLES,
  type AdminUserField,
  type AdminUserRecord,
  type ManagedRole,
} from "@/lib/accounts/types";

const ROLE_LABELS: Record<ManagedRole, string> = {
  TEACHER: "Teacher",
  STUDENT: "Student",
  PARENT: "Parent",
};

interface FormValues {
  username: string;
  role: ManagedRole;
  password: string;
  confirmPassword: string;
  first_name: string;
  last_name: string;
  email: string;
}

const EMPTY_VALUES: FormValues = {
  username: "",
  role: "TEACHER",
  password: "",
  confirmPassword: "",
  first_name: "",
  last_name: "",
  email: "",
};

function validate(values: FormValues) {
  const errors: Partial<Record<AdminUserField | "confirmPassword", string>> =
    {};
  if (!values.username.trim()) {
    errors.username = "Enter a username.";
  }
  if (!values.password) {
    errors.password = "Enter a password.";
  }
  if (values.password && values.password !== values.confirmPassword) {
    errors.confirmPassword = "Passwords do not match.";
  }
  return errors;
}

function mutationErrorMessage(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "User administration is available only to administrators.";
  }
  if (status === 503) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
  return "We could not create this account. Please try again.";
}

interface AdminUserCreateDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (user: AdminUserRecord) => void;
}

export function AdminUserCreateDialog({
  open,
  onOpenChange,
  onCreated,
}: AdminUserCreateDialogProps) {
  const [values, setValues] = useState<FormValues>(EMPTY_VALUES);
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<AdminUserField | "confirmPassword", string>>
  >({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isPending, setIsPending] = useState(false);
  const pendingRef = useRef(false);
  const mountedRef = useRef(true);
  const controllerRef = useRef<AbortController | null>(null);
  const requestGenerationRef = useRef(0);
  const summaryRef = useRef<HTMLDivElement>(null);

  // Reset the form whenever the dialog opens — computed during render
  // (React's documented pattern for adjusting state from a changed derived
  // value) rather than in an effect, since unconditionally calling setState
  // in an effect body causes cascading renders.
  const [committedOpen, setCommittedOpen] = useState(open);
  if (committedOpen !== open) {
    setCommittedOpen(open);
    if (open) {
      setValues(EMPTY_VALUES);
      setFieldErrors({});
      setFormError(null);
    }
  }

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      controllerRef.current?.abort();
    };
  }, []);

  function focusSummary() {
    window.requestAnimationFrame(() => summaryRef.current?.focus());
  }

  function updateField<K extends keyof FormValues>(
    field: K,
    value: FormValues[K],
  ) {
    setValues((current) => ({ ...current, [field]: value }));
    setFieldErrors((current) => {
      if (!current[field as AdminUserField | "confirmPassword"]) {
        return current;
      }
      const next = { ...current };
      delete next[field as AdminUserField | "confirmPassword"];
      return next;
    });
    setFormError(null);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pendingRef.current) return;

    const validationErrors = validate(values);
    if (Object.keys(validationErrors).length > 0) {
      setFieldErrors(validationErrors);
      setFormError("Please correct the highlighted fields.");
      focusSummary();
      return;
    }

    pendingRef.current = true;
    setIsPending(true);
    setFieldErrors({});
    setFormError(null);
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    const generation = requestGenerationRef.current + 1;
    requestGenerationRef.current = generation;

    try {
      const result = await createAdminUser(
        {
          username: values.username.trim(),
          role: values.role,
          password: values.password,
          first_name: values.first_name.trim(),
          last_name: values.last_name.trim(),
          ...(values.email ? { email: values.email } : {}),
        },
        controller.signal,
      );

      if (
        !mountedRef.current ||
        controller.signal.aborted ||
        requestGenerationRef.current !== generation
      ) {
        return;
      }

      if (result.ok && result.status === 201) {
        onCreated(result.data);
        onOpenChange(false);
        return;
      }

      const status = result.ok ? 502 : result.status;
      setFieldErrors(result.ok ? {} : result.fieldErrors);
      setFormError(
        (!result.ok && result.nonFieldError) || mutationErrorMessage(status),
      );
      focusSummary();
    } catch (reason: unknown) {
      if (
        controller.signal.aborted ||
        (reason instanceof DOMException && reason.name === "AbortError")
      ) {
        return;
      }
      if (mountedRef.current && requestGenerationRef.current === generation) {
        setFormError(mutationErrorMessage(0));
        focusSummary();
      }
    } finally {
      if (requestGenerationRef.current === generation) {
        pendingRef.current = false;
        if (mountedRef.current) setIsPending(false);
      }
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next, eventDetails) => {
        if (!next && isPending) {
          eventDetails.cancel();
          return;
        }
        onOpenChange(next);
      }}
    >
      <DialogContent closeDisabled={isPending}>
        <DialogHeader>
          <DialogTitle>Add user</DialogTitle>
          <DialogDescription>
            Create a teacher, student, or parent account. Administrator
            accounts are not created through this form.
          </DialogDescription>
        </DialogHeader>

        <form noValidate onSubmit={(event) => void handleSubmit(event)}>
          <DialogBody className="grid gap-5">
            {formError ? (
              <Alert
                ref={summaryRef}
                variant="destructive"
                role="alert"
                aria-live="assertive"
                tabIndex={-1}
                className="outline-none focus-visible:ring-3 focus-visible:ring-destructive/30"
              >
                <AlertTitle>We could not submit the form.</AlertTitle>
                <AlertDescription>{formError}</AlertDescription>
              </Alert>
            ) : null}

            <div>
              <Label htmlFor="admin-user-username" className="text-foreground">
                Username
                <RequiredMark />
              </Label>
              <Input
                id="admin-user-username"
                value={values.username}
                required
                disabled={isPending}
                aria-invalid={Boolean(fieldErrors.username)}
                aria-describedby={
                  fieldErrors.username ? "admin-user-username-error" : undefined
                }
                onChange={(event) => updateField("username", event.target.value)}
                className="mt-1.5 h-10 rounded-xl px-3 focus-visible:border-sky-500 focus-visible:ring-sky-500/20"
              />
              {fieldErrors.username ? (
                <p
                  id="admin-user-username-error"
                  className="mt-1.5 text-sm text-destructive"
                >
                  {fieldErrors.username}
                </p>
              ) : null}
            </div>

            <div>
              <Label htmlFor="admin-user-role" className="text-foreground">
                Role
                <RequiredMark />
              </Label>
              <Select
                id="admin-user-role"
                value={values.role}
                disabled={isPending}
                onChange={(event) =>
                  updateField("role", event.target.value as ManagedRole)
                }
                className="mt-1.5 h-10 rounded-xl px-3"
              >
                {MANAGED_ROLES.map((role) => (
                  <option key={role} value={role}>
                    {ROLE_LABELS[role]}
                  </option>
                ))}
              </Select>
            </div>

            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <Label htmlFor="admin-user-first-name" className="text-foreground">
                  First name
                </Label>
                <Input
                  id="admin-user-first-name"
                  value={values.first_name}
                  disabled={isPending}
                  onChange={(event) =>
                    updateField("first_name", event.target.value)
                  }
                  className="mt-1.5 h-10 rounded-xl px-3 focus-visible:border-sky-500 focus-visible:ring-sky-500/20"
                />
              </div>
              <div>
                <Label htmlFor="admin-user-last-name" className="text-foreground">
                  Last name
                </Label>
                <Input
                  id="admin-user-last-name"
                  value={values.last_name}
                  disabled={isPending}
                  onChange={(event) =>
                    updateField("last_name", event.target.value)
                  }
                  className="mt-1.5 h-10 rounded-xl px-3 focus-visible:border-sky-500 focus-visible:ring-sky-500/20"
                />
              </div>
            </div>

            <div>
              <Label htmlFor="admin-user-email" className="text-foreground">
                Email
              </Label>
              <Input
                id="admin-user-email"
                type="email"
                autoComplete="email"
                value={values.email}
                disabled={isPending}
                aria-invalid={Boolean(fieldErrors.email)}
                aria-describedby={
                  fieldErrors.email
                    ? "admin-user-email-help admin-user-email-error"
                    : "admin-user-email-help"
                }
                onChange={(event) => updateField("email", event.target.value)}
                className="mt-1.5 h-10 rounded-xl px-3 focus-visible:border-sky-500 focus-visible:ring-sky-500/20"
              />
              <p
                id="admin-user-email-help"
                className="mt-1.5 text-sm text-muted-foreground"
              >
                Optional. Used to send the account setup invitation.
              </p>
              {fieldErrors.email ? (
                <p
                  id="admin-user-email-error"
                  className="mt-1.5 text-sm text-destructive"
                >
                  {fieldErrors.email}
                </p>
              ) : null}
            </div>

            <div>
              <Label htmlFor="admin-user-password" className="text-foreground">
                Password
                <RequiredMark />
              </Label>
              <Input
                id="admin-user-password"
                type="password"
                autoComplete="new-password"
                value={values.password}
                required
                disabled={isPending}
                aria-invalid={Boolean(fieldErrors.password)}
                aria-describedby={
                  fieldErrors.password ? "admin-user-password-error" : undefined
                }
                onChange={(event) => updateField("password", event.target.value)}
                className="mt-1.5 h-10 rounded-xl px-3 focus-visible:border-sky-500 focus-visible:ring-sky-500/20"
              />
              {fieldErrors.password ? (
                <p
                  id="admin-user-password-error"
                  className="mt-1.5 text-sm text-destructive"
                >
                  {fieldErrors.password}
                </p>
              ) : null}
            </div>

            <div>
              <Label
                htmlFor="admin-user-confirm-password"
                className="text-foreground"
              >
                Confirm password
                <RequiredMark />
              </Label>
              <Input
                id="admin-user-confirm-password"
                type="password"
                autoComplete="new-password"
                value={values.confirmPassword}
                required
                disabled={isPending}
                aria-invalid={Boolean(fieldErrors.confirmPassword)}
                aria-describedby={
                  fieldErrors.confirmPassword
                    ? "admin-user-confirm-password-error"
                    : undefined
                }
                onChange={(event) =>
                  updateField("confirmPassword", event.target.value)
                }
                className="mt-1.5 h-10 rounded-xl px-3 focus-visible:border-sky-500 focus-visible:ring-sky-500/20"
              />
              {fieldErrors.confirmPassword ? (
                <p
                  id="admin-user-confirm-password-error"
                  className="mt-1.5 text-sm text-destructive"
                >
                  {fieldErrors.confirmPassword}
                </p>
              ) : null}
            </div>
          </DialogBody>

          <DialogFooter>
            <DialogClose
              render={<CurriculumSecondaryButton type="button" disabled={isPending} />}
            >
              Cancel
            </DialogClose>
            <CurriculumPrimaryButton type="submit" disabled={isPending}>
              {isPending ? (
                <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
              ) : (
                <Plus aria-hidden="true" className="size-4" />
              )}
              {isPending ? "Creating…" : "Create user"}
            </CurriculumPrimaryButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
