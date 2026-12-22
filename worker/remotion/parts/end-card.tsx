import { AbsoluteFill } from "remotion";
import type { Brand } from "../../../shared/plan.ts";
import { END_AT, H, SAFE, W } from "../../src/layout.ts";
import { between, springAt, useTime } from "../motion.ts";
import type { Theme } from "../theme.ts";
import { Backdrop } from "./backdrop.tsx";
import { Deal } from "./deal.tsx";
import { Logo, type LogoArt } from "./logo.tsx";
import { ProductCutout, type Photo } from "./product.tsx";
import { Text } from "./text.tsx";

/** Logo, product, price, offer and what to do next. Centred in what Instagram leaves free. */
export const EndCard = ({ brand, call, logo, photo, theme, rise }: { rise: number; brand: Brand; call: string; logo: LogoArt | null; photo: Photo | null; theme: Theme }) => {
  const t = useTime(), w = W - 2 * SAFE.right, details = [brand.businessName, brand.phone].filter(Boolean), deal = brand.price || brand.offer;
  const beat = t > END_AT.call + 0.7 ? 1 + 0.035 * Math.max(0, Math.sin((t - END_AT.call - 0.7) * 5)) : 1;
  return (
    <AbsoluteFill style={{ clipPath: `inset(${(1 - rise) * 100}% 0 0 0)` }}><Backdrop theme={theme} />
      <div style={{ position: "absolute", left: SAFE.right, width: w, top: SAFE.top, height: H - SAFE.top - SAFE.bottom, display: "flex",
        flexDirection: "column", alignItems: "center", justifyContent: "space-between", textAlign: "center" }}>
        {logo ? <Logo logo={logo} w={430} h={210} at={END_AT.logo} /> : null}
        {photo ? <ProductCutout photo={photo} w={600} h={details.length ? 420 : 500} at={END_AT.product} /> : null}
        {deal ? <Deal brand={brand} w={w} h={300} priceAt={END_AT.price} offerAt={END_AT.offer} theme={theme} center /> : null}
        {details.length ? <div style={{ color: theme.onColor, opacity: between(t, END_AT.offer + 0.2, END_AT.offer + 0.5) }}>
          {details.map((d) => <Text key={d} text={d} w={w} h={58} max={46} weight={600} />)}</div> : null}
        <div style={{ background: theme.paper, color: theme.colorOnPaper, borderRadius: 999, padding: "10px 54px", boxShadow: "0 16px 40px rgba(0,0,0,.3)",
          opacity: between(t, END_AT.call, END_AT.call + 0.1), transform: `translateY(${(1 - springAt(t, END_AT.call)) * 60}px) scale(${beat})` }}>
          <Text text={call} w={w - 130} h={90} max={66} line={1.5} /></div>
      </div>
    </AbsoluteFill>
  );
};
