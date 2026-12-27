import { Check } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { useNavigate } from "react-router";
import { displayName, initials, signOut, useAccount } from "../auth";
import { t } from "../i18n";
import { setThemeChoice, useThemeChoice, type ThemeChoice } from "../theme";

const THEMES: { value: ThemeChoice; label: string }[] = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "System" },
];

const ITEM =
  "flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-[15px] outline-none data-[highlighted]:bg-cerulean-tint";

/** The round initials button at the right of the top bar, and its menu: who, the theme, company settings, sign out. */
export function UserMenu() {
  const account = useAccount();
  const choice = useThemeChoice();
  const navigate = useNavigate();
  if (!account) return null;

  return (
    // Not modal: a modal menu locks the page's scroll, and the scrollbar it hides shifts the page.
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger
        aria-label={t("Account menu")}
        className="grid h-9 w-9 place-items-center rounded-full bg-sea-green text-sm font-semibold text-midnight"
      >
        <span aria-hidden="true">{initials(account)}</span>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={6}
          className="z-30 min-w-60 rounded-[10px] bg-raised p-1 shadow-[var(--shadow-panel),0_0_0_1px_var(--color-grid)]"
        >
          <div className="px-3 pb-2 pt-2.5">
            <p className="font-semibold">{displayName(account)}</p>
            {account.name && <p className="text-[13px] text-ink-muted">{account.email}</p>}
          </div>
          <DropdownMenu.Label className="px-3 pb-1 pt-2 text-xs font-medium text-ink-muted">
            {t("Theme")}
          </DropdownMenu.Label>
          <DropdownMenu.RadioGroup
            value={choice}
            onValueChange={(next) => setThemeChoice(next as ThemeChoice)}
          >
            {THEMES.map(({ value, label }) => (
              <DropdownMenu.RadioItem
                key={value}
                value={value}
                className={ITEM}
                // Choosing a theme applies it at once and keeps the menu open.
                onSelect={(e) => e.preventDefault()}
              >
                <span className="grid w-4 place-items-center">
                  <DropdownMenu.ItemIndicator>
                    <Check size={15} aria-hidden="true" className="text-sea-green-text" />
                  </DropdownMenu.ItemIndicator>
                </span>
                {t(label)}
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
          <DropdownMenu.Item className={ITEM} onSelect={() => navigate("/settings/company")}>
            {t("Company settings")}
          </DropdownMenu.Item>
          <DropdownMenu.Item className={ITEM} onSelect={() => navigate("/import")}>
            {t("Import records")}
          </DropdownMenu.Item>
          <DropdownMenu.Separator className="mx-1 my-1 h-px bg-grid" />
          <DropdownMenu.Item className={ITEM} onSelect={() => void signOut()}>
            {t("Sign out")}
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
