import { AbsoluteFill, Easing, Freeze, interpolate, Sequence, useVideoConfig } from "remotion";
import type { Brand } from "../../shared/plan.ts";
import { DEAL, H, PRODUCT, SAFE, SWEEP, W, LOGO, type Box, type PathPoint } from "../src/layout.ts";
import type { Page } from "../../shared/pages.ts";
import type { Range } from "../src/ranges.ts";
import type { Timeline } from "../src/timeline.ts";
import { Captions } from "./captions.tsx";
import { between, clamped, leave, springAt, useTime } from "./motion.ts";
import { Backdrop } from "./parts/backdrop.tsx";
import { Deal } from "./parts/deal.tsx";
import { EndCard } from "./parts/end-card.tsx";
import { HeroWords } from "./parts/hero-words.tsx";
import { HookTitle } from "./parts/hook-title.tsx";
import { Logo, type LogoArt } from "./parts/logo.tsx";
import { ProductCutout, type Photo } from "./parts/product.tsx";
import { Speaker } from "./parts/speaker.tsx";
import { themeOf } from "./theme.ts";

export type NewArrivalProps = {
  video: string; speechFrames: number; frames: number; pages: Page[]; timeline: Timeline; path: PathPoint[]; joins: number[];
  brand: Brand; callToAction: string; color: string; ink: string;
  /** `tile`: with its own background, for over the video, and only at `times` when it is clear of the face. `clean`: without it, for over the brand colour. */
  logo: { tile: LogoArt; clean: LogoArt; corner: "left" | "right"; times: Range[] } | null;
  photos: Photo[];
  /** Places that keep off the face, worked out before drawing. */
  zones: { hook: Box; strips: Box[]; heroes: Box[] };
};

export const NewArrival = (p: NewArrivalProps) => {
  const { fps } = useVideoConfig(), t = useTime(), theme = themeOf(p.color, p.ink), { hook, showcases, strips, heroes, zooms } = p.timeline, end = p.speechFrames / fps;
  const scene = showcases.find((c) => t >= c.start && t < c.end), card = scene ? springAt(t, scene.start, "calm") * leave(t, scene.end, 0.32) : 0;
  const strip = strips.findIndex((c) => t >= c.start && t < c.end), hero = heroes.findIndex((c) => t >= c.start && t < c.end);
  const gone = scene ? leave(t, scene.end - 0.2, 0.2) : 1, shown = p.logo?.times.findIndex((r) => t >= r.start && t < r.end) ?? -1, over = p.logo?.times[shown];
  const s = strips[strip], sGone = s ? leave(t, s.end) : 1, sweep = interpolate(t, [end, end + SWEEP], [0, 1], { ...clamped, easing: Easing.inOut(Easing.quad) });
  return (
    <AbsoluteFill style={{ background: theme.color }}>
      {t < end + SWEEP ? <>
        {card > 0 ? <Backdrop theme={theme} /> : null}
        {/* The last picture stands still for a moment while the brand colour comes up. */}
        <Freeze frame={p.speechFrames - 1} active={(f) => f >= p.speechFrames}>
          <Speaker video={p.video} path={p.path} joins={p.joins} zooms={zooms} card={card} /></Freeze>
        {/* A soft shade at the bottom keeps white letters readable on a bright picture. */}
        <AbsoluteFill style={{ opacity: 1 - Math.min(1, card * 2), background: "linear-gradient(to bottom, transparent 58%, rgba(0,0,0,.5) 80%, rgba(0,0,0,.6))" }} />
        {scene ? <>
          <div style={{ position: "absolute", left: PRODUCT.x, top: PRODUCT.y, opacity: gone, transform: `translateX(${(1 - gone) * -300}px)` }}>
            <ProductCutout photo={p.photos[scene.photo - 1]} w={PRODUCT.w} h={PRODUCT.h} at={scene.start + 0.3} /></div>
          <div style={{ position: "absolute", left: DEAL.x, top: DEAL.y, opacity: gone, transform: `translateY(${(1 - gone) * 90}px)` }}>
            <Deal brand={p.brand} w={DEAL.w} h={DEAL.h} priceAt={scene.price} offerAt={scene.offer} theme={theme} center /></div>
        </> : null}
        {s ? <div style={{ position: "absolute", left: p.zones.strips[strip].x, top: p.zones.strips[strip].y, opacity: sGone, transform: `translateY(${(1 - sGone) * 60}px)` }}>
          <Deal brand={{ price: s.show === "offer" ? "" : p.brand.price, offer: s.show === "price" ? "" : p.brand.offer }} w={p.zones.strips[strip].w} h={p.zones.strips[strip].h}
            priceAt={s.start} offerAt={s.start + (s.show === "both" ? 0.3 : 0)} theme={theme} center /></div> : null}
        {hero >= 0 ? <HeroWords hero={heroes[hero]} box={p.zones.heroes[hero]} theme={theme} /> : null}
        {hook && t < hook.end ? <HookTitle hook={hook} box={p.zones.hook} theme={theme} /> : null}
        {p.logo ? <>
          {/* It pops up once. When it comes back after the face was in its place, it only fades in. */}
          {over ? <div style={{ position: "absolute", top: SAFE.top, [p.logo.corner]: SAFE.left, opacity: (1 - Math.min(1, card * 3)) * leave(t, over.end) * (shown ? between(t, over.start, over.start + 0.3) : 1) }}>
            <Logo logo={p.logo.tile} w={LOGO.w} h={LOGO.h} at={shown ? -9 : over.start} /></div> : null}
          {scene ? <div style={{ position: "absolute", top: SAFE.top, left: SAFE.left, opacity: gone }}><Logo logo={p.logo.clean} w={LOGO.w * 1.15} h={LOGO.h * 1.15} at={scene.start + 0.2} /></div> : null}
        </> : null}
        <Captions pages={p.pages} look={card > 0.5
          ? { pill: theme.paper, ink: theme.colorOnPaper, strongPill: theme.night, strongInk: theme.paper, outline: false }
          : { pill: theme.color, ink: theme.onColor, strongPill: theme.paper, strongInk: theme.colorOnPaper, outline: true }} />
        {/* The brand colour comes up over the picture and becomes the end card. */}
        {t >= end ? <div style={{ position: "absolute", left: 0, width: W, height: H * 1.1, top: H - Math.min(1, sweep * 1.25) * H * 1.1, background: theme.night }} /> : null}
      </> : null}
      <Sequence from={p.speechFrames} layout="none"><EndCard rise={sweep} brand={p.brand} call={p.callToAction} logo={p.logo?.clean ?? null} photo={p.photos[0] ?? null} theme={theme} /></Sequence>
    </AbsoluteFill>
  );
};
