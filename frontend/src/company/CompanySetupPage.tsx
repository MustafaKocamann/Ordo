import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useRef, useState, type BaseSyntheticEvent } from "react";
import { useForm } from "react-hook-form";
import { useNavigate } from "react-router";
import { errorMessage } from "../api";
import { signOut } from "../auth";
import { t } from "../i18n";
import { Field, Input } from "../ui/fields";
import { Wordmark } from "../ui/SignInPage";
import { companySchema, emptyCompany, useSetUpCompany, type CompanyForm } from "./api";

const setupSchema = companySchema.pick({ name: true });
type Values = { name: string };

/** What every address shows to someone signed in who belongs to no company. */
export function CompanySetupPage() {
  const form = useForm<Values>({
    resolver: zodResolver(setupSchema),
    mode: "onTouched",
    defaultValues: { name: "" },
  });
  const setUp = useSetUpCompany();
  const navigate = useNavigate();
  const [problem, setProblem] = useState<string | null>(null);
  const creating = useRef(false);
  const { errors, isSubmitting } = form.formState;

  useEffect(() => form.setFocus("name"), [form]);

  const submit = (e: BaseSyntheticEvent) =>
    form.handleSubmit(async ({ name }) => {
      if (creating.current) return;
      creating.current = true;
      setProblem(null);
      try {
        const values: CompanyForm = { ...emptyCompany, name };
        await setUp.mutateAsync(values);
        // The dashboard opens, and the gate moves focus to its heading.
        navigate("/");
      } catch (err) {
        setProblem(errorMessage(err));
      } finally {
        creating.current = false;
      }
    })(e);

  return (
    <div className="min-h-screen grid place-items-center px-4 py-10">
      <main className="panel w-full max-w-[400px] !p-8 flex flex-col gap-6">
        <Wordmark />
        <h1 tabIndex={-1}>{t("Set up your company")}</h1>
        <form noValidate onSubmit={submit} className="flex flex-col gap-4">
          <Field label={t("Company name")} required error={errors.name?.message}>
            {({ id, describedBy, invalid }) => (
              <Input
                id={id}
                autoComplete="organization"
                aria-describedby={describedBy}
                invalid={invalid}
                {...form.register("name")}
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
            {isSubmitting ? t("Creating…") : t("Create company")}
          </button>
        </form>
        <p className="text-sm text-ink-muted">
          {t(
            "If your company already uses Ordo, ask a teammate to add your email in Company settings.",
          )}
        </p>
        <button
          type="button"
          className="btn btn-secondary self-start"
          onClick={() => void signOut()}
        >
          {t("Sign out")}
        </button>
      </main>
    </div>
  );
}
