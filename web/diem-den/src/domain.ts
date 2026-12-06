import {isPartner} from "./partners";
export const categories = ["Xăng dầu", "Siêu thị", "Điện tử", "Điện máy", "Ẩm thực", "Dịch vụ"] as const;
// Payment methods a merchant can accept: card networks plus QR (VietQR / NAPAS 247). Name kept for DB compatibility.
export const cardNetworks = ["Visa", "Mastercard", "JCB", "UnionPay", "American Express", "NAPAS", "QR Code"] as const;
export const readinessLabels = ["Chưa xác định", "Không chấp nhận", "Hạn chế", "Có điều kiện", "Sẵn sàng", "Rất sẵn sàng"] as const;
export const verificationLabels = {unverified: "Chưa xác thực", chain_policy: "Theo chính sách chuỗi", merchant: "Điểm bán xác nhận", community: "Có trải nghiệm thực tế"} as const;
export type CardNetwork = typeof cardNetworks[number];
export type VerificationSource = keyof typeof verificationLabels;
export type Coordinates = {latitude: number; longitude: number};
export type Category = typeof categories[number];
export type PlaceDraft = {
  name: string; category: Category; city: string; address: string;
  description: string; latitude: number; longitude: number; published: boolean;
  chain: string; accepted_cards: CardNetwork[]; readiness: number;
  surcharge: "unknown" | "none_reported" | "reported";
  payment_conditions: string; verification_source: VerificationSource;
  source_note: string; source_url: string; last_verified_on: string | null;
  partner?: boolean;
};
export type VoteCounts = [number, number, number, number, number];
// votes / verifiers / base_readiness are merged in from the public aggregate views (see api.listPlaces).
export type Place = PlaceDraft & {id: string; created_at: string; votes?: VoteCounts; verifiers?: number; base_readiness?: number};
export const VERIFIED_AT = 5;

/** Star rating = the most-voted value (ties resolve to the lower, more cautious star). Falls back to the admin baseline. */
export function readinessSummary(place: Pick<Place, "votes" | "readiness" | "base_readiness"> & {partner?: boolean; chain?: string}): {stars: number; count: number; total: number; fromVotes: boolean; byAgreement: boolean} {
  const votes = place.votes ?? [0, 0, 0, 0, 0];
  const total = votes.reduce((sum, count) => sum + count, 0);
  if (!total) return isPartner(place) ? {stars: 5, count: 0, total: 0, fromVotes: false, byAgreement: true} : {stars: place.base_readiness ?? place.readiness, count: 0, total: 0, fromVotes: false, byAgreement: false};
  let best = 0;
  votes.forEach((count, index) => { if (count > votes[best]) best = index; });
  return {stars: best + 1, count: votes[best], total, fromVotes: true, byAgreement: false};
}

export type Trust = {tone: "gray" | "amber" | "green"; label: string; short: string; detail: string};
/** Gray = nobody verified, amber = 1–4 moderators, green = 5+ moderators or an agreed partner. */
export function trustLevel(place: Pick<Place, "verifiers"> & {partner?: boolean; chain?: string}): Trust {
  const count = place.verifiers ?? 0;
  if (isPartner(place)) return {tone: "green", label: "Đối tác xác thực", short: "Đối tác", detail: "Thông tin theo thỏa thuận với đối tác"};
  if (count >= VERIFIED_AT) return {tone: "green", label: "Đã xác thực", short: "Đã xác thực", detail: `${count} người kiểm duyệt xác thực`};
  if (count >= 1) return {tone: "amber", label: "Đang xác thực", short: `${count}/${VERIFIED_AT} xác thực`, detail: `${count}/${VERIFIED_AT} người kiểm duyệt đã xác thực`};
  return {tone: "gray", label: "Chưa xác thực", short: "Chưa xác thực", detail: "Chưa có người kiểm duyệt nào xác thực"};
}

export function validatePlace(place: PlaceDraft): string | null {
  if (!place.name.trim() || place.name.length > 120) return "Tên địa điểm cần từ 1 đến 120 ký tự.";
  if (!place.address.trim() || place.address.length > 300) return "Địa chỉ cần từ 1 đến 300 ký tự.";
  if (!place.city.trim() || place.city.length > 80) return "Tỉnh / thành cần từ 1 đến 80 ký tự.";
  if (!categories.includes(place.category)) return "Vui lòng chọn một danh mục hợp lệ.";
  if (!place.description.trim() || place.description.length > 2000) return "Mô tả cần từ 1 đến 2.000 ký tự.";
  if (!Number.isFinite(place.latitude) || Math.abs(place.latitude) > 90) return "Vĩ độ cần nằm trong khoảng -90 đến 90.";
  if (!Number.isFinite(place.longitude) || Math.abs(place.longitude) > 180) return "Kinh độ cần nằm trong khoảng -180 đến 180.";
  if (place.chain.length > 120 || place.payment_conditions.length > 1000 || place.source_note.length > 500) return "Thông tin chuỗi, điều kiện hoặc nguồn quá dài.";
  if (!Number.isInteger(place.readiness) || place.readiness < 0 || place.readiness > 5) return "Mức sẵn sàng cần từ 0 đến 5.";
  if (place.accepted_cards.some(card => !cardNetworks.includes(card))) return "Phương thức thanh toán không hợp lệ.";
  if (!Object.hasOwn(verificationLabels, place.verification_source)) return "Nguồn xác thực không hợp lệ.";
  if (!["unknown", "none_reported", "reported"].includes(place.surcharge)) return "Trạng thái phụ phí không hợp lệ.";
  if (place.source_url && !isHttpsUrl(place.source_url)) return "Liên kết nguồn cần là URL HTTPS hợp lệ, tối đa 1.000 ký tự.";
  if (place.last_verified_on && (!isValidDate(place.last_verified_on) || place.last_verified_on > new Date().toISOString().slice(0, 10))) return "Ngày xác thực không hợp lệ hoặc nằm trong tương lai.";
  if (place.verification_source === "unverified" && place.last_verified_on) return "Chưa xác thực thì không ghi ngày xác thực.";
  if (place.verification_source !== "unverified" && (!place.source_note.trim() || !place.last_verified_on)) return "Cần ghi nguồn/bằng chứng và ngày ghi nhận trước khi xác thực.";
  if (place.verification_source === "chain_policy" && !place.source_url) return "Cần liên kết chính sách chuỗi làm nguồn tham khảo.";
  return null;
}

function isValidDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value))
    && new Date(value).toISOString().slice(0, 10) === value;
}

export function isHttpsUrl(value: string): boolean {
  try { const url = new URL(value); return value.length <= 1000 && url.protocol === "https:" && !url.username && !url.password; }
  catch { return false; }
}

export function normalizeSearch(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();
}

export function filterPlaces(places: Place[], query: string, category: string, city: string,
  filters: {card?: string; readyOnly?: boolean; origin?: Coordinates; radius?: number} = {}): Place[] {
  const search = normalizeSearch(query.trim());
  return places.filter(place => (category === "Tất cả" || place.category === category)
    && (city === "Tất cả" || place.city === city)
    && (!filters.card || filters.card === "Tất cả" || place.accepted_cards.some(card => card === filters.card))
    && (!filters.readyOnly || place.readiness >= 4)
    && (!filters.origin || distanceKm(filters.origin, place) <= (filters.radius ?? 5))
    && normalizeSearch(`${place.name} ${place.chain} ${place.address} ${place.city} ${place.description}`).includes(search))
    .sort((a, b) => filters.origin ? distanceKm(filters.origin, a) - distanceKm(filters.origin, b) : 0);
}

export function distanceKm(from: Coordinates, to: Coordinates): number {
  const radians = (angle: number) => angle * Math.PI / 180;
  const deltaLat = radians(to.latitude - from.latitude);
  const deltaLng = radians(to.longitude - from.longitude);
  const haversine = Math.sin(deltaLat / 2) ** 2 + Math.cos(radians(from.latitude)) * Math.cos(radians(to.latitude)) * Math.sin(deltaLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(Math.max(0, 1 - haversine)));
}

export function verificationState(place: Place, today = new Date()): {label: string; stale: boolean} {
  const stale = Boolean(place.last_verified_on && today.getTime() - Date.parse(place.last_verified_on) > 90 * 86400000);
  return {label: verificationLabels[place.verification_source], stale};
}

export function mapsLink(place: Place): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${place.latitude},${place.longitude}`)}`;
}

