import {distanceKm, type Coordinates} from "./domain";

export type Geo = Coordinates & {name: string};
export type RouteResult = {from: Geo; to: Geo; coords: [number, number][]; distanceKm: number; durationMin: number; viaSpine: boolean};
export type RouteStop<T> = {place: T; km: number; offKm: number};

// Towns on Quốc lộ 1 (north → south). The public OSRM server happily picks a shorter path through
// Laos/Cambodia for long north–south trips, so we pin the route to the coastal highway with via-points.
const spine: Geo[] = [
  {name: "Hà Nội", latitude: 21.0285, longitude: 105.8542}, {name: "Phủ Lý", latitude: 20.541, longitude: 105.914},
  {name: "Ninh Bình", latitude: 20.253, longitude: 105.975}, {name: "Thanh Hóa", latitude: 19.808, longitude: 105.776},
  {name: "Vinh", latitude: 18.679, longitude: 105.681}, {name: "Hà Tĩnh", latitude: 18.343, longitude: 105.906},
  {name: "Đồng Hới", latitude: 17.469, longitude: 106.622}, {name: "Đông Hà", latitude: 16.816, longitude: 107.1},
  {name: "Huế", latitude: 16.463, longitude: 107.585}, {name: "Đà Nẵng", latitude: 16.054, longitude: 108.202},
  {name: "Tam Kỳ", latitude: 15.573, longitude: 108.474}, {name: "Quảng Ngãi", latitude: 15.12, longitude: 108.8},
  {name: "Quy Nhơn", latitude: 13.776, longitude: 109.223}, {name: "Tuy Hòa", latitude: 13.088, longitude: 109.31},
  {name: "Nha Trang", latitude: 12.239, longitude: 109.196}, {name: "Phan Rang", latitude: 11.564, longitude: 108.99},
  {name: "Phan Thiết", latitude: 10.933, longitude: 108.102},
];

/** Origin, QL1 via-points strictly between the two ends (north→south or reverse), destination. */
export function withSpine(from: Geo, to: Geo): Geo[] {
  const span = Math.abs(from.latitude - to.latitude);
  if (span < 2) return [from, to];
  const [top, bottom] = from.latitude > to.latitude ? [from, to] : [to, from];
  const between = spine.filter(stop => stop.latitude < top.latitude - 0.3 && stop.latitude > bottom.latitude + 0.3
    && distanceKm(stop, from) > 25 && distanceKm(stop, to) > 25);
  return [from, ...(from.latitude > to.latitude ? between : [...between].reverse()), to];
}

export async function fetchRoute(from: Geo, to: Geo, preferHighway = true): Promise<RouteResult> {
  const points = preferHighway ? withSpine(from, to) : [from, to];
  const path = points.map(point => `${point.longitude},${point.latitude}`).join(";");
  let response: Response;
  try { response = await fetch(`https://router.project-osrm.org/route/v1/driving/${path}?overview=full&geometries=geojson&continue_straight=false`, {signal: AbortSignal.timeout(30000)}); }
  catch { throw new Error("Chưa kết nối được dịch vụ chỉ đường. Bạn kiểm tra mạng rồi thử lại nhé."); }
  const data = await response.json().catch(() => null) as {code?: string; routes?: {geometry: {coordinates: [number, number][]}; distance: number; duration: number}[]} | null;
  const route = data?.routes?.[0];
  if (!response.ok || data?.code !== "Ok" || !route) throw new Error("Không tìm được đường đi giữa hai điểm này. Bạn thử chọn điểm gần đường lớn hơn nhé.");
  return {from, to, coords: route.geometry.coordinates, distanceKm: route.distance / 1000, durationMin: route.duration / 60, viaSpine: points.length > 2};
}

export async function geocode(query: string): Promise<Geo[]> {
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=vn&limit=5&accept-language=vi&q=${encodeURIComponent(query)}`;
  let response: Response;
  try { response = await fetch(url, {signal: AbortSignal.timeout(15000)}); } catch { throw new Error("Chưa tìm được địa điểm. Bạn kiểm tra mạng rồi thử lại nhé."); }
  if (!response.ok) throw new Error("Dịch vụ tìm địa điểm đang bận. Bạn thử lại sau ít phút nhé.");
  const rows = await response.json() as {lat: string; lon: string; display_name: string}[];
  return rows.map(row => ({name: row.display_name.split(",").slice(0, 3).join(",").trim(), latitude: Number(row.lat), longitude: Number(row.lon)}));
}

/** Places within `radiusKm` of the polyline, ordered by distance travelled along it. */
export function alongRoute<T extends Coordinates>(coords: [number, number][], places: T[], radiusKm: number): RouteStop<T>[] {
  if (coords.length < 2) return [];
  const cum = [0];
  const local = (lat: number) => ({x: 111.32 * Math.cos(lat * Math.PI / 180), y: 110.57});
  for (let i = 1; i < coords.length; i++) {
    const scale = local((coords[i][1] + coords[i - 1][1]) / 2);
    cum.push(cum[i - 1] + Math.hypot((coords[i][0] - coords[i - 1][0]) * scale.x, (coords[i][1] - coords[i - 1][1]) * scale.y));
  }
  const margin = radiusKm / 100 + 0.02; // degrees, a cheap bounding-box prefilter per segment
  const stops: RouteStop<T>[] = [];
  for (const place of places) {
    let best = Infinity, bestKm = 0;
    for (let i = 1; i < coords.length; i++) {
      const [x1, y1] = coords[i - 1], [x2, y2] = coords[i];
      if (place.longitude < Math.min(x1, x2) - margin || place.longitude > Math.max(x1, x2) + margin
        || place.latitude < Math.min(y1, y2) - margin || place.latitude > Math.max(y1, y2) + margin) continue;
      const scale = local(place.latitude);
      const dx = (x2 - x1) * scale.x, dy = (y2 - y1) * scale.y, length2 = dx * dx + dy * dy;
      const px = (place.longitude - x1) * scale.x, py = (place.latitude - y1) * scale.y;
      const t = length2 ? Math.max(0, Math.min(1, (px * dx + py * dy) / length2)) : 0;
      const distance = Math.hypot(px - t * dx, py - t * dy);
      if (distance < best) { best = distance; bestKm = cum[i - 1] + t * Math.sqrt(length2); }
    }
    if (best <= radiusKm) stops.push({place, km: bestKm, offKm: best});
  }
  return stops.sort((a, b) => a.km - b.km);
}

export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60), rest = Math.round(minutes % 60);
  return hours ? `${hours} giờ${rest ? ` ${rest} phút` : ""}` : `${rest} phút`;
}
export const formatKm = (km: number) => `${km >= 100 ? Math.round(km).toLocaleString("vi-VN") : km.toFixed(1).replace(".", ",")} km`;
