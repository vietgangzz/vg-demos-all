// Member levels. Thresholds mirror public.level_of() in supabase/migrations/202612060001_community_trust.sql.
export type Level = {level: 1 | 2 | 3 | 4; name: string; min: number; perks: {text: string; live: boolean}[]};
export const levels: Level[] = [
  {level: 1, name: "Thành viên", min: 0, perks: [{text: "Bình chọn mức sẵn sàng (1–5 sao)", live: true}, {text: "Viết review trải nghiệm thanh toán", live: true}, {text: "Lập lộ trình và tìm điểm dừng", live: true}]},
  {level: 2, name: "Người đóng góp", min: 20, perks: [{text: "Huy hiệu Người đóng góp cạnh review", live: false}, {text: "Review được ưu tiên hiển thị", live: false}]},
  {level: 3, name: "Người xác thực", min: 80, perks: [{text: "Xác thực điểm chấp nhận thẻ (mod)", live: true}, {text: "Góp phần đưa điểm bán lên trạng thái xanh", live: true}]},
  {level: 4, name: "Điều phối viên", min: 250, perks: [{text: "Duyệt review của cộng đồng", live: false}, {text: "Đề xuất thêm điểm bán mới", live: false}]},
];
export const pointRules = [
  {text: "Review được admin duyệt", points: 10},
  {text: "Bình chọn mức sẵn sàng (mỗi điểm bán 1 lần)", points: 2},
  {text: "Xác thực một điểm bán (mod)", points: 5},
];

export function levelFor(points: number) {
  const current = [...levels].reverse().find(item => points >= item.min) ?? levels[0];
  const next = levels.find(item => item.min > points);
  return {current, next, progress: next ? (points - current.min) / (next.min - current.min) : 1, toNext: next ? next.min - points : 0};
}
