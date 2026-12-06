/// <reference types="bun" />
// POC-only: mark most demo merchants as accepting QR so the "QR Code" filter has data (every 4th does not).
import {readFileSync} from "node:fs";
const key = readFileSync("./.env.infrastructure.local", "utf8").match(/^SUPABASE_SERVICE_ROLE_KEY=(.+)$/m)![1];
const url = "https://xxqqxdepcdxgadskhwqo.supabase.co";
const headers = {apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json"};
const places = await fetch(`${url}/rest/v1/places?select=id,name,accepted_cards&order=created_at`, {headers}).then(r => r.json()) as {id: string; name: string; accepted_cards: string[]}[];
let changed = 0;
for (const [index, place] of places.entries()) {
  if (place.accepted_cards.includes("QR Code") || place.accepted_cards.length === 0 || index % 4 === 3) continue;
  const response = await fetch(`${url}/rest/v1/places?id=eq.${place.id}`, {method: "PATCH", headers, body: JSON.stringify({accepted_cards: [...place.accepted_cards, "QR Code"]})});
  if (!response.ok) throw new Error(`${place.name}: HTTP ${response.status}`);
  changed++;
}
console.log(`QR Code added to ${changed} of ${places.length} places.`);
