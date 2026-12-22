import { SearchX } from "lucide-react";
import Link from "next/link";
import { button, Empty } from "@/components/ui.tsx";

export default function NotFound() {
  return <main className="px-4 py-16"><Empty icon={<SearchX aria-hidden className="size-7" />} title="Nothing here" action={<Link href="/" className={button.main}>Go to your reels</Link>}>This page does not exist, or it belongs to someone else.</Empty></main>;
}
