import type { Brand } from "../../../shared/plan.ts";
import type { Theme } from "../theme.ts";
import { OfferBadge } from "./offer-badge.tsx";
import { PriceTag } from "./price-tag.tsx";

/** Price tag above, offer badge below; side by side when there is little height. An empty field is left out and the other one gets the room. */
export const Deal = ({ brand, w, h, priceAt, offerAt, theme, center = false }: { brand: Pick<Brand, "price" | "offer">; w: number; h: number; priceAt: number; offerAt: number; theme: Theme; center?: boolean }) => {
  const both = brand.price && brand.offer, row = both && h < 230;
  return (
    <div style={{ width: w, height: h, display: "flex", flexDirection: row ? "row" : "column", alignItems: center || row ? "center" : "flex-start", justifyContent: "center", gap: row ? 22 : both ? Math.min(26, h * 0.08) : 0 }}>
      {brand.price ? <PriceTag text={brand.price} w={row ? w * 0.34 : w * 0.8} h={row ? Math.min(118, h * 0.8) : Math.min(170, both ? h * 0.46 : h * 0.8)} at={priceAt} theme={theme} /> : null}
      {brand.offer ? <OfferBadge text={brand.offer} lines={row ? 1 : 2} w={row ? w * 0.63 : w - 16} h={row ? h : Math.min(230, both ? h * 0.48 : h * 0.9)} at={offerAt} theme={theme} /> : null}
    </div>
  );
};
