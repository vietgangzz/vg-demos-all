/// <reference types="bun" />
// POC-only: persist the partner flag for default chains, drop crowd seed counts on them (they start at 5 sao by agreement),
// and add two demo branches (Long Châu, TH true mart).
import {readFileSync} from "node:fs";
import {isPartner} from "../src/partners";
const key = readFileSync("./.env.infrastructure.local", "utf8").match(/^SUPABASE_SERVICE_ROLE_KEY=(.+)$/m)![1];
const url = "https://xxqqxdepcdxgadskhwqo.supabase.co";
const headers = {apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json"};
const call = async (path: string, init: RequestInit = {}) => { const r = await fetch(`${url}${path}`, {...init, headers: {...headers, ...init.headers as object}}); if (!r.ok) throw new Error(`${path}: ${r.status} ${await r.text()}`); return r.status === 204 ? null : r.json(); };

const extra = [
  {name: "Long Châu · Chi nhánh minh họa Q", category: "Dịch vụ", chain: "Long Châu", latitude: 18.6835, longitude: 105.6895, accepted_cards: ["Visa", "Mastercard", "JCB", "NAPAS", "QR Code"]},
  {name: "TH true mart · Chi nhánh minh họa R", category: "Siêu thị", chain: "TH true mart", latitude: 18.6712, longitude: 105.6921, accepted_cards: ["Visa", "Mastercard", "NAPAS", "QR Code"]},
];
const existing = await call("/rest/v1/places?select=name") as {name: string}[];
for (const place of extra.filter(item => !existing.some(row => row.name === item.name)))
  await call("/rest/v1/places", {method: "POST", body: JSON.stringify({...place, address: "Vị trí minh họa · TP. Vinh", city: "Nghệ An", published: true, readiness: 0, surcharge: "none_reported",
    description: "Chi nhánh và thông tin thanh toán giả lập để thử giao diện. Không dùng làm căn cứ thanh toán thực tế.", payment_conditions: "Thông tin giả lập."})});

const places = await call("/rest/v1/places?select=id,name,chain,partner") as {id: string; name: string; chain: string; partner: boolean}[];
const partners = places.filter(place => isPartner(place));
for (const place of partners) {
  await call(`/rest/v1/places?id=eq.${place.id}`, {method: "PATCH", body: JSON.stringify({partner: true})});
  await call(`/rest/v1/readiness_seed?place_id=eq.${place.id}`, {method: "DELETE"});
}
console.log(`${partners.length}/${places.length} places are default partners:`, [...new Set(partners.map(place => place.chain))].join(", "));
