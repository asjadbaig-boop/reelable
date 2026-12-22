import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = { title: { default: "Reelable", template: "%s · Reelable" }, description: "Turn a shop video into a finished reel.", robots: { index: false, follow: false }, formatDetection: { telephone: false } };
export const viewport: Viewport = { themeColor: "#f7f7f5", viewportFit: "cover" };

export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="en"><body className="min-h-dvh">{children}</body></html>;
}
