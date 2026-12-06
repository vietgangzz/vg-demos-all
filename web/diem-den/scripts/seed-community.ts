/// <reference types="bun" />
// POC-only seed: partner flag, member points, readiness baseline counts, verifications, and
// demo merchants along the Thái Hòa → Vũng Tàu corridor (all labelled "minh họa").
import {readFileSync} from "node:fs";
import {provinces} from "../src/provinces";
import {withSpine} from "../src/routing";

const root = "./";
const secrets = readFileSync(`${root}.env.infrastructure.local`, "utf8");
const serviceKey = secrets.match(/^SUPABASE_SERVICE_ROLE_KEY=(.+)$/m)?.[1];
const project = JSON.parse(readFileSync(`${root}supabase/project.json`, "utf8")) as {project_ref: string};
if (!serviceKey) throw new Error("Missing service key.");
const url = `https://${project.project_ref}.supabase.co`;
const testers = Object.fromEntries(readFileSync(`${root}.env.test-accounts.local`, "utf8").split("\n").filter(Boolean).map(line => line.split(/=(.*)/s).slice(0, 2)));

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${url}${path}`, {...init, headers: {apikey: serviceKey!, Authorization: `Bearer ${serviceKey}`, "Content-Type": "application/json", ...init.headers}});
  if (!response.ok) throw new Error(`HTTP ${response.status} at ${path}: ${(await response.text()).slice(0, 200)}`);
  return response.status === 204 ? undefined as T : await response.json() as T;
}
const users = (await api<{users: {id: string; email: string}[]}>("/auth/v1/admin/users?per_page=100")).users;
const idOf = (name: string) => users.find(user => user.email === `${name}@example.com`)!.id;
void testers;

// 1. Corridor route (OSRM public demo) → pick demo spots on the road.
const points = withSpine({name: "Thái Hòa", latitude: 19.3226, longitude: 105.4561}, {name: "Vũng Tàu", latitude: 10.346, longitude: 107.0843});
const path = points.map(point => `${point.longitude},${point.latitude}`).join(";");
const route = await fetch(`https://router.project-osrm.org/route/v1/driving/${path}?overview=full&geometries=geojson&continue_straight=false`).then(response => response.json()) as {routes: {geometry: {coordinates: [number, number][]}; distance: number}[]};
console.log("route", Math.round(route.routes[0].distance / 1000), "km via", points.length - 2, "via-points");
const coords = route.routes[0].geometry.coordinates;
const km = (a: [number, number], b: [number, number]) => { const r = Math.PI / 180, dy = (b[1] - a[1]) * 110.57, dx = (b[0] - a[0]) * 111.32 * Math.cos((a[1] + b[1]) / 2 * r); return Math.hypot(dx, dy); };
const cum = [0]; for (let i = 1; i < coords.length; i++) cum.push(cum[i - 1] + km(coords[i - 1], coords[i]));
const at = (target: number) => { let i = 1; while (i < cum.length - 1 && cum[i] < target) i++; const t = (target - cum[i - 1]) / Math.max(0.001, cum[i] - cum[i - 1]); return [coords[i - 1][0] + (coords[i][0] - coords[i - 1][0]) * t, coords[i - 1][1] + (coords[i][1] - coords[i - 1][1]) * t] as [number, number]; };

const specs: {chain: string; name: string; category: string; cards: string[]; readiness: number; votes: number[]}[] = [
  {chain: "Petrolimex", name: "Petrolimex", category: "Xăng dầu", cards: ["Visa", "Mastercard", "JCB", "NAPAS"], readiness: 5, votes: [0, 1, 3, 14, 40]},
  {chain: "PVOIL", name: "PVOIL", category: "Xăng dầu", cards: ["Visa", "Mastercard", "NAPAS"], readiness: 4, votes: [1, 2, 6, 21, 12]},
  {chain: "Co.opmart", name: "Co.opmart", category: "Siêu thị", cards: ["Visa", "Mastercard", "JCB", "UnionPay"], readiness: 4, votes: [0, 2, 9, 25, 10]},
  {chain: "Petrolimex", name: "Petrolimex", category: "Xăng dầu", cards: ["Visa", "Mastercard", "NAPAS"], readiness: 4, votes: [1, 1, 4, 18, 9]},
  {chain: "FPT Shop", name: "FPT Shop", category: "Điện tử", cards: ["Visa", "Mastercard", "JCB", "UnionPay", "American Express"], readiness: 5, votes: [0, 0, 2, 11, 30]},
  {chain: "Petrolimex", name: "Petrolimex", category: "Xăng dầu", cards: ["Visa", "Mastercard"], readiness: 3, votes: [3, 5, 17, 9, 2]},
  {chain: "Điện Máy Xanh", name: "Điện Máy Xanh", category: "Điện máy", cards: ["Visa", "Mastercard", "JCB"], readiness: 4, votes: [0, 1, 5, 20, 8]},
  {chain: "PVOIL", name: "PVOIL", category: "Xăng dầu", cards: ["Visa", "NAPAS"], readiness: 2, votes: [6, 14, 8, 3, 0]},
  {chain: "WinMart", name: "WinMart", category: "Siêu thị", cards: ["Visa", "Mastercard", "JCB"], readiness: 3, votes: [1, 3, 14, 9, 3]},
  {chain: "Petrolimex", name: "Petrolimex", category: "Xăng dầu", cards: ["Visa", "Mastercard", "JCB"], readiness: 5, votes: [0, 0, 2, 9, 26]},
  {chain: "Thế Giới Di Động", name: "Thế Giới Di Động", category: "Điện tử", cards: ["Visa", "Mastercard", "JCB"], readiness: 4, votes: [0, 1, 3, 16, 11]},
  {chain: "PVOIL", name: "PVOIL", category: "Xăng dầu", cards: ["Visa", "Mastercard"], readiness: 4, votes: [0, 2, 7, 15, 6]},
];
const existing = await api<{name: string}[]>("/rest/v1/places?select=name&name=like.*Tuyến*");
if (existing.length) { console.log("Corridor demo already seeded; skipping place insert."); }
else {
  const total = cum[cum.length - 1], step = total / (specs.length + 1);
  const description = "Điểm bán minh họa dọc tuyến quốc lộ để thử tính năng lộ trình. Không dùng làm căn cứ thanh toán thực tế.";
  for (const [index, spec] of specs.entries()) {
    const [lng, lat] = at(step * (index + 1)); const offset = (index % 2 ? 1 : -1) * 0.004;
    await new Promise(resolve => setTimeout(resolve, 1100));
    const reverse = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=5&accept-language=vi&lat=${lat}&lon=${lng}`, {headers: {"User-Agent": "CardMapPOC/1.0 (demo seeding)"}}).then(r => r.json()) as {name?: string; address?: {state?: string}};
    const old = (reverse.name ?? reverse.address?.state ?? "").replace(/^(Thành phố|Tỉnh)\s+/, "").replace(/\s+province$/i, "");
    const province = provinces.find(item => item.name === old || item.former.includes(old) || item.name === `TP. ${old}`)?.name ?? provinces.find(item => old.includes(item.name))?.name ?? "Nghệ An";
    const letter = String.fromCharCode(69 + index);
    const place = {name: `${spec.name} · Tuyến QL1 minh họa ${letter}`, category: spec.category, city: province, address: `Vị trí minh họa · dọc quốc lộ 1`,
      description, latitude: +(lat + offset).toFixed(6), longitude: +lng.toFixed(6), published: true, chain: spec.chain, accepted_cards: spec.cards, readiness: spec.readiness,
      surcharge: "none_reported", payment_conditions: "Điều kiện giả lập: cần kiểm tra loại thẻ với nhân viên trước khi thanh toán."};
    const [row] = await api<{id: string}[]>("/rest/v1/places", {method: "POST", headers: {Prefer: "return=representation"}, body: JSON.stringify(place)});
    await api("/rest/v1/readiness_seed", {method: "POST", body: JSON.stringify(spec.votes.map((votes, i) => ({place_id: row.id, stars: i + 1, votes})).filter(item => item.votes > 0))});
    console.log("+", place.name, "·", province);
  }
}

// 2. Original four demo places + trust data.
const all = await api<{id: string; name: string; chain: string}[]>("/rest/v1/places?select=id,name,chain");
const byPrefix = (prefix: string) => all.filter(place => place.name.startsWith(prefix));
await api("/rest/v1/places?name=like.Petrolimex*&chain=eq.Petrolimex", {method: "PATCH", body: JSON.stringify({partner: true})});
await api("/rest/v1/places?chain=in.(FPT Shop,Thế Giới Di Động)", {method: "PATCH", body: JSON.stringify({partner: true})});
const seedVotes: Record<string, number[]> = {"Petrolimex · Chi nhánh minh họa A": [0, 1, 2, 10, 35], "WinMart · Chi nhánh minh họa B": [0, 2, 6, 22, 12], "Thế Giới Di Động · Minh họa C": [0, 0, 1, 8, 28], "Điện Máy Xanh · Minh họa D": [3, 6, 5, 2, 1]};
// WinMart A: exact example from the brief → 3 sao, 22/48.
seedVotes["WinMart · Chi nhánh minh họa B"] = [2, 6, 22, 12, 6];
for (const [name, votes] of Object.entries(seedVotes)) {
  const place = all.find(item => item.name === name); if (!place) continue;
  await api(`/rest/v1/readiness_seed?place_id=eq.${place.id}`, {method: "DELETE"});
  await api("/rest/v1/readiness_seed", {method: "POST", body: JSON.stringify(votes.map((count, i) => ({place_id: place.id, stars: i + 1, votes: count})).filter(item => item.votes > 0))});
}

// 3. Member points → levels (tester1-4 moderators, tester5 starter), plus verifications.
const bonus: Record<string, number> = {tester1: 100, tester2: 100, tester3: 100, tester4: 100, tester5: 5};
await api("/rest/v1/member_profiles?on_conflict=user_id", {method: "POST", headers: {Prefer: "resolution=merge-duplicates"}, body: JSON.stringify(Object.entries(bonus).map(([name, bonus_points]) => ({user_id: idOf(name), bonus_points})))});
const verifyBy = async (prefix: string, names: string[]) => {
  const place = byPrefix(prefix)[0]; if (!place) return;
  await api(`/rest/v1/verifications?place_id=eq.${place.id}`, {method: "DELETE"});
  await api("/rest/v1/verifications", {method: "POST", body: JSON.stringify(names.map(name => ({place_id: place.id, user_id: idOf(name)})))});
};
await verifyBy("Thế Giới Di Động", ["tester1", "tester2", "tester3", "tester4", "cardmap-admin"]); // 5 → green
await verifyBy("WinMart", ["tester1"]); // 1 → amber
// Điện Máy Xanh stays 0 → gray; Petrolimex/FPT/TGDD are partner → green by agreement.
for (const prefix of ["PVOIL · Tuyến QL1 minh họa F", "Co.opmart · Tuyến QL1 minh họa G", "Điện Máy Xanh · Tuyến QL1 minh họa K"]) await verifyBy(prefix, prefix.startsWith("PVOIL") ? ["tester2", "tester3"] : ["tester4"]);
console.log("Seeded community trust data.");
