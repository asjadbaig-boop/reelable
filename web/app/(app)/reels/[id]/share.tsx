"use client";
import { Download, Share2 } from "lucide-react";
import { useEffect, useState } from "react";
import { button, cx, Spinner } from "@/components/ui.tsx";

/**
 * Hands the video itself to WhatsApp, Instagram and so on. Phones open their share window only right after a tap,
 * and loading the file takes longer than that, so there are two taps: get it ready, then share.
 */
export function Share({ video, download, name }: { video: string; download: string; name: string }) {
  const [can, setCan] = useState(false), [part, setPart] = useState<number | null>(null), [file, setFile] = useState<File | null>(null), [error, setError] = useState("");
  useEffect(() => { try { setCan(!!navigator.canShare?.({ files: [new File([""], "reel.mp4", { type: "video/mp4" })] })); } catch { /* this browser cannot share files */ } }, []);

  const prepare = async () => {
    setError(""); setPart(0);
    try {
      const r = await fetch(video), all = Number(r.headers.get("content-length")), pieces: BlobPart[] = [];
      if (!r.ok || !r.body) throw new Error();
      let have = 0;
      for (const reader = r.body.getReader(); ;) {
        const { done, value } = await reader.read();
        if (done) break;
        pieces.push(value); have += value.length; if (all) setPart(Math.floor(have / all * 100));
      }
      setFile(new File(pieces, name, { type: "video/mp4" }));
    } catch { setError("The video could not be loaded. Please check your connection, or use Download."); }
    setPart(null);
  };
  const share = () => navigator.share({ files: [file!] }).catch((e) => { if (e?.name !== "AbortError") setError("Sharing did not work here. Please use Download."); });

  return (
    <div className="grid gap-2">
      <div className={cx("grid gap-2", can && "grid-cols-2")}>
        {can && <button type="button" onClick={file ? share : prepare} disabled={part !== null} className={button.main}>{part !== null ? <><Spinner />{part}%</> : <><Share2 aria-hidden className="size-5" />{file ? "Share now" : "Share"}</>}</button>}
        <a href={download} className={can ? button.quiet : button.main}><Download aria-hidden className="size-5" />Download</a>
      </div>
      {file && <p role="status" className="text-center text-sm text-soft">The video is ready. Tap "Share now".</p>}
      {error && <p role="alert" className="text-sm font-medium text-bad">{error}</p>}
    </div>
  );
}
