import { AbsoluteFill, Composition, OffthreadVideo, registerRoot, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { visibleLength, type Page } from "../src/pages.ts";
import { FONT } from "./fonts.ts";

export type ReelProps = { video: string | null; frames: number; pages: Page[]; accent: string };

/** Clear of Instagram's name and caption at the bottom, and its buttons on the right. */
const SAFE = { bottom: 400, left: 70, right: 150 };

const Captions = ({ pages, accent }: { pages: Page[]; accent: string }) => {
  const { fps, width } = useVideoConfig();
  const t = (useCurrentFrame() + 0.5) / fps;
  const page = pages.find((p) => t >= p.start && t < p.end);
  if (!page) return null;
  // The word being spoken; between two words the last one stays lit.
  const current = page.words.findLastIndex((w) => t >= w.start);
  const longest = Math.max(...page.words.map((w) => visibleLength(w.text)));
  const room = width - SAFE.left - SAFE.right;
  const size = Math.min(88, room / (longest * 0.72));
  return (
    <AbsoluteFill style={{ justifyContent: "flex-end", paddingBottom: SAFE.bottom, paddingLeft: SAFE.left, paddingRight: SAFE.right }}>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", columnGap: size * 0.28,
        fontFamily: FONT, fontWeight: 800, fontSize: size, lineHeight: 1.4 }}>
        {page.words.map((w, i) => (
          <span key={i} style={{ color: i === current ? accent : "white", whiteSpace: "nowrap",
            WebkitTextStroke: `${size * 0.16}px rgba(0,0,0,0.9)`, paintOrder: "stroke fill", strokeLinejoin: "round",
            textShadow: "0 4px 18px rgba(0,0,0,0.55)" }}>{w.text}</span>
        ))}
      </div>
    </AbsoluteFill>
  );
};

const Reel = ({ video, pages, accent }: ReelProps) => (
  <AbsoluteFill style={{ backgroundColor: "#666" }}>
    {video ? <OffthreadVideo muted src={staticFile(video)} /> : null}
    <Captions pages={pages} accent={accent} />
  </AbsoluteFill>
);

const defaults: ReelProps = { video: null, frames: 30, pages: [], accent: "#FFD60A" };
registerRoot(() => (
  <Composition id="Reel" component={Reel} width={1080} height={1920} fps={30} durationInFrames={30}
    defaultProps={defaults} calculateMetadata={({ props }) => ({ durationInFrames: props.frames })} />
));
