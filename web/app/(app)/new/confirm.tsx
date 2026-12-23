"use client";
import { useEffect, useRef, type ReactNode } from "react";
import { button, cx } from "@/components/ui.tsx";

/** The last look before a reel is made: every text just as the reel will show it. On a phone it comes up from the bottom, where the thumb is. */
export function Confirm({ open, onClose, onSend, rows, children }: { open: boolean; onClose: () => void; onSend: () => void; rows: [name: string, value: string][]; children: ReactNode }) {
  const box = useRef<HTMLDialogElement>(null), title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const d = box.current!;
    // The title gets the focus, so a second press on Enter does not send the reel unread.
    if (open && !d.open) { d.showModal(); title.current?.focus(); } else if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={box} aria-labelledby="confirm-title" onClose={onClose} onClick={(e) => { if (e.target === box.current) onClose(); }}
      className="mx-0 mb-0 mt-auto w-full max-w-none overscroll-contain rounded-t-3xl bg-card text-ink backdrop:bg-ink/55 open:animate-rise md:m-auto md:max-w-md md:rounded-3xl">
      <div className="grid gap-5 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] md:p-6">
        <div>
          <h2 ref={title} id="confirm-title" tabIndex={-1} className="text-xl outline-none">Is everything right?</h2>
          <p className="mt-1 text-[15px] text-soft">Your reel shows exactly this. Nothing else is added.</p>
        </div>
        <dl className="divide-y divide-line rounded-2xl border border-line">
          {rows.map(([name, value]) => (
            <div key={name} className="flex items-baseline justify-between gap-6 px-4 py-3">
              <dt className="shrink-0 text-[15px] text-soft">{name}</dt>
              <dd className={cx("min-w-0 text-right wrap-anywhere", value ? "font-semibold" : "text-[15px] text-soft")}>{value || "Empty, not shown"}</dd>
            </div>))}
        </dl>
        {children}
        <div className="grid gap-2">
          <button type="button" onClick={onSend} className={cx(button.main, "min-h-14 text-base")}>Yes, make my reel</button>
          <button type="button" onClick={onClose} className={button.quiet}>Change something</button>
        </div>
      </div>
    </dialog>
  );
}
