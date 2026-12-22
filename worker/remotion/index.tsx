import { useEffect, useLayoutEffect, useState, type ComponentType } from "react";
import { AbsoluteFill, cancelRender, Composition, continueRender, delayRender, OffthreadVideo, registerRoot, staticFile } from "remotion";
import type { Page } from "../../shared/pages.ts";
import { Captions } from "./captions.tsx";
import { fontsReady } from "./fonts.ts";
import { NewArrival, type NewArrivalProps } from "./new-arrival.tsx";

/** No picture is taken before the fonts are there and the text has been measured with them. */
function withFonts<P extends object>(Part: ComponentType<P>) {
  return (props: P) => {
    const [wait] = useState(() => delayRender("Loading fonts"));
    const [ready, setReady] = useState(false);
    useEffect(() => { fontsReady.then(() => setReady(true), cancelRender); }, []);
    useLayoutEffect(() => { if (ready) continueRender(wait); }, [ready, wait]);
    return ready ? <Part {...props} /> : null;
  };
}

export type ReelProps = { video: string | null; frames: number; pages: Page[]; accent: string };
const Plain = withFonts(({ video, pages, accent }: ReelProps) => (
  <AbsoluteFill style={{ backgroundColor: "#666" }}>
    {video ? <OffthreadVideo muted src={staticFile(video)} /> : null}
    <Captions pages={pages} look={{ pill: accent, ink: "#111111", strongPill: accent, strongInk: "#111111", outline: true }} />
  </AbsoluteFill>
));
const Arrival = withFonts(NewArrival);

const size = { width: 1080, height: 1920, fps: 30, durationInFrames: 30 };
const length = ({ props }: { props: { frames: number } }) => ({ durationInFrames: props.frames });
const plain: ReelProps = { video: null, frames: 30, pages: [], accent: "#FFD60A" };
const arrival: NewArrivalProps = { video: "", speechFrames: 30, frames: 30, pages: [], timeline: { hook: null, showcases: [], strips: [], heroes: [], zooms: [] }, path: [], joins: [],
  brand: { businessName: "", price: "", offer: "", phone: "" }, callToAction: "", color: "#000000", ink: "#ffffff", logo: null, photos: [], zones: { hook: { x: 0, y: 0, w: 1, h: 1 }, strips: [], heroes: [] } };
registerRoot(() => <>
  <Composition id="Reel" component={Plain} {...size} defaultProps={plain} calculateMetadata={length} />
  <Composition id="NewArrival" component={Arrival} {...size} defaultProps={arrival} calculateMetadata={length} />
</>);
