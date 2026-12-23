// "New arrival": clean and modern. The video fills the screen; for the title, the product and the price a light room opens around it.
import type { ReactNode } from "react";
import { AbsoluteFill, Easing, interpolate, Sequence, useVideoConfig } from "remotion";
import type { Brand } from "../../shared/plan.ts";
import { blend } from "../src/colors.ts";
import { H, LOGO, SAFE, videoAt, W, type Box } from "../src/layout.ts";
import { END, PACE, PLACES, type Act } from "../src/views.ts";
import { Captions } from "./captions.tsx";
import { LETTERS } from "./fonts.ts";
import { between, clamped, leave, out, springAt, useTime } from "./motion.ts";
import { Icon } from "./parts/icons.tsx";
import { Logo, logoSize } from "./parts/logo.tsx";
import { Picture, pictureSize, type Photo } from "./parts/picture.tsx";
import { onVideo, Speaker } from "./parts/speaker.tsx";
import { At, early, fit, isLong, lineOf, tall, Text } from "./parts/text.tsx";
import type { ReelProps } from "./props.ts";
import { themeOf, type Theme } from "./theme.ts";

type Of<K extends Act["kind"]> = Extract<Act, { kind: K }>;
const times = END.new_arrival, { late } = PACE.new_arrival;

/** A light room: daylight from above, and a round floor in a soft shade of the brand colour. */
const Room = ({ theme }: { theme: Theme }) => {
  const t = useTime();
  return <AbsoluteFill style={{ overflow: "hidden", background: `linear-gradient(180deg, #ffffff 0%, ${theme.mist} 55%, ${theme.haze} 100%)` }}>
    <div style={{ position: "absolute", left: W / 2 - 1100, top: 1590 + Math.sin(t * 0.5) * 8, width: 2200, height: 1500, borderRadius: "50%", background: `linear-gradient(180deg, ${blend(theme.haze, theme.color, 0.16)}, ${theme.haze} 30%)` }} />
  </AbsoluteFill>;
};

/** A line of text that rises out of an invisible edge, word by word. */
const Rising = ({ line, from, at, high }: { line: string; from: number; at: (n: number) => number; high: number }) => {
  const t = useTime();
  return <div style={{ display: "flex", justifyContent: "center", columnGap: "0.25em", whiteSpace: "nowrap" }}>{line.split(" ").map((w, i) =>
    <span key={i} style={{ display: "inline-block", overflow: "hidden", padding: "0 0.05em", margin: "0 -0.05em", lineHeight: high }}>
      <span style={{ display: "inline-block", transform: `translateY(${(1 - between(t, at(from + i), at(from + i) + 0.5)) * 110}%)` }}>{w}</span></span>)}</div>;
};

/** The big title: the words rise one after the other, then a line in the brand colour is drawn below them. */
const Big = ({ text, box, max, at, theme, lines = 2, underline = true }: { text: string; box: { w: number; h: number }; max: number; at: (n: number) => number; theme: Theme; lines?: number; underline?: boolean }) => {
  const t = useTime(), high = lineOf(text, 1.2), f = fit(text, box.w, box.h - (underline ? 34 : 0), max, { line: high, lines }), count = text.split(/\s+/).length;
  let n = 0;
  return <div style={{ ...LETTERS[800], fontSize: f.size, letterSpacing: "-0.015em", color: theme.night, display: "flex", flexDirection: "column", alignItems: "center" }}>
    {f.lines.map((l, i) => { const from = n; n += l.split(" ").length; return <Rising key={i} line={l} from={from} at={at} high={high} />; })}
    {underline ? <div style={{ width: 150, height: 12, borderRadius: 6, marginTop: 22, background: theme.color, transformOrigin: "0 50%", transform: `scaleX(${between(t, at(count) + 0.1, at(count) + 0.65)})` }} /> : null}
  </div>;
};

const Title = ({ a, theme }: { a: Of<"title">; theme: Theme }) => {
  const t = useTime(), away = leave(t, a.end), top = a.kicker ? 74 : 0;
  return <At box={a.box} style={{ opacity: away, transform: `translateY(${(1 - away) * 40}px)` }}>
    {a.kicker ? <div style={{ opacity: between(t, -0.2, 0.1), height: top }}><Text text={a.kicker} w={a.box.w} h={62} max={48} face={600} style={{ color: theme.accent }} /></div> : null}
    <Big text={a.text} box={{ w: a.box.w, h: a.box.h - top }} max={136} at={early(a.text.split(/\s+/).length, -0.42, 0.24, 0.06)} theme={theme} />
  </At>;
};

/** The spoken words, large; the most important one in the brand colour. */
const Words = ({ a, theme }: { a: Of<"words">; theme: Theme }) => {
  const t = useTime(), words = a.words.filter((w) => w.text), text = words.map((w) => w.text).join(" "), icon = a.icon === "none" ? null : a.icon, top = icon ? 92 : 0, away = leave(t, a.end);
  const high = lineOf(text, 1.2), f = fit(text, a.box.w, a.box.h - top, 124, { line: high, lines: 2 });
  let n = 0;
  return <At box={a.box} style={{ opacity: away, transform: `translateY(${(1 - away) * 40}px)` }}>
    {icon ? <div style={{ width: 76, height: 76, marginBottom: 16, borderRadius: "50%", background: theme.color, display: "flex", alignItems: "center", justifyContent: "center", transform: `scale(${springAt(t, a.start + late)})` }}><Icon name={icon} size={42} color={theme.onColor} /></div> : null}
    <div style={{ ...LETTERS[800], fontSize: f.size, lineHeight: high, letterSpacing: "-0.015em", color: theme.night }}>{f.lines.map((l, i) => <div key={i} style={{ display: "flex", justifyContent: "center", columnGap: "0.25em", whiteSpace: "nowrap" }}>{l.split(" ").map((w) => {
      // A word of the transcript can hold a space after a correction, so never run past the end.
      const k = n++, own = words[Math.min(k, words.length - 1)], s = between(t, Math.max(a.start + late, own.start - 0.05), Math.max(a.start + late, own.start - 0.05) + 0.35);
      return <span key={k} style={{ display: "inline-block", opacity: s, transform: `translateY(${(1 - s) * 0.4}em)`, color: own.strong ? theme.accent : undefined }}>{w}</span>;
    })}</div>)}</div>
  </At>;
};

/** The product is revealed: a disc in the brand colour opens, the product rises in front of it. A photo with its own background opens like a window instead. */
const Reveal = ({ photo, box, at, theme, end }: { photo: Photo; box: Box; at: number; theme: Theme; end?: number }) => {
  const t = useTime(), live = Math.max(0, t - at), s = springAt(t, at + 0.12, "heavy"), open = between(t, at, at + 0.8), away = end === undefined ? 1 : leave(t, end, 0.25);
  const size = pictureSize(photo, box.w * (photo.cutout ? 0.9 : 1), box.h * (photo.cutout ? 0.92 : 1)), disc = Math.min(box.w, box.h) * 0.94, shine = interpolate(live, [0.7, 1.5], [-40, 140], clamped);
  return <At box={box} style={{ opacity: away, transform: `translateX(${(1 - away) * -120}px)` }}>
    {photo.cutout ? <>
      <div style={{ position: "absolute", width: disc, height: disc, borderRadius: "50%", background: `linear-gradient(160deg, ${theme.color}, ${theme.deep})`, transform: `scale(${open})` }} />
      <div style={{ position: "absolute", width: disc + 50, height: disc + 50, borderRadius: "50%", border: `2px solid ${theme.color}`, opacity: 0.35 * between(t, at + 0.3, at + 0.9), transform: `scale(${0.85 + 0.15 * between(t, at + 0.3, at + 1)})` }} />
      <div style={{ opacity: t > at + 0.14 ? 1 : 0, transform: `translateY(${(1 - s) * 150 + Math.sin(live * 1.5) * 6}px) scale(${(0.35 + 0.65 * s) * (1 + Math.min(live, 7) * 0.008)})` }}><Picture photo={photo} {...size} style={{ filter: "drop-shadow(0 30px 30px rgba(0,0,0,.3))" }} /></div>
    </> : <div style={{ position: "relative", ...{ width: size.w, height: size.h }, borderRadius: 44, boxShadow: `0 40px 80px ${theme.color}${Math.round(open * 52).toString(16).padStart(2, "0")}` }}>
      <div style={{ position: "relative", width: size.w, height: size.h, clipPath: `inset(${(1 - open) * 50}% ${(1 - open) * 22}% round 44px)` }}>
        <Picture photo={photo} {...size} zoom={1.22 - 0.22 * open + Math.min(live, 8) * 0.008} style={{ borderRadius: 44 }} />
        <div style={{ position: "absolute", inset: 0, background: `linear-gradient(105deg, transparent ${shine - 14}%, rgba(255,255,255,.45) ${shine}%, transparent ${shine + 14}%)` }} />
      </div></div>}
  </At>;
};

/** Price large and dark, the offer in a pill of the brand colour. An empty field is left out and the other one gets its room. */
const Deal = ({ brand, w, h, priceAt, offerAt, theme }: { brand: Pick<Brand, "price" | "offer">; w: number; h: number; priceAt: number | null; offerAt: number | null; theme: Theme }) => {
  const t = useTime(), both = priceAt !== null && offerAt !== null, two = both && isLong(brand.offer, w * 0.92, 44, 600), ph = both ? h * (two ? 0.44 : 0.56) : h, oh = both ? h * (two ? 0.5 : 0.38) : Math.min(h, 170);
  const o = offerAt === null ? null : fit(brand.offer, w, oh, both ? 74 : 96, { line: lineOf(brand.offer, 1.24), extra: 1.15, lines: both && !two ? 1 : 2, face: 600 }), s = offerAt === null ? 0 : springAt(t, offerAt, "calm");
  return <div style={{ width: w, height: h, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", rowGap: both ? h * 0.06 : 0 }}>
    {priceAt === null ? null : <Big text={brand.price} box={{ w, h: ph }} max={both ? 158 : 190} at={(n) => priceAt - 0.05 + n * 0.08} theme={theme} lines={1} underline={!both} />}
    {o ? <div style={{ ...LETTERS[600], fontSize: o.size, lineHeight: lineOf(brand.offer, 1.24), padding: "0.22em 0.55em", borderRadius: o.lines.length > 1 ? "0.6em" : 999, background: theme.color, color: theme.onColor, textAlign: "center", whiteSpace: "nowrap", opacity: between(t, offerAt!, offerAt! + 0.12),
      clipPath: `inset(0 ${(1 - s) * 50}% round ${o.size}px)`, boxShadow: "none" }}>{o.lines.map((l, i) => <div key={i}>{l}</div>)}</div> : null}
  </div>;
};

/** The light room rises like a sheet of paper. On it: logo, product, price, offer, and what to do next. */
const End = ({ p, theme, rise }: { p: ReelProps; theme: Theme; rise: number }) => {
  const t = useTime(), { brand } = p, w = W - 2 * SAFE.right, details = [{ text: brand.businessName, lines: 2, h: 110, max: 46 }, { text: brand.phone, lines: 1, h: 58, max: 46 }, { text: brand.address, lines: 3, h: 130, max: 38 }].filter((d) => d.text).map((d) => ({ ...d, high: tall(d.text, w, d.h, d.max, { lines: d.lines, face: 600 }) })), deal = brand.price || brand.offer, photo = p.photos[0], top = SAFE.top, room = H - SAFE.bottom - top;
  const dealHigh = brand.price && brand.offer ? 250 : 170, detailsHigh = details.reduce((n, d) => n + d.high + 4, 0), logoHigh = p.logo ? logoSize(p.logo.clean, 420, 150).h : 0, rest = room - 116 - detailsHigh - (deal ? dealHigh : 0) - logoHigh - 40 * [deal, details.length, p.logo, photo].filter(Boolean).length;
  const call = springAt(t, times.call), beat = t > times.call + 0.8 ? 1 + 0.025 * Math.max(0, Math.sin((t - times.call - 0.8) * 4.5)) : 1;
  const part = (high: number, child: ReactNode) => <div style={{ height: high, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>{child}</div>;
  return <AbsoluteFill style={{ clipPath: `inset(${(1 - rise) * 100}% 0 0 0 round ${(1 - rise) * 80}px ${(1 - rise) * 80}px 0 0)` }}><Room theme={theme} />
    <div style={{ position: "absolute", left: SAFE.right, width: w, top, height: room, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", rowGap: 40, textAlign: "center" }}>
      {p.logo ? part(logoHigh, <Logo logo={p.logo.clean} w={420} h={logoHigh} at={times.logo} />) : null}
      {photo ? <div style={{ position: "relative", width: w, height: Math.min(620, rest) }}><Reveal photo={photo} box={{ x: 0, y: 0, w, h: Math.min(620, rest) }} at={times.product} theme={theme} /></div> : null}
      {deal ? <Deal brand={brand} w={w} h={dealHigh} priceAt={brand.price ? times.price : null} offerAt={brand.offer ? times.offer : null} theme={theme} /> : null}
      {details.length ? part(detailsHigh, <div style={{ color: theme.night, opacity: between(t, times.details, times.details + 0.4) }}>{details.map((d) => <div key={d.text} style={{ marginBottom: 4 }}><Text text={d.text} w={w} h={d.h} max={d.max} lines={d.lines} face={600} /></div>)}</div>) : null}
      {/* Dark, so that it does not look like a second offer. */}
      <div style={{ height: 116, display: "flex", alignItems: "center", background: theme.night, color: "#ffffff", borderRadius: 999, padding: "0 60px", boxShadow: `0 20px 44px ${theme.night}44`, opacity: between(t, times.call, times.call + 0.12), transform: `translateY(${(1 - call) * 50}px) scale(${beat})` }}>
        <Text text={p.callToAction} w={w - 130} h={80} max={54} face={600} /></div>
    </div></AbsoluteFill>;
};

export const NewArrival = (p: ReelProps) => {
  const { fps } = useVideoConfig(), t = useTime(), theme = themeOf(p.color, p.ink), end = p.speechFrames / fps, v = videoAt(p, Math.min(t, end - 1 / fps)), over = onVideo(p, t);
  const rise = interpolate(t, [end, end + times.over], [0, 1], { ...clamped, easing: Easing.inOut(Easing.cubic) }), shown = p.logo?.times.findIndex((r) => t >= r.start && t < r.end) ?? -1, corner = p.logo?.times[shown];
  return <AbsoluteFill style={{ background: theme.mist }}>
    {t < end + times.over ? <>
      {v && v.box.w < W ? <Room theme={theme} /> : null}
      <Speaker p={p} frame={{ line: "#ffffff", width: 10, shadow: `0 34px 80px ${theme.night}40` }} />
      {p.acts.map((a, i) => {
        if (t < a.start || t >= a.end) return null;
        if (a.kind === "title") return <Title key={i} a={a} theme={theme} />;
        if (a.kind === "words") return <Words key={i} a={a} theme={theme} />;
        if (a.kind === "deal") { const away = leave(t, a.end); return <At key={i} box={a.box} style={{ opacity: away, transform: `translateY(${(1 - away) * 40}px)` }}><Deal brand={p.brand} w={a.box.w} h={a.box.h} priceAt={a.price} offerAt={a.offer} theme={theme} /></At>; }
        if (a.kind !== "product") return null;
        return <div key={i}><Reveal photo={p.photos[a.photo - 1]} box={a.box} at={a.start + late} theme={theme} end={a.end} />
          {p.logo ? <At box={PLACES.new_arrival.logo} style={{ opacity: leave(t, a.end) }}><Logo logo={p.logo.clean} w={PLACES.new_arrival.logo.w} h={PLACES.new_arrival.logo.h} at={a.start + 0.35} /></At> : null}</div>;
      })}
      {/* Over the video the logo pops up once. When it comes back after the face was in its place, it only fades in. */}
      {p.logo && corner ? <div style={{ position: "absolute", top: SAFE.top, [p.logo.corner]: SAFE.left, opacity: leave(t, corner.end) * (shown ? between(t, corner.start, corner.start + 0.3) : 1) }}>
        <Logo logo={p.logo.tile} w={LOGO.w} h={LOGO.h} at={shown ? -9 : corner.start} /></div> : null}
      <Captions pages={p.pages} look={{ kind: "pill", ink: over ? "#ffffff" : theme.night, outline: over, now: theme.color, nowInk: theme.onColor, strong: over ? "#ffffff" : theme.night, strongInk: over ? (theme.onColor === "#ffffff" ? theme.color : theme.night) : "#ffffff" }} />
    </> : null}
    <Sequence from={p.speechFrames} layout="none"><End p={p} theme={theme} rise={rise} /></Sequence>
  </AbsoluteFill>;
};
