"use client";
import { Eye, EyeOff } from "lucide-react";
import { useActionState, useEffect, useState } from "react";
import { button, Field, input, Notice, Spinner } from "@/components/ui.tsx";
import { login } from "@/lib/actions.ts";
import { uploads } from "@/lib/draft.ts";

export function LoginForm({ next }: { next: string }) {
  const [result, send, busy] = useActionState(login, {}), [email, setEmail] = useState(""), [shown, setShown] = useState(false);
  useEffect(() => uploads.forget(), []);
  return (
    <form action={send} className="grid gap-5">
      <input type="hidden" name="next" value={next} />
      <Field id="email" label="Email"><input id="email" name="email" type="email" autoComplete="username" autoCapitalize="none" spellCheck={false} required value={email} onChange={(e) => setEmail(e.target.value)} className={input} /></Field>
      <Field id="password" label="Password">
        <div className="relative">
          <input id="password" name="password" type={shown ? "text" : "password"} autoComplete="current-password" required className={`${input} pr-14`} />
          <button type="button" onClick={() => setShown(!shown)} aria-label={shown ? "Hide password" : "Show password"} className="absolute inset-y-0 right-0 grid w-12 place-items-center rounded-2xl text-soft hover:text-ink">{shown ? <EyeOff aria-hidden className="size-5" /> : <Eye aria-hidden className="size-5" />}</button>
        </div>
      </Field>
      {result.error && !busy && <Notice look="bad">{result.error}</Notice>}
      <button type="submit" disabled={busy} className={button.main}>{busy ? <><Spinner />Logging in ...</> : "Log in"}</button>
    </form>
  );
}
