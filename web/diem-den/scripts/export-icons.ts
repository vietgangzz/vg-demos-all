/// <reference types="bun" />
import {venueIcons} from "../src/venue-icons";

for (const [category, icon] of Object.entries(venueIcons)) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64" role="img" aria-label="${category}"><title>${category}</title><rect width="64" height="64" rx="18" fill="${icon.background}"/><svg x="14" y="14" width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="${icon.color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${icon.path}"/></svg></svg>`;
  await Bun.write(`./design/venue-icons/${icon.name}.svg`, svg);
}
console.log("Exported 6 venue SVG icons to design/venue-icons");
