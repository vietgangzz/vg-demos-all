import type {Category} from "./domain";

export const venueIcons: Record<Category, {name: string; path: string; color: string; background: string}> = {
  "Xăng dầu": {name: "fuel", path: "M5 21h12M7 21V4h8v17M7 8h8M17 5l3 3v9a2 2 0 0 1-4 0v-4h-1M18 6v4h2", color: "#b45022", background: "#fff0de"},
  "Siêu thị": {name: "grocery", path: "M3 4h2l3 12h11l2-9H6M9 11h10M10 7v9M16 7v9M10 20h.01M18 20h.01", color: "#287c44", background: "#e4f8e5"},
  "Điện tử": {name: "electronics", path: "M7 3h10v18H7ZM10 6h4M11 18h2", color: "#3268b7", background: "#e8f1ff"},
  "Điện máy": {name: "appliance", path: "M5 3h14v18H5ZM5 8h14M8 5.5h.01M11 5.5h.01M16 14a4 4 0 1 1-8 0 4 4 0 0 1 8 0M8.5 14c2-2 5 2 7 0", color: "#7953b6", background: "#f1eaff"},
  "Ẩm thực": {name: "restaurant", path: "M4 3v5a3 3 0 0 0 6 0V3M7 3v18M20 3c-5 3-5 9 0 9M20 3v18", color: "#c14d45", background: "#ffebe7"},
  "Dịch vụ": {name: "service", path: "M14 4a5 5 0 0 0-5 6L3 16a3 3 0 0 0 5 5l6-6a5 5 0 0 0 6-6l-4 3-3-3 3-4ZM5 18h.01", color: "#087e85", background: "#def7f6"},
};

export function VenueIcon({category}: {category: Category}) {
  const icon = venueIcons[category];
  return <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke={icon.color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icon.path} /></svg>;
}

const SVG_NS = "http://www.w3.org/2000/svg";
function svgEl(name: string, attributes: Record<string, string>) {
  const element = document.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  return element;
}

// One teardrop pin: body color = payment readiness, white disc + glyph color = venue category.
export function createVenueMarker(category: Category, readiness: number, selected: boolean, label?: string, hovered = false): HTMLElement {
  const icon = venueIcons[category];
  const marker = document.createElement("span");
  marker.className = `map-pin level-${readiness}${selected ? " active" : ""}${hovered ? " is-hover" : ""}`;
  const svg = svgEl("svg", {viewBox: "0 0 40 52", width: "40", height: "52", "aria-hidden": "true"});
  svg.appendChild(svgEl("path", {class: "pin-body", d: "M20 50.5C20 50.5 3.5 33.5 3.5 19.5a16.5 16.5 0 0 1 33 0C36.5 33.5 20 50.5 20 50.5Z"}));
  svg.appendChild(svgEl("circle", {cx: "20", cy: "19.5", r: "11.5", fill: "#fff"}));
  const glyph = svgEl("svg", {x: "12.5", y: "12", width: "15", height: "15", viewBox: "0 0 24 24", fill: "none", stroke: icon.color, "stroke-width": "2.2", "stroke-linecap": "round", "stroke-linejoin": "round"});
  glyph.appendChild(svgEl("path", {d: icon.path}));
  svg.appendChild(glyph);
  marker.appendChild(svg);
  if (label) {
    const text = document.createElement("span");
    text.className = "pin-label"; text.textContent = label;
    marker.appendChild(text);
  }
  return marker;
}
