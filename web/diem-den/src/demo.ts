import type {Place} from "./domain";

// Fictional branch records; never automatically imported into Supabase.
const common = {city: "Nghệ An", description: "Chi nhánh và thông tin thanh toán giả lập để thử giao diện. Không dùng làm căn cứ thanh toán thực tế.", published: true, created_at: "2026-11-30", source_note: "", source_url: "", last_verified_on: null, verification_source: "unverified" as const};
export const demoPlaces: Place[] = [
  {...common, id: "sample-1", name: "Petrolimex · Chi nhánh minh họa A", category: "Xăng dầu", chain: "Petrolimex", address: "Vị trí minh họa · TP. Vinh", latitude: 18.679, longitude: 105.681, accepted_cards: ["Visa", "Mastercard"], readiness: 4, surcharge: "unknown", payment_conditions: "Chưa ghi nhận điều kiện thanh toán tại chi nhánh."},
  {...common, id: "sample-2", name: "WinMart · Chi nhánh minh họa B", category: "Siêu thị", chain: "WinMart", address: "Vị trí minh họa · TP. Vinh", latitude: 18.674, longitude: 105.69, accepted_cards: ["Visa", "Mastercard", "JCB"], readiness: 3, surcharge: "none_reported", payment_conditions: "Điều kiện giả lập: cần kiểm tra loại thẻ với nhân viên trước khi thanh toán."},
  {...common, id: "sample-3", name: "Thế Giới Di Động · Minh họa C", category: "Điện tử", chain: "Thế Giới Di Động", address: "Vị trí minh họa · TP. Vinh", latitude: 18.685, longitude: 105.685, accepted_cards: ["Visa", "Mastercard", "JCB", "UnionPay"], readiness: 5, surcharge: "none_reported", payment_conditions: "Thông tin giả lập. Chưa xác nhận chính sách thanh toán hoặc trả góp thực tế."},
  {...common, id: "sample-4", name: "Điện Máy Xanh · Minh họa D", category: "Điện máy", chain: "Điện Máy Xanh", address: "Vị trí minh họa · Cửa Lò", latitude: 18.802, longitude: 105.714, accepted_cards: [], readiness: 0, surcharge: "unknown", payment_conditions: "Chưa có thông tin về loại thẻ và điều kiện tại chi nhánh."},
];
