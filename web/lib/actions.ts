"use server";
// What a button or form does on the server. Each one checks the login by itself, because it can be called without its page.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { Details, LIMITS, TEMPLATE_IDS } from "../../shared/reels.ts";
import { storage } from "./files.ts";
import { me, openDatabase, plainError } from "./session.ts";

/** What a form shows after sending: an error, or the time it was saved. */
export type Result = { error?: string; saved?: number };

export async function login(_: Result, form: FormData): Promise<Result> {
  const { data: f } = z.object({ email: z.email(), password: z.string().min(1).max(200), next: z.string().max(500) }).safeParse(Object.fromEntries(form));
  if (!f) return { error: "Please enter your email and your password." };
  const { error } = await (await openDatabase()).auth.signInWithPassword({ email: f.email, password: f.password });
  if (error?.code === "invalid_credentials") return { error: "Email or password is wrong." };
  // Two slips that happen easily while setting up Supabase.
  if (error?.code === "email_not_confirmed") return { error: 'This user is not confirmed. In Supabase, open Authentication, Users, delete the user and add it again with "Auto Confirm User" ticked.' };
  if (error?.code === "email_provider_disabled") return { error: "Login by email is switched off. In Supabase, open Authentication, Sign In / Providers, and turn Email on." };
  if (error?.status === 429) return { error: "Too many tries. Please wait a few minutes." };
  if (error) return { error: "The login service does not answer. Please try again in a minute." };
  // Only pages of this app, never another website.
  redirect(/^\/(?![/\\])/.test(f.next) ? f.next : "/");
}

export async function logout() {
  await (await openDatabase()).auth.signOut({ scope: "local" });
  redirect("/login");
}

const Business = z.object({ id: z.uuid().nullable(), name: z.string().trim().min(1).max(80), phone: Details.shape.phone, address: Details.shape.address, logoKey: z.string().max(200).nullable() });

export async function saveBusiness(input: z.input<typeof Business>): Promise<Result> {
  const { id: my, db } = await me(), { data: b } = Business.safeParse(input);
  if (!b) return { error: "Please enter the name of the business." };
  if (b.logoKey) {
    const size = b.logoKey.startsWith(`${my}/businesses/`) ? await storage().size(b.logoKey) : null;
    if (!size || size > LIMITS.pictureBytes) return { error: "The logo did not arrive. Please choose it again." };
  }
  const row = { name: b.name, phone: b.phone, address: b.address, logo_key: b.logoKey };
  const before = b.id && (await db.from("businesses").select("logo_key").eq("id", b.id).maybeSingle()).data;
  if (b.id && !before) return { error: "This business was not found." };
  const { error } = b.id ? await db.from("businesses").update(row).eq("id", b.id) : await db.from("businesses").insert(row);
  if (error) { console.error(error); return { error: plainError(error) }; }
  if (before && before.logo_key && before.logo_key !== b.logoKey) await storage().remove(before.logo_key).catch(console.error);
  revalidatePath("/businesses");
  redirect("/businesses");
}

export async function deleteBusiness(id: string): Promise<Result> {
  const { db } = await me(), { data, error } = await db.from("businesses").delete().eq("id", z.uuid().parse(id)).select("logo_key").maybeSingle();
  if (error) { console.error(error); return { error: plainError(error) }; }
  if (data?.logo_key) await storage().remove(data.logo_key).catch(console.error);
  revalidatePath("/businesses");
  redirect("/businesses");
}

const Fixes = Details.extend({ id: z.uuid(), template: z.enum(TEMPLATE_IDS), texts: z.array(z.string()).max(3000) });

/** Corrected words and details, or another template. The job is always a re-render, which has no access to paid services. */
export async function fixReel(input: z.input<typeof Fixes>): Promise<Result> {
  const { db } = await me(), { data: f } = Fixes.safeParse(input);
  if (!f) return { error: "Something in the corrections is too long. Please make it shorter." };
  // Exactly the letters the user typed. Only extra spaces go.
  const { error } = await db.rpc("fix_reel", { p_id: f.id, p_texts: f.texts.map((t) => t.replace(/\s+/g, " ").trim()), p_business_name: f.businessName, p_phone: f.phone, p_address: f.address, p_price: f.price, p_offer: f.offer, p_template: f.template });
  if (error) { console.error(error); return { error: plainError(error) }; }
  revalidatePath(`/reels/${f.id}`);
  return { saved: Date.now() };
}

export async function retryReel(id: string): Promise<Result> {
  const { db } = await me(), { error } = await db.rpc("retry_reel", { p_id: z.uuid().parse(id) });
  if (error) { console.error(error); return { error: plainError(error) }; }
  revalidatePath(`/reels/${id}`);
  return { saved: Date.now() };
}
