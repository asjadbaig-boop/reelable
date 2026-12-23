// "Offer": bold and fast. Hard cuts, the picture on top, and price and offer always large below it.
import type { ReactNode } from "react";
import { AbsoluteFill, Sequence, useVideoConfig } from "remotion";
import type { Brand } from "../../shared/plan.ts";
import { blend } from "../src/colors.ts";
import { H, SAFE, videoAt, W, type Box } from "../src/layout.ts";
import { END, type Act } from "../src/views.ts";
import { Captions } from "./captions.tsx";
import { LETTERS } from "./fonts.ts";
import { between, springAt, useTime } from "./motion.ts";
import { Icon } from "./parts/icons.tsx";
import { Logo, logoSize } from "./parts/logo.tsx";
import { Picture, pictureSize, type Photo } from "./parts/picture.tsx";
import { onVideo, Speaker } from "./parts/speaker.tsx";
import { At, early, fit, isLong, lineOf, tall, Text } from "./parts/text.tsx";
import type { ReelProps } from "./props.ts";
import { themeOf, type Theme } from "./theme.ts";

type Of<K extends Act["kind"]> = Extract<Act, { kind: K }>;
const times = END.offer;
/** Where the panel with price and offer begins, on the left and on the right. */
const EDGE = [1010, 958];

/** Rays in two shades of the brand colour, turning slowly around the picture. */
const Rays = ({ theme, y = 500 }: { theme: Theme; y?: number }) => {
  const t = useTime(), light = blend(theme.color, "#ffffff", 0.1), stops = `${theme.color} 0deg 9.7deg, ${light} 10deg 19.7deg, ${theme.color} 20deg`;
  return <AbsoluteFill style={{ background: theme.color }}><div style={{ position: "absolute", inset: 0, background: `repeating-conic-gradient(from ${t * 7}deg at 50% ${y}px, ${stops})` }} />
    <div style={{ position: "absolute", inset: 0, background: `radial-gradient(900px 900px at 50% ${y}px, rgba(255,255,255,.16), transparent 70%)` }} /></AbsoluteFill>;
};
/** The dark panel below, with a slanted bright edge. */
const Panel = ({ theme }: { theme: Theme }) => {
  const edge = (more: number) => `polygon(0 ${EDGE[0] + more}px, 100% ${EDGE[1] + more}px, 100% 100%, 0 100%)`;
  return <><div style={{ position: "absolute", inset: 0, background: theme.bright, clipPath: edge(-20) }} />
    <div style={{ position: "absolute", inset: 0, background: `linear-gradient(180deg, ${theme.deep} 52%, ${theme.night})`, clipPath: edge(0) }} /></>;
};

/** Heavy letters with a hard shadow. */
const HEAVY = { ...LETTERS.punch, letterSpacing: "-0.01em", whiteSpace: "nowrap" } as const;
const Price = ({ text, w, h, at, theme, lead }: { text: string; w: number; h: number; at: number; theme: Theme; lead: boolean }) => {
  const t = useTime(), f = fit(text, w, h, 230, { line: lineOf(text, 1.06), lines: 1, face: "punch", extra: 0.12 }), s = springAt(t, at, "slam");
  return <div style={{ ...HEAVY, fontSize: f.size, lineHeight: lineOf(text, 1.06), color: lead ? theme.bright : "#ffffff", textShadow: `0 ${f.size * 0.045}px 0 rgba(0,0,0,.45)`, opacity: s > 0 ? 1 : 0, transform: `scale(${1.35 - 0.35 * s})` }}>{text}</div>;
};
/** The offer on a coupon with cut edges. The last word stands out. */
const Coupon = ({ text, w, h, at, theme, lead, lines = 2 }: { text: string; w: number; h: number; at: number; theme: Theme; lead: boolean; lines?: number }) => {
  const t = useTime(), high = lineOf(text, 1.1), f = fit(text, w, h, 150, { line: high, lines, face: "punch", extra: 0.95, gap: 0.06 }), s = springAt(t, at, "slam");
  const tooth = f.size * 0.2, high2 = f.lines.length * high * f.size + f.size * 0.36, n = Math.max(3, Math.round(high2 / (tooth * 2)));
  const side = (x: (deep: boolean) => string, down: boolean) => Array.from({ length: 2 * n + 1 }, (_, i) => `${x(i % 2 === 1)} ${((down ? i : 2 * n - i) / (2 * n)) * 100}%`);
  const edge = `polygon(${[...side((d) => d ? `calc(100% - ${tooth}px)` : "100%", true), ...side((d) => d ? `${tooth}px` : "0px", false)].join(", ")})`;
  return <div style={{ opacity: s > 0 ? 1 : 0, transform: `scale(${1.3 - 0.3 * s}) rotate(${-2 * s}deg)`, filter: "drop-shadow(0 12px 0 rgba(0,0,0,.35))" }}>
    <div style={{ ...HEAVY, clipPath: edge, height: high2, padding: `0 ${f.size * 0.44}px`, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", fontSize: f.size, lineHeight: high, background: lead ? theme.bright : "#ffffff", color: theme.night }}>
      {f.lines.map((l, i) => <div key={i}>{l}</div>)}</div></div>;
};

/** Price and offer. At every cut the other one becomes the big one, so both stay readable all the time. */
const Deal = ({ brand, w, h, priceAt, offerAt, turns, theme }: { brand: Pick<Brand, "price" | "offer">; w: number; h: number; priceAt: number | null; offerAt: number | null; turns: number[]; theme: Theme }) => {
  const t = useTime(), turn = turns.findLastIndex((x) => t >= x - 1e-6), both = priceAt !== null && offerAt !== null, lead = turn % 2 !== 0, now = turn < 0 ? null : turns[turn];
  // A long offer always gets two lines, and a little more of the room.
  const two = both && isLong(brand.offer, w * 0.88, 52, "punch"), big = h * (two ? 0.54 : 0.62), small = h * (two ? 0.41 : 0.33);
  return <div style={{ width: w, height: h, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", rowGap: h * 0.05 }}>
    {priceAt === null ? null : <Price text={brand.price} w={w} h={both ? (lead ? big : small) : h} at={now ?? priceAt} theme={theme} lead={lead || !both} />}
    {offerAt === null ? null : <Coupon text={brand.offer} w={w} h={both ? (lead ? small : big) * 0.94 : h * 0.9} at={now ?? offerAt} theme={theme} lead={!lead || !both} lines={both && lead && !two ? 1 : 2} />}
  </div>;
};

/** Words that land one after the other. */
const Slam = ({ words, box, theme, icon }: { words: { text: string; at: number; bright: boolean }[]; box: Box; theme: Theme; icon?: "place" | "star" | null }) => {
  const t = useTime(), text = words.map((w) => w.text).join(" "), side = icon ? 130 : 0, high = lineOf(text, 1.08), f = fit(text, box.w - side, box.h, 190, { line: high, face: "punch", extra: 0.1 });
  let n = 0;
  return <At box={box} style={{ flexDirection: "row", columnGap: 30 }}>
    {icon ? <div style={{ width: 100, height: 100, borderRadius: "50%", background: theme.bright, display: "flex", alignItems: "center", justifyContent: "center", transform: `scale(${springAt(t, words[0].at)})` }}><Icon name={icon} size={60} color={theme.night} /></div> : null}
    <div style={{ ...HEAVY, fontSize: f.size, lineHeight: high, color: "#ffffff", textShadow: `0 ${f.size * 0.045}px 0 rgba(0,0,0,.45)`, textAlign: icon ? "left" : "center" }}>{f.lines.map((l, i) => <div key={i} style={{ display: "flex", columnGap: "0.24em", justifyContent: icon ? "flex-start" : "center" }}>{l.split(" ").map((word) => {
      // A word of the transcript can hold a space after a correction, so never run past the end.
      const k = n++, own = words[Math.min(k, words.length - 1)], s = springAt(t, own.at, "slam");
      return <span key={k} style={{ display: "inline-block", opacity: s > 0 ? 1 : 0, transform: `scale(${1.5 - 0.5 * s})`, color: own.bright ? theme.bright : undefined }}>{word}</span>;
    })}</div>)}</div>
  </At>;
};
/** The offer fills the panel from the first picture on; its last word is bright. */
const Title = ({ a, theme }: { a: Of<"title">; theme: Theme }) => {
  const words = a.text.split(/\s+/), at = early(words.length, -0.4, 0.26, 0.07);
  return <Slam box={a.box} theme={theme} words={words.map((text, i) => ({ text, at: at(i), bright: words.length < 2 || i === words.length - 1 }))} />;
};

/** The product like a sticker: a white edge, a hard shadow, slightly turned. */
const Sticker = ({ photo, box, at, theme, close = false }: { photo: Photo; box: Box; at: number; theme: Theme; close?: boolean }) => {
  const t = useTime(), s = springAt(t, at, "slam"), live = Math.max(0, t - at), size = pictureSize(photo, box.w * 0.96, box.h * 0.96), grow = 1 + Math.min(live, 5) * 0.012;
  if (photo.cutout) return <At box={box} style={{ transform: `scale(${(1.25 - 0.25 * s) * grow * (close ? 1.12 : 1)}) rotate(${close ? 4 : -3}deg)` }}>
    <Picture photo={photo} {...size} style={{ filter: "drop-shadow(0 0 3px #fff) drop-shadow(0 26px 22px rgba(0,0,0,.42))" }} /></At>;
  return <At box={box} style={{ transform: `scale(${1.2 - 0.2 * s}) rotate(${close ? 1.5 : -2}deg)` }}>
    <div style={{ border: "14px solid #ffffff", borderRadius: 34, overflow: "hidden", boxShadow: `18px 22px 0 ${theme.night}66` }}><Picture photo={photo} w={size.w - 28} h={size.h - 28} zoom={(close ? 1.34 : 1) * grow} /></div></At>;
};

/** A cut to the rays: product, giant price, coupon, and what to do next. */
const End = ({ p, theme }: { p: ReelProps; theme: Theme }) => {
  const t = useTime(), { brand } = p, w = W - 2 * SAFE.right, photo = p.photos[0], details = [{ text: brand.businessName, lines: 2, h: 110, max: 46 }, { text: brand.phone, lines: 1, h: 58, max: 46 }, { text: brand.address, lines: 3, h: 130, max: 38 }].filter((d) => d.text).map((d) => ({ ...d, high: tall(d.text, w, d.h, d.max, { lines: d.lines, face: 600 }) })), deal = brand.price || brand.offer, top = SAFE.top - 20, room = H - SAFE.bottom - top;
  const dealHigh = brand.price && brand.offer ? 430 : 260, detailsHigh = details.reduce((n, d) => n + d.high + 4, 0), logoHigh = p.logo ? logoSize(p.logo.clean, 380, 130).h : 0, rest = room - 120 - detailsHigh - (deal ? dealHigh : 0) - logoHigh - 32 * [deal, details.length, p.logo, photo].filter(Boolean).length;
  const call = springAt(t, times.call, "slam"), beat = t > times.call + 0.5 ? 1 + 0.04 * Math.max(0, Math.sin((t - times.call - 0.5) * 7)) : 1;
  const part = (high: number, child: ReactNode) => <div style={{ height: high, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>{child}</div>;
  return <AbsoluteFill><Rays theme={theme} y={620} /><div style={{ position: "absolute", inset: 0, background: `linear-gradient(180deg, transparent 40%, ${theme.night}cc 82%)` }} />
    <div style={{ position: "absolute", left: SAFE.right, width: w, top, height: room, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", rowGap: 32, textAlign: "center" }}>
      {p.logo ? part(logoHigh, <Logo logo={p.logo.clean} w={380} h={logoHigh} at={times.logo} />) : null}
      {photo ? <div style={{ position: "relative", width: w, height: Math.min(640, rest) }}><Sticker photo={photo} box={{ x: 0, y: 0, w, h: Math.min(640, rest) }} at={times.product} theme={theme} /></div> : null}
      {deal ? <Deal brand={brand} w={w} h={dealHigh} priceAt={brand.price ? times.price : null} offerAt={brand.offer ? times.offer : null} turns={[]} theme={theme} /> : null}
      {details.length ? part(detailsHigh, <div style={{ color: "#ffffff", opacity: between(t, times.details, times.details + 0.2) }}>{details.map((d) => <div key={d.text} style={{ marginBottom: 4 }}><Text text={d.text} w={w} h={d.h} max={d.max} lines={d.lines} face={600} /></div>)}</div>) : null}
      <div style={{ height: 120, display: "flex", alignItems: "center", background: "#ffffff", color: theme.night, borderRadius: 24, padding: "0 56px", boxShadow: "0 14px 0 rgba(0,0,0,.4)", opacity: call > 0 ? 1 : 0, transform: `scale(${(1.25 - 0.25 * call) * beat})` }}>
        <Text text={p.callToAction} w={w - 120} h={84} max={58} face="punch" /></div>
    </div></AbsoluteFill>;
};

export const Offer = (p: ReelProps) => {
  const { fps } = useVideoConfig(), t = useTime(), theme = themeOf(p.color, p.ink), end = p.speechFrames / fps, v = videoAt(p, Math.min(t, end - 1 / fps)), over = onVideo(p, t);
  return <AbsoluteFill style={{ background: theme.color }}>
    {t < end ? <>
      {v && v.box.w === W && v.box.h === H ? null : <><Rays theme={theme} /><Panel theme={theme} /></>}
      <Speaker p={p} frame={{ line: "#ffffff", width: 12, shadow: `0 0 0 0 transparent, 16px 20px 0 ${theme.night}55` }} />
      {p.acts.map((a, i) => {
        if (t < a.start - 1e-6 || t >= a.end - 1e-6) return null;
        if (a.kind === "title") return <Title key={i} a={a} theme={theme} />;
        if (a.kind === "words") return <Slam key={i} box={a.box} theme={theme} icon={a.icon === "none" ? null : a.icon} words={a.words.filter((w) => w.text).map((w) => ({ text: w.text, at: Math.max(a.start, w.start - 0.04), bright: !!w.strong }))} />;
        if (a.kind === "deal") return <At key={i} box={a.box}><Deal brand={p.brand} w={a.box.w} h={a.box.h} priceAt={a.price} offerAt={a.offer} turns={a.turns} theme={theme} /></At>;
        return a.kind === "product" ? <Sticker key={i} photo={p.photos[a.photo - 1]} box={a.box} at={a.start} theme={theme} close={a.close} /> : null;
      })}
      <Captions pages={p.pages} look={{ kind: "punch", ink: "#ffffff", outline: over, now: theme.bright, nowInk: theme.night, strong: "#ffffff", strongInk: theme.night }} />
    </> : null}
    <Sequence from={p.speechFrames} layout="none"><End p={p} theme={theme} /></Sequence>
  </AbsoluteFill>;
};
