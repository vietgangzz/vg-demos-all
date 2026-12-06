import {normalizeSearch} from "./domain";

// Major systems accepted by default: green trust + 5 stars until the community votes say otherwise.
// Add a chain here (or tick "Đối tác" on a place) to give it the same treatment.
export const partnerChains = ["Petrolimex", "WinMart", "WIN", "TH true mart", "TH true milk", "Thế Giới Di Động", "Điện Máy Xanh", "FPT Shop", "Long Châu"] as const;

const keys = partnerChains.map(name => normalizeSearch(name));
export function isPartner(place: {partner?: boolean; chain?: string}): boolean {
  if (place.partner) return true;
  const chain = normalizeSearch(place.chain ?? "").trim();
  return Boolean(chain) && keys.some(key => chain === key || new RegExp(`(^|[^a-z0-9])${key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z0-9]|$)`).test(chain));
}
