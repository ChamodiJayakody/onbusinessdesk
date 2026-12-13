"use client";

import {
  DEFAULT_PRIMARY,
  DEFAULT_SECONDARY,
  AVAILABLE_DEPARTMENTS,
  buildTheme,
  isHexColor,
  type DepartmentKey,
  OFFERING_CHOICES,
  type Offering,
} from "@obd/domain";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { CinderLatchButton } from "@/components/buttons/cinder-latch-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { BrandPreview } from "./brand-preview";
import { LogoCropper } from "./logo-cropper";

const STEPS = ["Name", "Logo", "Colours", "Departments"] as const;

/** Ready-made colour pairs: the first is the buttons and links, the second the sidebar. */
export const PRESETS = [
  { label: "Navy", primary: "#1e3a5f", secondary: "#111827" },
  { label: "Indigo", primary: "#4255f5", secondary: "#0e1424" },
  { label: "Emerald", primary: "#0a7d5a", secondary: "#10231c" },
  { label: "Crimson", primary: "#c4314b", secondary: "#2a1218" },
  { label: "Amber", primary: "#b45309", secondary: "#2b1d0e" },
  { label: "Violet", primary: "#7c3aed", secondary: "#1c1233" },
  { label: "Slate", primary: "#334155", secondary: "#0f172a" },
];

export function ColourField({
  id,
  label,
  hint,
  value,
  onChange,
}: {
  id: string;
  label: string;
  hint: string;
  value: string;
  onChange: (v: string) => void;
}) {
  const valid = isHexColor(value);
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex items-center gap-2">
        <input
          type="color"
          aria-label={`${label} picker`}
          value={valid ? value : "#000000"}
          onChange={(e) => onChange(e.target.value)}
          className="size-10 shrink-0 cursor-pointer rounded-md border bg-card p-1"
        />
        <Input
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value.trim())}
          maxLength={7}
          spellCheck={false}
          aria-invalid={!valid}
          className="font-mono"
        />
      </div>
      <p className={cn("text-xs", valid ? "text-muted-foreground" : "text-destructive")}>
        {valid ? hint : "Use a colour like #1e3a5f"}
      </p>
    </div>
  );
}

/**
 * The admin's setup for a new business, in four steps: name, logo (cropped to a fixed size), the
 * two brand colours and the departments to switch on. A live picture on the right shows the result.
 * Everything is sent in one form at the end; the server validates it again.
 */
export function SetupWizard({
  action,
  error,
  title,
  email,
}: {
  action: (formData: FormData) => void | Promise<void>;
  error?: string;
  title: string;
  email: string;
}) {
  const [step, setStep] = useState(0);
  const [offering, setOffering] = useState<Offering>("both");
  const [name, setName] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);
  const [logo, setLogo] = useState("");
  const [primary, setPrimary] = useState(DEFAULT_PRIMARY);
  const [secondary, setSecondary] = useState(DEFAULT_SECONDARY);
  const [departments, setDepartments] = useState<DepartmentKey[]>(
    AVAILABLE_DEPARTMENTS.map((d) => d.key),
  );

  const colourOk = isHexColor(primary) && isHexColor(secondary);
  const theme = buildTheme(
    isHexColor(primary) ? primary : null,
    isHexColor(secondary) ? secondary : null,
  );
  const last = step === STEPS.length - 1;

  function next() {
    if (step === 0 && name.trim().length < 2) {
      setNameError("Business name is too short");
      return;
    }
    setNameError(null);
    if (step === 2 && !colourOk) return;
    setStep((s) => Math.min(STEPS.length - 1, s + 1));
  }

  return (
    <div className="mx-auto grid w-full max-w-[1040px] gap-6">
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight">{title}</h1>
        <p className="mt-1.5 text-muted-foreground">
          Signed in as {email}. You will be its Owner. Everything here can be changed later.
        </p>
      </div>

      <ol className="flex flex-wrap gap-2" aria-label="Setup steps">
        {STEPS.map((label, i) => (
          <li
            key={label}
            aria-current={i === step ? "step" : undefined}
            className={cn(
              "flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-semibold",
              i === step
                ? "border-primary bg-primary/15 text-foreground"
                : i < step
                  ? "bg-card text-foreground"
                  : "bg-card text-muted-foreground",
            )}
          >
            <span
              className={cn(
                "flex size-5 items-center justify-center rounded-full text-xs",
                i <= step ? "bg-primary text-primary-foreground" : "bg-muted",
              )}
            >
              {i < step ? <Check className="size-3" strokeWidth={3} aria-hidden /> : i + 1}
            </span>
            {label}
          </li>
        ))}
      </ol>

      <form
        action={action}
        className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]"
        onKeyDown={(e) => {
          // Enter moves to the next step instead of creating the business too early
          if (e.key === "Enter" && !last && (e.target as HTMLElement).tagName === "INPUT") {
            e.preventDefault();
            next();
          }
        }}
      >
        <input type="hidden" name="name" value={name} />
        <input type="hidden" name="offering" value={offering} />
        <input type="hidden" name="logoPng" value={logo} />
        <input type="hidden" name="primaryColor" value={colourOk ? primary : ""} />
        <input type="hidden" name="secondaryColor" value={colourOk ? secondary : ""} />
        {departments.map((d) => (
          <input key={d} type="hidden" name="departments" value={d} />
        ))}

        <div className="grid content-start gap-5 rounded-lg border bg-card p-6">
          {/* every step stays mounted (just hidden) so a cropped logo is not lost when going back */}
          <section hidden={step !== 0} className="grid gap-3">
            <h2 className="text-lg font-bold">What is your business called?</h2>
            <div className="grid gap-2">
              <Label htmlFor="biz-name">Business name</Label>
              <Input
                id="biz-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={100}
                placeholder="e.g. Perera Designs"
                autoFocus
                aria-invalid={Boolean(nameError)}
              />
              {nameError && <p className="text-sm text-destructive">{nameError}</p>}
            </div>
            <fieldset className="mt-2 grid gap-2">
              <legend className="mb-1 text-sm font-semibold">What do you sell?</legend>
              <div className="grid gap-2 sm:grid-cols-3">
                {OFFERING_CHOICES.map((o) => (
                  <label
                    key={o.value}
                    className={cn(
                      "grid cursor-pointer gap-1 rounded-xl border p-3 text-sm has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50",
                      offering === o.value ? "border-primary bg-secondary" : "hover:bg-muted/60",
                    )}
                  >
                    <input
                      type="radio"
                      name="offering-choice"
                      value={o.value}
                      checked={offering === o.value}
                      onChange={() => setOffering(o.value)}
                      className="sr-only"
                    />
                    <span className="font-semibold">{o.label}</span>
                    <span className="text-xs text-muted-foreground">{o.hint}</span>
                  </label>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                The menus follow this. You can change it later in Settings.
              </p>
            </fieldset>
          </section>

          <section hidden={step !== 1} className="grid gap-3">
            <h2 className="text-lg font-bold">Add your logo</h2>
            <p className="text-sm text-muted-foreground">
              Optional. It appears in the sidebar and on your business tile.
            </p>
            <LogoCropper value={logo} onChange={setLogo} />
          </section>

          <section hidden={step !== 2} className="grid gap-4">
            <h2 className="text-lg font-bold">Choose your colours</h2>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Colour sets">
              {PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => {
                    setPrimary(p.primary);
                    setSecondary(p.secondary);
                  }}
                  className={cn(
                    "flex items-center gap-2 rounded-md border bg-card px-2.5 py-1.5 text-sm font-semibold hover:border-primary",
                    primary === p.primary &&
                      secondary === p.secondary &&
                      "border-primary bg-secondary",
                  )}
                >
                  <span className="flex overflow-hidden rounded-sm">
                    <span className="size-4" style={{ background: p.primary }} />
                    <span className="size-4" style={{ background: p.secondary }} />
                  </span>
                  {p.label}
                </button>
              ))}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <ColourField
                id="primary-colour"
                label="Primary colour"
                hint="Buttons, links and highlights."
                value={primary}
                onChange={setPrimary}
              />
              <ColourField
                id="secondary-colour"
                label="Secondary colour"
                hint="The sidebar and top bar."
                value={secondary}
                onChange={setSecondary}
              />
            </div>
            {colourOk && theme.adjusted && (
              <p className="rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground">
                One of these was a little light for white text, so we darkened it slightly to keep
                everything easy to read.
              </p>
            )}
          </section>

          <section hidden={step !== 3} className="grid gap-3">
            <h2 className="text-lg font-bold">Which departments do you need?</h2>
            <p className="text-sm text-muted-foreground">
              Switched-off departments are hidden from the sidebar. You can add them later.
            </p>
            <ul className="grid gap-2">
              {AVAILABLE_DEPARTMENTS.map((d) => {
                const on = departments.includes(d.key);
                return (
                  <li key={d.key}>
                    <label
                      className={cn(
                        "flex items-start gap-3 rounded-md border p-3",
                        d.required ? "bg-muted" : "cursor-pointer hover:border-primary",
                        on && !d.required && "border-primary bg-secondary",
                      )}
                    >
                      <input
                        type="checkbox"
                        className="mt-1 size-4 accent-primary"
                        checked={on}
                        disabled={d.required}
                        onChange={(e) =>
                          setDepartments((cur) =>
                            e.target.checked ? [...cur, d.key] : cur.filter((k) => k !== d.key),
                          )
                        }
                      />
                      <span className="grid">
                        <span className="font-bold">{d.title}</span>
                        <span className="text-sm text-muted-foreground">{d.description}</span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
            <p className="text-xs text-muted-foreground">
              More departments (Sales, Marketing, HR and others) are coming.
            </p>
          </section>

          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2 border-t pt-4">
            {step === 0 ? (
              <Button variant="outline" asChild>
                <Link href="/choose">Cancel</Link>
              </Button>
            ) : (
              <Button key="back" type="button" variant="outline" onClick={() => setStep(step - 1)}>
                <ArrowLeft className="size-4" aria-hidden /> Back
              </Button>
            )}
            {step === 1 && !logo && (
              <Button key="skip" type="button" variant="ghost" onClick={next}>
                Skip for now
              </Button>
            )}
            <span className="ml-auto" />
            {last ? (
              <CinderLatchButton key="create" type="submit" className="px-5 py-2.5 text-[0.95rem]">
                Create business
              </CinderLatchButton>
            ) : (
              <Button key="next" type="button" onClick={next}>
                Next <ArrowRight className="size-4" aria-hidden />
              </Button>
            )}
          </div>
        </div>

        <aside aria-label="Preview" className="grid content-start gap-2">
          <p className="text-sm font-semibold text-muted-foreground">Live preview</p>
          <BrandPreview
            name={name}
            logo={logo}
            primary={colourOk ? primary : null}
            secondary={colourOk ? secondary : null}
            departments={departments}
          />
        </aside>
      </form>
    </div>
  );
}
