/// <reference types="bun" />
import {afterAll, beforeAll, expect, test} from "bun:test";
import {PGlite} from "@electric-sql/pglite";

const db = new PGlite();
const ids = {admin: "00000000-0000-4000-8000-000000000001", member: "00000000-0000-4000-8000-000000000002", other: "00000000-0000-4000-8000-000000000003", unverified: "00000000-0000-4000-8000-000000000004", place: "00000000-0000-4000-8000-000000000010", draft: "00000000-0000-4000-8000-000000000011"};

beforeAll(async () => {
  await db.exec(`create role anon nologin; create role authenticated nologin;
    create schema auth;
    create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
    $$;
    grant usage on schema auth to anon, authenticated;`);
  for (const migration of ["202611300001_places.sql", "202611300002_cardmap.sql", "202611300003_reviews.sql"]) {
    await db.exec(await Bun.file(new URL(`../supabase/migrations/${migration}`, import.meta.url)).text());
  }
  for (const [name, id] of Object.entries(ids).filter(([name]) => !["place", "draft"].includes(name))) {
    await db.query("insert into auth.users (id, email, email_confirmed_at) values ($1, $2, $3)", [id, `${name}@example.test`, name === "unverified" ? null : "2026-01-01"]);
  }
  await db.query("insert into public.admins (user_id) values ($1)", [ids.admin]);
  for (const [id, published] of [[ids.place, true], [ids.draft, false]]) {
    await db.query("insert into public.places (id,name,category,city,address,description,latitude,longitude,published) values ($1,'Test','Ẩm thực','Test','Test','Test',0,0,$2)", [id, published]);
  }
}, 30000);
afterAll(async () => {await db.close();});

async function actor(id?: string) {
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id ?? ""]);
  await db.exec(id ? "set role authenticated" : "set role anon");
}

function insert(author: string, day = "2026-01-01", comment = "Thanh toán thuận tiện", place = ids.place) {
  return db.query<{id: string; status: string}>("insert into public.reviews (place_id,author_id,outcome,card_network,surcharge,visited_on,comment) values ($1,$2,'success','Visa','no',$3,$4) returning id,status", [place, author, day, comment]);
}

test("Postgres enforces review ownership, verification, moderation, visibility and rate limits", async () => {
  await actor();
  await expect(insert(ids.member)).rejects.toThrow();
  expect((await db.query("select * from public.places")).rows).toHaveLength(1);
  await actor(ids.unverified);
  await expect(insert(ids.unverified)).rejects.toThrow();

  await actor(ids.member);
  await expect(db.query("select * from auth.users")).rejects.toThrow();
  await expect(db.query("insert into public.admins (user_id) values ($1)", [ids.member])).rejects.toThrow();
  await expect(insert(ids.other)).rejects.toThrow();
  await expect(insert(ids.member, "2026-01-01", "Test", ids.draft)).rejects.toThrow();
  const submitted = (await insert(ids.member)).rows[0];
  expect(submitted.status).toBe("pending");
  await expect(db.query("insert into public.reviews (place_id,author_id,outcome,card_network,visited_on,status) values ($1,$2,'success','Visa','2026-01-02','approved')", [ids.place, ids.member])).rejects.toThrow();
  await expect(db.query("update public.reviews set comment = 'Edited' where id = $1", [submitted.id])).rejects.toThrow();
  expect((await db.query("update public.reviews set status = 'approved' where id = $1 returning id", [submitted.id])).rows).toHaveLength(0);

  await actor(ids.other);
  expect((await db.query("select * from public.reviews")).rows).toHaveLength(0);
  await actor();
  expect((await db.query("select * from public.reviews")).rows).toHaveLength(0);
  await actor(ids.admin);
  const own = (await insert(ids.admin)).rows[0];
  expect((await db.query("update public.reviews set status = 'approved' where id = $1 returning id", [own.id])).rows).toHaveLength(0);
  expect((await db.query<{status: string}>("update public.reviews set status = 'approved' where id = $1 returning status", [submitted.id])).rows[0].status).toBe("approved");

  await actor();
  expect((await db.query("select * from public.reviews")).rows).toHaveLength(1);
  await db.exec("reset role");
  await db.query("update public.places set published = false where id = $1", [ids.place]);
  await actor();
  expect((await db.query("select * from public.reviews")).rows).toHaveLength(0);
  await db.exec("reset role");
  await db.query("update public.places set published = true where id = $1", [ids.place]);

  await actor(ids.member);
  await expect(insert(ids.member)).rejects.toThrow();
  await expect(insert(ids.member, "2026-01-02", "CVV: 123")).rejects.toThrow();
  for (let day = 2; day <= 10; day++) await insert(ids.member, `2026-01-${String(day).padStart(2, "0")}`);
  await expect(insert(ids.member, "2026-01-11")).rejects.toThrow("Daily review limit reached");
}, 30000);
