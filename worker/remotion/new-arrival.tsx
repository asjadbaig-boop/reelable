import type { CSSProperties, ReactNode } from "react";
import { AbsoluteFill, Easing, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import type { Brand } from "../../shared/plan.ts";
import { CARD, H, LOGO, PRICE, pathAt, SAFE, videoPlace, W, type PathPoint } from "../src/layout.ts";
import type { Page } from "../src/pages.ts";
import type { Timeline } from "../src/timeline.ts";
import { Captions } from "./captions.tsx";
import { FONT, textWidth } from "./fonts.ts";

export type NewArrivalProps = {
  video: string; speechFrames: number; frames: number; pages: Page[]; timeline: Timeline; path: PathPoint[]; joins: number[];
  brand: Brand; callToAction: string; color: string; ink: string; accent: string;
  logo: { file: string; width: number; height: number; tile: boolean } | null;
  photos: string[]; hookBottom: number;
};

const ease = Easing.bezier(0.22, 1, 0.36, 1);
const clamped = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
/** 0 to 1 when something starts, back to 0 when it ends. */
const show = (t: number, start: number, end: number, move = 0.35) =>
  interpolate(t, [start, start + move], [0, 1], { ...clamped, easing: ease }) * interpolate(t, [end - move, end], [1, 0], { ...clamped, easing: Easing.inOut(Easing.cubic) });

/** Largest letters that fit the box in 1 to 3 lines, with lines of similar length. */
function fit(text: string, w: number, h: number, max: number, lineHeight = 1.12) {
  const words = text.split(/\s+/), tries: string[][] = [[text]];
  for (let i = 1; i < words.length; i++) {
    tries.push([words.slice(0, i).join(" "), words.slice(i).join(" ")]);
    for (let j = i + 1; j < words.length; j++) tries.push([words.slice(0, i).join(" "), words.slice(i, j).join(" "), words.slice(j).join(" ")]);
  }
  return tries.map((lines) => ({ lines, size: Math.min(max, w / Math.max(...lines.map(textWidth)), h / (lines.length * lineHeight)) }))
    .reduce((a, b) => b.size > a.size * 1.02 ? b : a);
}

const Text = ({ text, w, h, max, style, line = 1.12 }: { text: string; w: number; h: number; max: number; style?: CSSProperties; line?: number }) => {
  const f = fit(text, w, h, max, line);
  return <div style={{ fontFamily: FONT, fontWeight: 800, fontSize: f.size, lineHeight: line, ...style }}>
    {f.lines.map((l, i) => <div key={i} style={{ whiteSpace: "nowrap" }}>{l}</div>)}</div>;
};

const Logo = ({ logo, w, h }: { logo: NonNullable<NewArrivalProps["logo"]>; w: number; h: number }) => {
  const k = Math.min(w / logo.width, h / logo.height);
  return <Img src={staticFile(logo.file)} style={{ width: logo.width * k, height: logo.height * k, display: "block",
    borderRadius: logo.tile ? 16 : 0, filter: logo.tile ? undefined : "drop-shadow(0 2px 8px rgba(0,0,0,.45))" }} />;
};

const Offer = ({ text, w, h, max, p }: { text: string; w: number; h: number; max: number; p: NewArrivalProps }) => (
  <div style={{ display: "inline-block", background: p.ink, color: p.color, borderRadius: 22, padding: "14px 24px" }}>
    <Text text={text} w={w - 48} h={h - 28} max={max} />
  </div>
);

const Photo = ({ src, box, zoom = 1 }: { src: string; box: { w: number; h: number }; zoom?: number }) => (
  <div style={{ width: box.w, height: box.h, borderRadius: 30, overflow: "hidden", boxShadow: "0 18px 50px rgba(0,0,0,.32)", background: "#fff" }}>
    <Img src={staticFile(src)} style={{ width: "100%", height: "100%", objectFit: "cover", transform: `scale(${zoom})` }} />
  </div>
);

const Speaker = ({ p, card }: { p: NewArrivalProps; card: number }) => {
  const { fps } = useVideoConfig();
  const frame = useCurrentFrame(), t = frame / fps;
  const z = p.timeline.zooms.find((r) => t >= r.start - 1e-6 && t < r.end - 1e-6);
  const zoom = z ? interpolate(t, [z.start, z.end], [1, 1.07], clamped) : 1;
  const v = videoPlace(pathAt(p.path, t, p.joins), card, zoom);
  const src = staticFile(p.video);
  const gap = v.box.h - (v.y + H * v.scale);
  return (
    <div style={{ position: "absolute", left: v.box.x, top: v.box.y, width: v.box.w, height: v.box.h, borderRadius: v.radius, overflow: "hidden",
      boxShadow: card > 0 ? `0 18px 50px rgba(0,0,0,${0.32 * card})` : undefined }}>
      <div style={{ position: "absolute", left: 0, top: 0, width: W, height: H, transformOrigin: "0 0", transform: `translate(${v.x}px, ${v.y}px) scale(${v.scale})` }}>
        {/* When the picture moves up, the last bit of it is stretched and blurred to fill the strip below, behind Instagram's text. */}
        {gap > 0.5 ? <div style={{ position: "absolute", top: H - 200, left: 0, width: W, height: 700, overflow: "hidden" }}>
          <OffthreadVideo muted src={src} style={{ position: "absolute", left: -W * 0.05, top: -(H - 100) * 8, width: W * 1.1, height: H * 8, maxWidth: "none", objectFit: "fill", filter: "blur(30px)" }} /></div> : null}
        <OffthreadVideo muted src={src} style={{ position: "absolute", width: W, height: H,
          maskImage: gap > 0.5 ? "linear-gradient(to bottom, #000 calc(100% - 160px), transparent)" : undefined }} />
      </div>
    </div>
  );
};

const Rise = ({ at, children, style }: { at: number; children: ReactNode; style?: CSSProperties }) => {
  const { fps } = useVideoConfig();
  const k = interpolate(useCurrentFrame() / fps, [at, at + 0.45], [0, 1], { ...clamped, easing: ease });
  return <div style={{ opacity: k, transform: `translateY(${(1 - k) * 46}px)`, ...style }}>{children}</div>;
};

const EndCard = ({ p }: { p: NewArrivalProps }) => {
  const { fps } = useVideoConfig();
  const t = useCurrentFrame() / fps;
  // Everything stays inside the safe area, centred in what Instagram leaves free.
  const w = W - 2 * SAFE.right, details = [p.brand.businessName, p.brand.phone].filter(Boolean);
  return (
    <AbsoluteFill style={{ background: p.color, color: p.ink, opacity: interpolate(t, [0, 0.2], [0, 1], clamped) }}>
      <div style={{ position: "absolute", left: SAFE.right, width: w, top: SAFE.top, height: H - SAFE.top - SAFE.bottom, display: "flex",
        flexDirection: "column", alignItems: "center", justifyContent: "space-between", textAlign: "center" }}>
        {p.logo ? <Rise at={0}><Logo logo={p.logo} w={440} h={210} /></Rise> : null}
        {p.photos[0] ? <Rise at={0.1}><Photo src={p.photos[0]} box={{ w: 420, h: details.length ? 460 : 540 }} zoom={interpolate(t, [0, 3.2], [1, 1.06], clamped)} /></Rise> : null}
        {p.brand.price ? <Rise at={0.3}><Text text={p.brand.price} w={w} h={150} max={136} line={1.05} /></Rise> : null}
        {p.brand.offer ? <Rise at={0.42}><Offer text={p.brand.offer} w={w} h={110} max={68} p={p} /></Rise> : null}
        {details.length ? <Rise at={0.5}>{details.map((d) => <Text key={d} text={d} w={w} h={62} max={48} />)}</Rise> : null}
        <Rise at={0.62}><div style={{ border: `5px solid ${p.ink}`, borderRadius: 999, padding: "12px 44px" }}>
          <Text text={p.callToAction} w={w - 110} h={78} max={60} /></div></Rise>
      </div>
    </AbsoluteFill>
  );
};

export const NewArrival = (p: NewArrivalProps) => {
  const { fps } = useVideoConfig();
  const t = useCurrentFrame() / fps;
  const card = p.timeline.cards.find((c) => t >= c.start && t < c.end);
  const k = card ? show(t, card.start, card.end) : 0;
  const hook = p.timeline.hook, out = hook ? interpolate(t, [hook.end - 0.25, hook.end], [1, 0], clamped) : 0;
  const hookRoom = { w: W - 2 * SAFE.left - 48, h: p.hookBottom - SAFE.top - 40 };
  const logoIn = interpolate(t, [hook?.end ?? 0, (hook?.end ?? 0) + 0.35], [0, 1], { ...clamped, easing: ease });
  return (
    <AbsoluteFill style={{ background: p.color }}>
      <Sequence durationInFrames={p.speechFrames} layout="none">
        <Speaker p={p} card={k} />
        {k < 1 ? <AbsoluteFill style={{ opacity: 1 - k, background: "linear-gradient(to bottom, transparent 70%, rgba(0,0,0,.45))" }} /> : null}
        {card ? <>
          <div style={{ position: "absolute", left: CARD.x, top: CARD.y, opacity: k, transform: `translateX(${(1 - k) * -520}px)` }}>
            <Photo src={p.photos[card.photo - 1]} box={CARD} zoom={interpolate(t, [card.start, card.end], [1, 1.07], clamped)} /></div>
          <div style={{ position: "absolute", left: PRICE.x, top: PRICE.y, width: PRICE.w, color: p.ink, opacity: k, transform: `translateX(${(1 - k) * -520}px)` }}>
            {p.brand.price ? <Text text={p.brand.price} w={PRICE.w} h={150} max={124} line={1.1} style={{ marginBottom: 14 }} /> : null}
            {p.brand.offer ? <Offer text={p.brand.offer} w={PRICE.w} h={200} max={76} p={p} /> : null}
          </div>
        </> : null}
        {hook && t < hook.end ? <div style={{ position: "absolute", left: 0, right: 0, top: SAFE.top, display: "flex", justifyContent: "center", opacity: out,
          transform: `scale(${interpolate(t, [0, 0.3], [0.92, 1], { ...clamped, easing: ease })})`, transformOrigin: "50% 0" }}>
          <div style={{ background: p.color, color: p.ink, borderRadius: 28, padding: "18px 34px 22px", textAlign: "center", boxShadow: "0 14px 40px rgba(0,0,0,.35)" }}>
            <Text text={hook.text} w={hookRoom.w - 68} h={hookRoom.h - 40} max={150} line={1.06} /></div></div> : null}
        {p.logo ? <div style={{ position: "absolute", left: LOGO.x, top: LOGO.y, opacity: logoIn }}><Logo logo={p.logo} w={LOGO.w} h={LOGO.h} /></div> : null}
        <Captions pages={p.pages} accent={p.accent} mark={p.color} />
      </Sequence>
      <Sequence from={p.speechFrames} layout="none"><EndCard p={p} /></Sequence>
    </AbsoluteFill>
  );
};
