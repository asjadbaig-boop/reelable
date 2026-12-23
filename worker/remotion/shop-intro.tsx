// "Shop intro": warm and calm. The picture hangs in an arch on paper, the name of the shop stands above it, and everything moves slowly.
import type { ReactNode } from "react";
import { AbsoluteFill, Easing, interpolate, Sequence, useVideoConfig } from "remotion";
import { H, SAFE, W } from "../src/layout.ts";
import { END, PACE, type Act } from "../src/views.ts";
import { Captions } from "./captions.tsx";
import { LETTERS } from "./fonts.ts";
import { between, clamped, useTime } from "./motion.ts";
import { Icon } from "./parts/icons.tsx";
import { Logo, logoSize } from "./parts/logo.tsx";
import { Picture, pictureSize, type Photo } from "./parts/picture.tsx";
import { onVideo, Speaker } from "./parts/speaker.tsx";
import { At, fit, isLong, lineOf, tall, Text } from "./parts/text.tsx";
import type { ReelProps } from "./props.ts";
import { themeOf, type Theme } from "./theme.ts";

type Of<K extends Act["kind"]> = Extract<Act, { kind: K }>;
const times = END.shop_intro, { late } = PACE.shop_intro, soft = Easing.inOut(Easing.sin);
const slow = (t: number, from: number, to: number) => interpolate(t, [from, to], [0, 1], { ...clamped, easing: soft });
/** Fades in slowly and out a little faster. */
const seen = (t: number, a: { start: number; end: number }) => (a.start === 0 ? 1 : slow(t, a.start + late, a.start + late + 0.6)) * (1 - slow(t, a.end - 0.35, a.end));

/** Warm paper with a thin golden frame, like an invitation card. */
const Paper = ({ theme }: { theme: Theme }) => {
  const corner = (x: number, y: number) => <circle cx={x} cy={y} r={9} fill={theme.gold} />, l = 34, r = W - 34, u = 34, d = H - 34;
  return <AbsoluteFill style={{ background: `radial-gradient(1200px 1500px at 50% 36%, #fffaf0, ${theme.cream} 45%, ${theme.sand})` }}>
    <svg width={W} height={H} style={{ position: "absolute" }}><rect x={l} y={u} width={r - l} height={d - u} fill="none" stroke={theme.gold} strokeWidth={2.5} opacity={0.75} />
      <rect x={l + 12} y={u + 12} width={r - l - 24} height={d - u - 24} fill="none" stroke={theme.gold} strokeWidth={1} opacity={0.55} />
      <g opacity={0.9}>{corner(l, u)}{corner(r, u)}{corner(l, d)}{corner(r, d)}</g>
      {/* Two arches on the horizon, where Instagram puts its own text. */}
      <g fill="none" stroke={theme.gold} opacity={0.28} strokeWidth={2}>{[0, 40, 80].map((k) => <path key={k} d={`M ${240 + k} ${d - 14} V ${1800 + k * 0.3} A ${300 - k} ${230 - k * 0.7} 0 0 1 ${840 - k} ${1800 + k * 0.3} V ${d - 14}`} />)}</g></svg>
  </AbsoluteFill>;
};
/** A golden line with a small diamond in the middle; it grows from there to both sides. */
const Line = ({ theme, w, k, style }: { theme: Theme; w: number; k: number; style?: React.CSSProperties }) =>
  <svg width={w} height={20} style={{ display: "block", flexShrink: 0, ...style }}><g stroke={theme.gold} strokeWidth={2.5}><path d={`M ${w / 2 - 20} 10 H ${w / 2 - 20 - (w / 2 - 20) * k}`} /><path d={`M ${w / 2 + 20} 10 H ${w / 2 + 20 + (w / 2 - 20) * k}`} /></g>
    <path d={`M ${w / 2} 2 l 8 8 l -8 8 l -8 -8 Z`} fill={theme.gold} opacity={Math.min(1, k * 3)} /></svg>;

/** Letters that fade in one word after the other. */
const Words = ({ text, w, h, max, at, color, step = 0.12, lines = 2 }: { text: string; w: number; h: number; max: number; at: number; color: string; step?: number; lines?: number }) => {
  const t = useTime(), high = lineOf(text, 1.14), f = fit(text, w, h, max, { line: high, lines, face: "serif" });
  let n = 0;
  return <div style={{ ...LETTERS.serif, fontSize: f.size, lineHeight: high, letterSpacing: "-0.01em", color }}>{f.lines.map((l, i) => <div key={i} style={{ whiteSpace: "nowrap" }}>{l.split(" ").map((word) => {
    const k = n++, s = slow(t, at + k * step, at + k * step + 0.6);
    return <span key={k} style={{ display: "inline-block", marginRight: "0.24em", opacity: s, transform: `translateY(${(1 - s) * 0.18}em)` }}>{word}</span>;
  })}</div>)}</div>;
};

/** Logo and name, large, while the first words are spoken. They are there from the very first picture on. */
const Name = ({ a, p, theme }: { a: Of<"name">; p: ReelProps; theme: Theme }) => {
  const t = useTime(), name = p.brand.businessName, high = p.logo ? (name ? 150 : 270) : 0, gone = 1 - slow(t, a.end - 0.2, a.end + 0.3);
  return <At box={a.box} style={{ opacity: gone, rowGap: 18 }}>
    {p.logo ? <Logo logo={p.logo.clean} w={a.box.w * 0.6} h={high} at={-1} calm /> : null}
    {name ? <Words text={name} w={a.box.w} h={a.box.h - high - 60} max={122} at={-9} color={theme.ink} /> : null}
    <Line theme={theme} w={420} k={between(t, 0.1, 1.5)} />
  </At>;
};
/** The same, small, like the head of a letter. */
const Head = ({ a, p, theme }: { a: Of<"head">; p: ReelProps; theme: Theme }) => {
  const t = useTime(), name = p.brand.businessName, side = p.logo ? 108 : 0;
  return <At box={a.box} style={{ opacity: seen(t, a), rowGap: 12 }}>
    <div style={{ display: "flex", alignItems: "center", columnGap: 24 }}>{p.logo ? <Logo logo={p.logo.clean} w={name ? 120 : 400} h={name ? 88 : 104} at={-9} calm /> : null}
      {name ? <Text text={name} w={a.box.w - side - 24} h={70} max={54} lines={1} face="serif" style={{ color: theme.ink }} /> : null}</div>
    <Line theme={theme} w={300} k={1} />
  </At>;
};

/** The product like a framed picture on a wall. A cut-out product stands in an arch of its own. */
const Framed = ({ a, photo, theme }: { a: Of<"product">; photo: Photo; theme: Theme }) => {
  const t = useTime(), k = seen(t, a), live = Math.max(0, t - a.start), mat = 26, size = pictureSize(photo, a.box.w - 2 * mat - 24, a.box.h - 2 * mat - 24), w = photo.cutout ? a.box.w - 24 : size.w + 2 * mat, h = photo.cutout ? Math.min(a.box.h - 24, w * 1.4) : size.h + 2 * mat;
  const inside = pictureSize(photo, w * 0.82, h * 0.74), round = photo.cutout ? `${w / 2}px ${w / 2}px 12px 12px` : "6px";
  return <At box={a.box} style={{ opacity: k, transform: `translateY(${(1 - k) * 26}px)` }}>
    <div style={{ position: "relative", width: w, height: h, borderRadius: round, background: photo.cutout ? `linear-gradient(180deg, ${theme.wall.join(", ")})` : "#fffdf8", boxShadow: `0 0 0 3px ${theme.gold}, 0 34px 60px rgba(70,45,15,.28)`, display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
      {photo.cutout ? <Picture photo={photo} {...inside} style={{ marginTop: h * 0.08, transform: `scale(${1 + Math.min(live, 8) * 0.008})`, filter: "drop-shadow(0 22px 22px rgba(60,35,10,.3))" }} />
        : <Picture photo={photo} {...size} zoom={1.02 + Math.min(live, 8) * 0.008} style={{ boxShadow: "inset 0 0 0 1px rgba(0,0,0,.12)" }} />}
    </div></At>;
};

/** Price and offer like a label below a picture: quiet, but easy to read. */
const Label = ({ a, p, theme }: { a: Of<"deal">; p: ReelProps; theme: Theme }) => {
  const t = useTime(), both = a.price !== null && a.offer !== null, { w, h } = a.box, two = both && isLong(p.brand.offer, w, 42, 600), show = (at: number) => slow(t, at, at + 0.6);
  return <At box={a.box} style={{ opacity: 1 - slow(t, a.end - 0.35, a.end), rowGap: 14 }}>
    {a.price === null ? null : <div style={{ opacity: show(Math.max(a.start + late, a.price)) }}><Text text={p.brand.price} w={w} h={h * (two ? 0.4 : both ? 0.5 : 0.7)} max={both ? 112 : 138} lines={1} line={1.1} face="serif" style={{ color: theme.ink }} /></div>}
    {both ? <Line theme={theme} w={260} k={show(a.offer!)} /> : null}
    {a.offer === null ? null : <div style={{ opacity: show(Math.max(a.start + late, a.offer)) }}><Text text={p.brand.offer} w={w} h={h * (two ? 0.44 : both ? 0.3 : 0.7)} max={both ? 54 : 96} lines={both && !two ? 1 : 2} face={both ? 600 : "serif"} style={{ color: theme.accent }} /></div>}
  </At>;
};
/** A few spoken words like a line in a letter. */
const Quote = ({ a, theme }: { a: Of<"words">; theme: Theme }) => {
  const t = useTime(), words = a.words.filter((w) => w.text), icon = a.icon === "none" ? null : a.icon, text = words.map((w) => w.text).join(" "), high = lineOf(text, 1.16), f = fit(text, a.box.w, a.box.h - (icon ? 74 : 34), 104, { line: high, lines: 2, face: "serif" });
  let n = 0;
  return <At box={a.box} style={{ opacity: 1 - slow(t, a.end - 0.35, a.end), rowGap: 14 }}>
    {icon ? <div style={{ opacity: slow(t, a.start + late, a.start + late + 0.5) }}><Icon name={icon} size={52} color={theme.gold} /></div> : null}
    <div style={{ ...LETTERS.serif, fontSize: f.size, lineHeight: high, color: theme.ink }}>{f.lines.map((l, i) => <div key={i} style={{ whiteSpace: "nowrap" }}>{l.split(" ").map((word) => {
      // A word of the transcript can hold a space after a correction, so never run past the end.
      const k = n++, own = words[Math.min(k, words.length - 1)], at = Math.max(a.start + late, own.start - 0.1), s = slow(t, at, at + 0.5);
      return <span key={k} style={{ display: "inline-block", marginRight: "0.24em", opacity: s, color: own.strong ? theme.accent : undefined }}>{word}</span>;
    })}</div>)}</div>
  </At>;
};

/** The last page: logo, name, the products in small arches, address, phone, and an invitation. Price and offer stay with the pictures. */
const End = ({ p, theme }: { p: ReelProps; theme: Theme }) => {
  const t = useTime(), { brand } = p, w = W - 2 * SAFE.right, photos = p.photos.slice(0, 3), top = SAFE.top - 20, room = H - SAFE.bottom - top;
  const contact = [...(brand.address ? [{ icon: "place" as const, text: brand.address, lines: 3, max: 44 }] : []), ...(brand.phone ? [{ icon: "phone" as const, text: brand.phone, lines: 1, max: 50 }] : [])].map((c) => ({ ...c, h: Math.max(56, tall(c.text, w - 70, 150, c.max, { lines: c.lines, face: 600 })) }));
  const logoHigh = p.logo ? logoSize(p.logo.clean, w * 0.7, brand.businessName ? 190 : 300).h : 0, nameHigh = brand.businessName ? tall(brand.businessName, w, 230, 128, { lines: 2, line: 1.12, face: "serif" }) : 0, contactHigh = contact.reduce((n, c) => n + c.h, 0) + Math.max(0, contact.length - 1) * 20;
  const rest = room - logoHigh - nameHigh - 20 - contactHigh - 108 - 40 * [p.logo, brand.businessName, true, photos.length, contact.length].filter(Boolean).length, arch = Math.min(rest, [0, 640, 460, 350][photos.length]), aw = Math.min(arch * 0.72, (w - (photos.length - 1) * 30) / Math.max(1, photos.length));
  const come = (at: number, child: ReactNode, high: number, key?: string) => { const k = slow(t, at, at + 0.8); return <div key={key} style={{ height: high, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", opacity: k, transform: `translateY(${(1 - k) * 18}px)` }}>{child}</div>; };
  return <AbsoluteFill style={{ opacity: slow(t, 0, times.over) }}><Paper theme={theme} />
    <div style={{ position: "absolute", left: SAFE.right, width: w, top, height: room, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", rowGap: 40, textAlign: "center" }}>
      {p.logo ? come(times.logo, <Logo logo={p.logo.clean} w={w * 0.7} h={logoHigh} at={-9} calm />, logoHigh) : null}
      {brand.businessName ? come(times.logo + 0.25, <Text text={brand.businessName} w={w} h={230} max={128} lines={2} line={1.12} face="serif" style={{ color: theme.ink }} />, nameHigh) : null}
      <Line theme={theme} w={460} k={slow(t, times.logo + 0.5, times.logo + 1.5)} />
      {photos.length && arch > 200 ? come(times.product, <div style={{ display: "flex", columnGap: 30 }}>{photos.map((photo, i) => <div key={i} style={{ width: aw, height: arch, borderRadius: `${aw / 2}px ${aw / 2}px 10px 10px`, overflow: "hidden", boxShadow: `0 0 0 6px ${theme.cream}, 0 0 0 9px ${theme.gold}, 0 24px 46px rgba(70,45,15,.22)`, display: "flex", alignItems: "center", justifyContent: "center",
        background: `linear-gradient(180deg, ${theme.wall.join(", ")})` }}>
        {photo.cutout ? <Picture photo={photo} {...pictureSize(photo, aw * 0.84, arch * 0.72)} style={{ marginTop: arch * 0.1 }} /> : <Picture photo={photo} w={aw} h={arch} zoom={1.02 + Math.min(t, 5) * 0.008} />}</div>)}</div>, arch) : null}
      {contact.length ? <div style={{ height: contactHigh, display: "flex", flexDirection: "column", alignItems: "center", rowGap: 20 }}>{contact.map((c, i) => come(times.details + i * 0.25, <div style={{ display: "flex", alignItems: "center", columnGap: 20 }}>
        <Icon name={c.icon} size={46} color={theme.gold} /><Text text={c.text} w={w - 70} h={150} max={c.max} lines={c.lines} face={600} style={{ color: theme.ink, textAlign: "left" }} /></div>, c.h, c.icon))}</div> : null}
      {come(times.call, <div style={{ height: 108, display: "flex", alignItems: "center", borderRadius: 999, padding: "0 58px", background: theme.color, color: theme.onColor, boxShadow: `0 0 0 5px ${theme.cream}, 0 0 0 7px ${theme.gold}` }}><Text text={p.callToAction} w={w - 130} h={76} max={50} face="serif" /></div>, 108)}
    </div></AbsoluteFill>;
};

export const ShopIntro = (p: ReelProps) => {
  const { fps } = useVideoConfig(), t = useTime(), theme = themeOf(p.color, p.ink), end = p.speechFrames / fps, over = onVideo(p, t);
  return <AbsoluteFill style={{ background: theme.cream }}>
    {t < end + times.over ? <>
      <Paper theme={theme} />
      <Speaker p={p} frame={{ line: theme.gold, width: 3, air: 13, shadow: "0 40px 70px rgba(70,45,15,.25)" }} />
      {p.acts.map((a, i) => {
        if (t < a.start || t >= a.end + (a.kind === "name" ? 0.3 : 0)) return null;
        if (a.kind === "name") return <Name key={i} a={a} p={p} theme={theme} />;
        if (a.kind === "head") return <Head key={i} a={a} p={p} theme={theme} />;
        if (a.kind === "title") return <At key={i} box={a.box} style={{ opacity: seen(t, a) }}><Words text={a.text} w={a.box.w} h={a.box.h - 40} max={130} at={-9} color={theme.ink} /></At>;
        if (a.kind === "words") return <Quote key={i} a={a} theme={theme} />;
        if (a.kind === "deal") return <Label key={i} a={a} p={p} theme={theme} />;
        return <Framed key={i} a={a} photo={p.photos[a.photo - 1]} theme={theme} />;
      })}
      <Captions pages={p.pages} look={{ kind: "calm", ink: over ? "#ffffff" : theme.ink, outline: over, now: theme.color, nowInk: theme.onColor, strong: over ? "#f7dfae" : theme.accent, strongInk: theme.onColor }} />
    </> : null}
    <Sequence from={p.speechFrames} layout="none"><End p={p} theme={theme} /></Sequence>
  </AbsoluteFill>;
};
