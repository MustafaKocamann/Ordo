import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useRef, useState, type BaseSyntheticEvent } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { errorMessage } from "../api";
import { signIn } from "../auth";
import { t } from "../i18n";
import { Field, Input } from "./fields";

const email = z.email();

const signInSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, "Enter your email")
    .refine((v) => v === "" || email.safeParse(v).success, "Enter a valid email address"),
  password: z.string().min(1, "Enter your password"),
});
type Values = z.infer<typeof signInSchema>;

/** The Ordo wordmark: three bars and the name. */
export function Wordmark() {
  return (
    <div className="flex items-center gap-2.5 text-[22px] font-bold tracking-tight">
      <span className="inline-flex items-end gap-[3px] h-[22px]" aria-hidden="true">
        <i className="block w-1.5 h-3 rounded-sm bg-sea-green" />
        <i className="block w-1.5 h-[18px] rounded-sm bg-marigold" />
        <i className="block w-1.5 h-[22px] rounded-sm bg-coral" />
      </span>
      Ordo
    </div>
  );
}

/** What every address shows to someone signed out. */
export function SignInPage() {
  const form = useForm<Values>({
    resolver: zodResolver(signInSchema),
    mode: "onTouched",
    defaultValues: { email: "", password: "" },
  });
  const [problem, setProblem] = useState<string | null>(null);
  const signingIn = useRef(false);
  const { errors, isSubmitting } = form.formState;

  useEffect(() => form.setFocus("email"), [form]);

  const submit = (e: BaseSyntheticEvent) =>
    form.handleSubmit(async ({ email, password }) => {
      if (signingIn.current) return;
      signingIn.current = true;
      setProblem(null);
      try {
        await signIn(email, password);
      } catch (err) {
        setProblem(errorMessage(err));
        form.resetField("password");
        form.setFocus("password");
      } finally {
        signingIn.current = false;
      }
    })(e);

  return (
    <div className="min-h-screen grid place-items-center px-4 py-10">
      <main className="panel w-full max-w-[400px] !p-8 flex flex-col gap-6">
        <Wordmark />
        <h1 tabIndex={-1}>{t("Sign in to Ordo")}</h1>
        <form noValidate onSubmit={submit} className="flex flex-col gap-4">
          <Field label={t("Email")} required error={errors.email?.message}>
            {({ id, describedBy, invalid }) => (
              <Input
                id={id}
                type="email"
                autoComplete="username"
                aria-describedby={describedBy}
                invalid={invalid}
                {...form.register("email")}
              />
            )}
          </Field>
          <Field label={t("Password")} required error={errors.password?.message}>
            {({ id, describedBy, invalid }) => (
              <Input
                id={id}
                type="password"
                autoComplete="current-password"
                aria-describedby={describedBy}
                invalid={invalid}
                {...form.register("password")}
              />
            )}
          </Field>
          <div aria-live="polite" role="status" className="text-sm">
            {problem && <p className="font-medium text-raspberry-strong">{problem}</p>}
          </div>
          <button
            type="submit"
            className="btn btn-primary w-full"
            aria-disabled={isSubmitting || undefined}
          >
            {isSubmitting ? t("Signing in…") : t("Sign in")}
          </button>
        </form>
      </main>
    </div>
  );
}
