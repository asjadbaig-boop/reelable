// The small building blocks every page uses, so all pages look the same.
import { CircleAlert, CircleCheck, Info, LoaderCircle, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";

export const cx = (...names: (string | false | null | undefined)[]) => names.filter(Boolean).join(" ");

const BUTTON = "inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl px-5 text-[15px] font-semibold transition duration-150 select-none active:scale-[.98] disabled:cursor-not-allowed disabled:opacity-45 disabled:active:scale-100";
export const button = {
  main: `${BUTTON} bg-accent text-white hover:bg-accent-deep`,
  quiet: `${BUTTON} border border-line bg-card hover:border-field`,
  danger: `${BUTTON} text-bad hover:bg-bad-pale`,
};
export const card = "rounded-3xl border border-line bg-card shadow-card";
export const input = "block min-h-12 w-full rounded-2xl border border-field bg-card px-4 text-base placeholder:text-field focus:border-accent focus:outline-2 focus:outline-offset-0 focus:outline-accent/30 aria-invalid:border-bad";

export const Spinner = ({ className = "size-5" }: { className?: string }) => <LoaderCircle aria-hidden className={cx("animate-spin", className)} />;

/** A labelled field. The hint always stays visible, the error takes its place. */
export function Field({ id, label, hint, error, optional, children }: { id: string; label: string; hint?: ReactNode; error?: string; optional?: boolean; children: ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-[15px] font-medium">{label}{optional && <span className="font-normal text-soft"> (optional)</span>}</label>
      {children}
      {(error || hint) && <p id={`${id}-hint`} role={error ? "alert" : undefined} className={cx("text-sm", error ? "font-medium text-bad" : "text-soft")}>{error || hint}</p>}
    </div>
  );
}

const LOOKS = {
  bad: ["bg-bad-pale text-bad", CircleAlert], wait: ["bg-wait-pale text-wait", TriangleAlert], good: ["bg-good-pale text-good", CircleCheck], info: ["bg-accent-pale text-accent-deep", Info],
} as const;
/** A message on the page. Errors are read out at once by screen readers. */
export function Notice({ look, children, className }: { look: keyof typeof LOOKS; children: ReactNode; className?: string }) {
  const [colours, Icon] = LOOKS[look];
  return (
    <div role={look === "bad" ? "alert" : "status"} className={cx("flex gap-3 rounded-2xl px-4 py-3 text-[15px]", colours, className)}>
      <Icon aria-hidden className="mt-0.5 size-5 shrink-0" /><div className="min-w-0 grow">{children}</div>
    </div>
  );
}

/** Before a reel is sent: what happens when nobody is there to make it. */
export const Offline = ({ className }: { className?: string }) => (
  <Notice look="wait" className={className}><strong>Editor offline.</strong> The computer that makes the reels is not running right now. You can still send your reel: it is saved, waits, and starts by itself as soon as the editor is back.</Notice>);

export function Bar({ value, label, className }: { value: number; label: string; className?: string }) {
  return (
    <div role="progressbar" aria-label={label} aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100} className={cx("h-2 overflow-hidden rounded-full bg-line", className)}>
      <div className="h-full origin-left rounded-full bg-accent transition-transform duration-500 ease-out" style={{ transform: `scaleX(${Math.max(0.02, value / 100)})` }} />
    </div>
  );
}

export function Mark({ className = "size-8" }: { className?: string }) {
  return <svg aria-hidden viewBox="0 0 32 32" className={className}><rect width="32" height="32" rx="9" className="fill-accent" /><path d="M12.2 9.6v12.8a.9.9 0 0 0 1.37.77l10.4-6.4a.9.9 0 0 0 0-1.54l-10.4-6.4a.9.9 0 0 0-1.37.77Z" fill="#fff" /><rect x="7" y="9" width="2.6" height="14" rx="1.3" fill="#fff" opacity=".55" /></svg>;
}

export function Empty({ icon, title, children, action }: { icon: ReactNode; title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className={cx(card, "mx-auto grid max-w-lg justify-items-center gap-3 px-6 py-12 text-center")}>
      <span className="grid size-14 place-items-center rounded-2xl bg-accent-pale text-accent">{icon}</span>
      <h2 className="mt-2 text-xl">{title}</h2>
      <div className="max-w-sm text-soft">{children}</div>
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}
