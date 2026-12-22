"use client";
import { CloudOff, RotateCcw } from "lucide-react";
import { button, Empty } from "@/components/ui.tsx";

export default function Broken({ reset }: { reset: () => void }) {
  return (
    <main className="px-4 py-16">
      <Empty icon={<CloudOff aria-hidden className="size-7" />} title="This page could not be loaded" action={<button type="button" onClick={() => { reset(); location.reload(); }} className={button.main}><RotateCcw aria-hidden className="size-5" />Try again</button>}>
        The app cannot reach its data right now. Please check your internet connection and try again. Your reels are safe.
      </Empty>
    </main>
  );
}
