import type { Brand } from "../../shared/plan.ts";
import type { Page } from "../../shared/pages.ts";
import type { PathPoint, View, Zoom } from "../src/layout.ts";
import type { Range } from "../src/ranges.ts";
import type { Act } from "../src/views.ts";
import type { LogoArt } from "./parts/logo.tsx";
import type { Photo } from "./parts/picture.tsx";

/** Everything a template gets. It is the same for all of them; `views` and `acts` are staged for the one that is drawn. */
export type ReelProps = {
  video: string; speechFrames: number; frames: number; pages: Page[]; path: PathPoint[]; joins: number[]; zooms: Zoom[]; views: View[]; acts: Act[];
  brand: Brand; callToAction: string; color: string; ink: string;
  /** `tile`: with its own background. `clean`: without it, where that was possible. `times`: when it may be over the video, clear of the face. */
  logo: { tile: LogoArt; clean: LogoArt; corner: "left" | "right"; times: Range[] } | null;
  photos: Photo[];
};
