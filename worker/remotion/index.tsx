import { useEffect, useLayoutEffect, useState, type ComponentType } from "react";
import { cancelRender, Composition, continueRender, delayRender, registerRoot } from "remotion";
import { fontsReady } from "./fonts.ts";
import { NewArrival } from "./new-arrival.tsx";
import { Offer } from "./offer.tsx";
import type { ReelProps } from "./props.ts";
import { ShopIntro } from "./shop-intro.tsx";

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

/** One composition for each template. All get the same data. */
const TEMPLATES = { NewArrival: withFonts(NewArrival), Offer: withFonts(Offer), ShopIntro: withFonts(ShopIntro) };
const empty: ReelProps = { video: "", speechFrames: 30, frames: 30, pages: [], path: [], joins: [], zooms: [], views: [], acts: [],
  brand: { businessName: "", price: "", offer: "", phone: "", address: "" }, callToAction: "", color: "#000000", ink: "#ffffff", logo: null, photos: [] };
registerRoot(() => <>{Object.entries(TEMPLATES).map(([id, component]) => <Composition key={id} id={id} component={component} width={1080} height={1920} fps={30} durationInFrames={30} defaultProps={empty}
  calculateMetadata={({ props }) => ({ durationInFrames: props.frames })} />)}</>);
