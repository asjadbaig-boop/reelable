// Runs the real migrations in a small Postgres inside this process. Free, no connection to Supabase.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { before, beforeEach, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

const A = "aaaaaaaa-0000-4000-8000-000000000001", B = "bbbbbbbb-0000-4000-8000-000000000002";
let db: PGlite;

/** What Supabase has before our own tables come. New tables are open to everyone there, so the migration must close them. */
const SUPABASE = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth; create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claims', true)::json->>'sub', '')::uuid $$;
  grant usage on schema auth, public to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  insert into auth.users values ('${A}'), ('${B}');`;

before(async () => {
  db = await PGlite.create();
  await db.exec(SUPABASE);
  for (const name of ["0001_reels.sql", "0002_templates.sql"]) await db.exec(await readFile(path.join(import.meta.dirname, "../migrations", name), "utf8"));
});
beforeEach(() => db.exec("reset role; truncate public.businesses, public.reels, public.cost_logs, public.worker_status cascade; update public.settings set daily_reel_limit = 10"));

/** Runs one statement as someone, the way Supabase does it for each request. */
async function as<T = any>(who: string, sql: string, values: unknown[] = []): Promise<T[]> {
  const role = who === "worker" ? "service_role" : who === "anon" ? "anon" : "authenticated";
  await db.query("select set_config('request.jwt.claims', $1, false)", [JSON.stringify(role === "authenticated" ? { sub: who } : {})]);
  await db.exec(`set role ${role}`);
  try { return (await db.query<T>(sql, values)).rows; } finally { await db.exec("reset role"); }
}
const refuses = (work: Promise<unknown>, why: RegExp) => assert.rejects(work, (e: Error) => { assert.match(e.message, why); return true; });
const one = async (sql: string) => (await db.query<any>(sql)).rows[0];

const open = async (who: string) => { const id = crypto.randomUUID(); await as(who, "insert into public.reels (id) values ($1)", [id]); return id; };
const send = (who: string, id: string, o: { folder?: string; business?: string | null; photos?: string[] } = {}) => {
  const folder = o.folder ?? `${who}/reels/${id}/`;
  return as(who, "select public.submit_reel($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)",
    [id, o.business ?? null, " Shop ", "", " ₹3,000 ", "", "hindi", "new_arrival", true, `${folder}raw.mov`, null, o.photos ?? [`${folder}p1.jpg`]]);
};
const queued = async (who: string) => { const id = await open(who); await send(who, id); return id; };
const claim = async () => (await as("worker", "select * from public.claim_reel()"))[0];
const silent = (id: string) => db.query("update public.reels set beat_at = now() - interval '3 minutes' where id = $1", [id]);
const finished = async (who: string, words = 2) => {
  const id = await queued(who); await claim();
  await db.query("update public.reels set status = 'done', claim = null, state = '{}', texts = $2 where id = $1", [id, Array(words).fill("a")]);
  return id;
};
const fix = (who: string, id: string, texts: string[]) => as(who, "select public.fix_reel($1,$2,'Shop','','₹2,500','')", [id, texts]);

test("without a login nothing can be read, written or called", async () => {
  for (const t of ["businesses", "reels", "cost_logs", "worker_status", "settings"]) await refuses(as("anon", `select * from public.${t}`), /permission denied/);
  await refuses(as("anon", "insert into public.businesses (name) values ('x')"), /permission denied/);
  for (const f of ["reels_today()", "editor_online()", "retry_reel(gen_random_uuid())", "claim_reel()", "beat()"]) await refuses(as("anon", `select public.${f}`), /permission denied/);
  await refuses(as("anon", "select private.today()"), /permission denied/);
});

test("the editor counts as online while it is heard from", async () => {
  const online = async () => (await as(A, "select public.editor_online() as yes"))[0].yes;
  assert.equal(await online(), false);
  await as("worker", "select public.beat()"); assert.equal(await online(), true);
  await db.query("update public.worker_status set last_seen_at = now() - interval '46 seconds'"); assert.equal(await online(), false);
});

test("a user sees and changes only their own businesses", async () => {
  const [mine] = await as(A, "insert into public.businesses (name, phone) values ('My shop', '98') returning id, owner_id");
  assert.equal(mine.owner_id, A);
  assert.deepEqual(await as(B, "select * from public.businesses"), []);
  assert.deepEqual(await as(B, "update public.businesses set name = 'stolen' returning id"), []);
  assert.deepEqual(await as(B, "delete from public.businesses returning id"), []);
  await refuses(as(B, "insert into public.businesses (name, owner_id) values ('x', $1)", [A]), /permission denied/);
  await refuses(as(A, "insert into public.businesses (name, logo_key) values ('x', $1)", [`${B}/businesses/logo.png`]), /check constraint/);
  await refuses(as(A, "insert into public.businesses (name) values ('  ')"), /check constraint/);
  assert.equal((await as(A, "update public.businesses set name = 'New name' returning name"))[0].name, "New name");
});

test("a user sees only their own reels and costs, and cannot change a reel directly", async () => {
  const id = await queued(A);
  await as("worker", "insert into public.cost_logs (owner_id, reel_id, service, what, cost_inr) values ($1, $2, 'x', 'y', 1.5)", [A, id]);
  assert.equal((await as(A, "select id from public.reels")).length, 1);
  assert.equal((await as(A, "select id from public.cost_logs")).length, 1);
  assert.deepEqual(await as(B, "select id from public.reels"), []);
  assert.deepEqual(await as(B, "select id from public.cost_logs"), []);
  await refuses(as(A, "update public.reels set status = 'done'"), /permission denied/);
  await refuses(as(A, "delete from public.reels"), /permission denied/);
  await refuses(as(A, "insert into public.reels (id, status) values (gen_random_uuid(), 'queued')"), /permission denied/);
  await refuses(as(A, "insert into public.cost_logs (owner_id, service, what, cost_inr) values ($1, 'x', 'y', 0)", [A]), /permission denied/);
  await refuses(as(A, "update public.settings set daily_reel_limit = 999"), /permission denied/);
});

test("a reel is sent once, only by its owner, and only with files from its own folder", async () => {
  const id = await open(A);
  await refuses(send(B, id, { folder: `${B}/reels/${id}/` }), /already sent/);
  await refuses(send(A, id, { folder: `${B}/reels/${id}/` }), /does not belong/);
  await refuses(send(A, id, { photos: [`${A}/reels/${crypto.randomUUID()}/p.jpg`] }), /does not belong/);
  await refuses(send(A, id, { photos: Array.from({ length: 7 }, (_, i) => `${A}/reels/${id}/${i}.jpg`) }), /check constraint/);
  const [other] = await as(B, "insert into public.businesses (name) values ('Other') returning id");
  await refuses(send(A, id, { business: other.id }), /business was not found/);
  await send(A, id, { photos: [] });
  const r = await one(`select * from public.reels where id = '${id}'`);
  assert.deepEqual([r.status, r.job, r.business_name, r.price], ["queued", "full", "Shop", "₹3,000"]);
  await refuses(send(A, id), /already sent/);
});

test("the daily limit counts new reels of the day in India, not corrections or retries", async () => {
  await db.exec("update public.settings set daily_reel_limit = 2");
  const first = await finished(A); await queued(A);
  assert.equal((await as(A, "select public.reels_today() as n"))[0].n, 2);
  assert.equal((await as(B, "select public.reels_today() as n"))[0].n, 0);
  await refuses(queued(A), /daily limit of 2/);
  await queued(B);
  await fix(A, first, ["b", ""]);
  await db.exec("update public.reels set submitted_at = private.today() - interval '1 second'");
  await queued(A);
  const { rows: [{ t }] } = await db.query<{ t: string }>("select to_char(private.today() at time zone 'Asia/Kolkata', 'HH24:MI') as t");
  assert.equal(t, "00:00");
});

test("the oldest waiting reel is taken first, and never twice", async () => {
  const a = await queued(A), b = await queued(B);
  await db.query("update public.reels set run_after = now() - interval '1 minute' where id = $1", [b]);
  const first = await claim(), second = await claim();
  assert.deepEqual([first.id, second.id], [b, a]);
  assert.deepEqual([first.status, first.attempts], ["working", 1]);
  assert.notEqual(first.claim, second.claim);
  assert.equal(await claim(), undefined);
  await refuses(as(A, "select * from public.claim_reel()"), /permission denied/);
  await refuses(as(A, "select public.beat()"), /permission denied/);
});

test("a reel that should wait is not taken early", async () => {
  const id = await queued(A);
  await db.query("update public.reels set run_after = now() + interval '3 minutes' where id = $1", [id]);
  assert.equal(await claim(), undefined);
});

test("a stuck reel is taken over, the old worker is told, and after three starts it stops", async () => {
  const id = await queued(A), first = await claim();
  const beat = async (c: string) => (await as("worker", "select public.beat($1, 'drawing', 70) as ok", [c]))[0].ok;
  assert.equal(await beat(first.claim), true);
  assert.deepEqual(await one("select step, progress from public.reels"), { step: "drawing", progress: 70 });
  await silent(id);
  const second = await claim();
  assert.deepEqual([second.id, second.attempts], [id, 2]);
  assert.equal(await beat(first.claim), false);
  await silent(id); assert.equal((await claim()).attempts, 3);
  await silent(id); assert.equal(await claim(), undefined);
  const r = await one("select status, error, claim from public.reels");
  assert.equal(r.status, "failed"); assert.match(r.error, /three times/); assert.equal(r.claim, null);
  await as(A, "select public.retry_reel($1)", [id]);
  assert.equal((await claim()).attempts, 1);
});

test("the editor is online after a sign of life", async () => {
  await as("worker", "select public.beat()");
  await as("worker", "select public.beat()");
  assert.equal((await as(A, "select last_seen_at > now() - interval '5 seconds' as online from public.worker_status"))[0].online, true);
});

test("corrections make a free re-render, and only for a finished reel of one's own", async () => {
  const id = await finished(A);
  await refuses(fix(A, id, ["only one"]), /could not be saved/);
  await refuses(fix(A, id, ["x".repeat(61), ""]), /at most 60/);
  await refuses(fix(B, id, ["b", "c"]), /could not be saved/);
  await fix(A, id, ["new", ""]);
  const r = await claim();
  assert.deepEqual([r.job, r.texts, r.price], ["rerender", ["new", ""], "₹2,500"]);
  await refuses(fix(A, id, ["b", "c"]), /could not be saved/);
  await db.exec("update public.reels set status = 'done', files_deleted_at = now()");
  await refuses(fix(A, id, ["b", "c"]), /could not be saved/);
});

test("a failed reel can be tried again only while its files are there", async () => {
  const id = await queued(A); await claim();
  await refuses(as(A, "select public.retry_reel($1)", [id]), /cannot be tried again/);
  await db.exec("update public.reels set status = 'failed'");
  await refuses(as(B, "select public.retry_reel($1)", [id]), /cannot be tried again/);
  await db.exec("update public.reels set raw_key = null");
  await refuses(as(A, "select public.retry_reel($1)", [id]), /cannot be tried again/);
});

test("deleting a business keeps its reels, and deleting a reel keeps what it cost", async () => {
  const [shop] = await as(A, "insert into public.businesses (name) values ('Shop') returning id");
  const id = await open(A); await send(A, id, { business: shop.id });
  await as("worker", "insert into public.cost_logs (owner_id, reel_id, service, what, cost_inr) values ($1, $2, 'x', 'y', 2)", [A, id]);
  await as(A, "delete from public.businesses");
  assert.equal((await one("select business_name from public.reels")).business_name, "Shop");
  await as("worker", "delete from public.reels");
  assert.equal(Number((await one("select cost_inr from public.cost_logs")).cost_inr), 2);
});

test("the address belongs to the business and the reel, and has a limit", async () => {
  const [shop] = await as(A, "insert into public.businesses (name, address) values ('Shop', 'Main Road 1') returning id, address");
  assert.equal(shop.address, "Main Road 1");
  assert.equal((await as(A, "update public.businesses set address = 'Main Road 2' returning address"))[0].address, "Main Road 2");
  await refuses(as(A, "update public.businesses set address = $1", ["x".repeat(121)]), /check constraint/);
  await refuses(as("anon", "update public.businesses set address = ''"), /permission denied/);
  const id = await open(A), folder = `${A}/reels/${id}/`;
  await as(A, "select public.submit_reel(p_id => $1, p_business_id => null, p_business_name => 'Shop', p_phone => '', p_price => '', p_offer => '', p_language => 'hindi', p_template => 'shop_intro', p_music_on => true, p_raw_key => $2, p_logo_key => null, p_photo_keys => '{}', p_address => ' Main Road 1 ')", [id, `${folder}raw.mov`]);
  assert.deepEqual(await one("select address, template, status from public.reels"), { address: "Main Road 1", template: "shop_intro", status: "queued" });
});

test("a finished reel gets another template for free, and only one that exists", async () => {
  const id = await finished(A), change = (who: string, more: string) => as(who, `select public.fix_reel(p_id => $1, p_texts => '{a,a}', p_business_name => 'Shop', p_phone => '', p_price => '', p_offer => ''${more})`, [id]);
  await refuses(change(A, ", p_template => 'disco'"), /check constraint/);
  await refuses(change(B, ", p_template => 'offer'"), /could not be saved/);
  await change(A, ", p_template => 'offer', p_address => 'Main Road 1'");
  const r = await claim();
  assert.deepEqual([r.job, r.template, r.address], ["rerender", "offer", "Main Road 1"]);
  // An app from before this change does not send the two new details. They stay as they are.
  await db.exec("update public.reels set status = 'done'");
  await fix(A, id, ["b", "c"]);
  assert.deepEqual(await one("select template, address, texts from public.reels"), { template: "offer", address: "Main Road 1", texts: ["b", "c"] });
  // An empty address is a wish too: it is hidden then.
  await db.exec("update public.reels set status = 'done'");
  await change(A, ", p_address => ''");
  assert.deepEqual(await one("select template, address from public.reels"), { template: "offer", address: "" });
});

test("nobody but a logged-in user can call the changed functions", async () => {
  for (const f of ["submit_reel(gen_random_uuid(), null, '', '', '', '', '', '', true, '', null, '{}')", "fix_reel(gen_random_uuid(), '{}', '', '', '', '')"]) {
    await refuses(as("anon", `select public.${f}`), /permission denied/);
    await refuses(as("worker", `select public.${f}`), /permission denied/);
  }
});
