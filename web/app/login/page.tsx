import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { card, cx, Mark } from "@/components/ui.tsx";
import { visitor } from "@/lib/session.ts";
import { LoginForm } from "./form.tsx";

export const metadata: Metadata = { title: "Log in" };

export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  if (await visitor()) redirect("/");
  const { next } = await searchParams;
  return (
    <main className="mx-auto grid min-h-dvh w-full max-w-md content-center gap-8 px-4 py-10">
      <div className="grid justify-items-center gap-4 text-center">
        <Mark className="size-14" />
        <div><h1 className="text-3xl">Reelable</h1><p className="mt-2 text-soft">Your shop video, ready to post.</p></div>
      </div>
      <div className={cx(card, "p-6")}><LoginForm next={typeof next === "string" ? next : "/"} /></div>
      <p className="text-center text-sm text-soft">New accounts are made by the owner of this app.</p>
    </main>
  );
}
