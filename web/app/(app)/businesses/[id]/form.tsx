"use client";
import { ImagePlus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import { Picker } from "@/components/files.tsx";
import { Bar, button, card, cx, Field, input, Notice, Spinner } from "@/components/ui.tsx";
import { deleteBusiness, saveBusiness, type Result } from "@/lib/actions.ts";
import { check, sendFile } from "@/lib/draft.ts";
import { Refused } from "@/lib/send.ts";

type Logo = { preview: string; key: string | null; part: number | null };
const NO_ANSWER: Result = { error: "No answer from the server. Please try again." };

export function BusinessForm(b: { id: string | null; name: string; phone: string; address: string; logoKey: string | null; logo: string | null }) {
  const [name, setName] = useState(b.name), [phone, setPhone] = useState(b.phone), [address, setAddress] = useState(b.address);
  const [logo, setLogo] = useState<Logo | null>(b.logo ? { preview: b.logo, key: b.logoKey, part: null } : null), [logoError, setLogoError] = useState("");
  const [result, setResult] = useState<Result>({}), [busy, start] = useTransition(), [sure, setSure] = useState(false), stop = useRef<AbortController>(null);
  useEffect(() => () => stop.current?.abort(), []);

  const choose = async ([file]: File[]) => {
    if (!file) return;
    stop.current?.abort(); setLogoError("");
    const preview = URL.createObjectURL(file), { wrong } = await check("business", file, preview);
    if (wrong) { setLogoError(wrong); return; }
    const mine = stop.current = new AbortController();
    setLogo({ preview, key: null, part: 0 });
    try {
      const key = await sendFile(file, { kind: "business", reelId: null, ticket: null, onTicket: () => {}, signal: mine.signal, moved: (n) => setLogo({ preview, key: null, part: Math.floor(n / file.size * 100) }) });
      setLogo({ preview, key, part: null });
    } catch (e) { if (!mine.signal.aborted) { setLogo(null); setLogoError(e instanceof Refused ? e.message : "The logo did not arrive. Please check your connection and choose it again."); } }
  };
  // After a success the server opens the list, so nothing comes back from these two.
  const save = () => start(async () => setResult(name.trim() ? await saveBusiness({ id: b.id, name, phone, address, logoKey: logo?.key ?? null }).catch(notMoved) ?? {} : { error: "Please enter the name of the business." }));
  const remove = () => start(async () => setResult(await deleteBusiness(b.id!).catch(notMoved) ?? {}));

  return (
    <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <div className={cx(card, "grid gap-5 p-5 md:p-6")}>
        <Field id="name" label="Business name"><input id="name" value={name} required maxLength={80} autoComplete="organization" onChange={(e) => setName(e.target.value)} className={input} /></Field>
        <Field id="phone" label="Phone" optional hint="Shown in the reel exactly as you type it."><input id="phone" type="tel" inputMode="tel" value={phone} maxLength={40} autoComplete="tel" onChange={(e) => setPhone(e.target.value)} className={input} /></Field>
        <Field id="address" label="Address" optional hint="Shown at the end of the reel."><input id="address" value={address} maxLength={120} autoComplete="street-address" onChange={(e) => setAddress(e.target.value)} className={input} /></Field>
        <div className="grid gap-2">
          <p className="text-[15px] font-medium">Logo <span className="font-normal text-soft">(optional)</span></p>
          {logo && (
            <div className="flex items-center gap-4">
              <span className="size-20 shrink-0 overflow-hidden rounded-2xl border border-line bg-white"><img src={logo.preview} alt="Your logo" className="size-full object-contain p-1.5" /></span>
              {logo.part !== null ? <Bar value={logo.part} label="Upload of the logo" className="grow" /> : <button type="button" onClick={() => setLogo(null)} className="min-h-11 text-[15px] font-semibold text-soft hover:text-ink">Remove logo</button>}
            </div>)}
          <Picker id="logo" accept="image/png,image/jpeg,image/webp" onFiles={choose} invalid={!!logoError} className="min-h-14"><ImagePlus aria-hidden className="size-5 text-accent" /><span className="font-medium">{logo ? "Choose another logo" : "Choose a logo"}</span></Picker>
          {logoError ? <p role="alert" className="text-sm font-medium text-bad">{logoError}</p> : <p className="text-sm text-soft">PNG with a clear background looks best.</p>}
        </div>
      </div>
      {result.error && !busy && <Notice look="bad">{result.error}</Notice>}
      <button type="submit" disabled={busy || logo?.part != null} className={cx(button.main, "min-h-14")}>{busy && !sure ? <><Spinner />Saving ...</> : "Save"}</button>
      {b.id && (sure ? (
        <div className={cx(card, "grid gap-4 p-5")}>
          <p className="text-[15px]">Delete {b.name}? Reels you have already made stay as they are.</p>
          <div className="grid grid-cols-2 gap-2"><button type="button" onClick={() => setSure(false)} disabled={busy} className={button.quiet}>Keep it</button><button type="button" onClick={remove} disabled={busy} className={button.danger}>{busy ? <Spinner /> : <Trash2 aria-hidden className="size-5" />}Delete</button></div>
        </div>
      ) : <button type="button" onClick={() => setSure(true)} className={cx(button.danger, "justify-self-center")}><Trash2 aria-hidden className="size-5" />Delete this business</button>)}
    </form>
  );
}

/** A redirect of the server arrives here as an "error" that Next.js needs to see. */
function notMoved(e: unknown): Result {
  if (typeof e === "object" && e && "digest" in e && String(e.digest).startsWith("NEXT_REDIRECT")) throw e;
  return NO_ANSWER;
}
