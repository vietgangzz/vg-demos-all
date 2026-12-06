/// <reference types="bun" />
// POC-only: 1 admin + 5 members (pre-confirmed) and sample reviews for moderation testing.
// Credentials go to ignored .env.test-accounts.local (0600); nothing is printed.
import {writeFile} from "node:fs/promises";

const project = await Bun.file("./supabase/project.json").json() as {project_ref: string; organization_id: string};
if (project.organization_id !== "fcqzezlqayvosotavlyq") throw new Error("Wrong organization; refusing to seed.");
const serviceKey = (await Bun.file("./.env.infrastructure.local").text()).match(/^SUPABASE_SERVICE_ROLE_KEY=(.+)$/m)?.[1];
if (!serviceKey) throw new Error("Missing local project administration key.");
if (await Bun.file("./.env.test-accounts.local").exists()) throw new Error("Test accounts already seeded; refusing to overwrite.");
const url = `https://${project.project_ref}.supabase.co`;

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${url}${path}`, {...init, signal: AbortSignal.timeout(20000), headers: {
    apikey: serviceKey!, Authorization: `Bearer ${serviceKey}`, "Content-Type": "application/json", ...init.headers}});
  if (!response.ok) throw new Error(`Seed failed: HTTP ${response.status} at ${path}.`);
  return response.status === 204 ? undefined as T : await response.json() as T;
}

if ((await api<unknown[]>("/rest/v1/admins?select=user_id")).length) throw new Error("An admin already exists; refusing to add another.");
const names = ["cardmap-admin", "tester1", "tester2", "tester3", "tester4", "tester5"];
const lines: string[] = [];
const ids: Record<string, string> = {};
for (const name of names) {
  const email = `${name}@example.com`;
  const password = Buffer.from(crypto.getRandomValues(new Uint8Array(18))).toString("base64url");
  const user = await api<{id: string}>("/auth/v1/admin/users", {method: "POST", body: JSON.stringify({email, password, email_confirm: true})});
  ids[name] = user.id; lines.push(`${name.toUpperCase().replace("-", "_")}_EMAIL=${email}`, `${name.toUpperCase().replace("-", "_")}_PASSWORD=${password}`);
}
await writeFile("./.env.test-accounts.local", `${lines.join("\n")}\nAPP_URL=http://127.0.0.1:4178\n`, {mode: 0o600, flag: "wx"});
await api("/rest/v1/admins", {method: "POST", body: JSON.stringify({user_id: ids["cardmap-admin"]})});

const places = await api<{id: string; name: string}[]>("/rest/v1/places?select=id,name&published=eq.true&order=name");
const pid = (needle: string) => places.find(place => place.name.startsWith(needle))!.id;
const day = (ago: number) => new Date(Date.now() - ago * 86400000).toISOString().slice(0, 10);
const r = (user: string, place: string, outcome: string, card_network: string, surcharge: string, ago: number, status: string, comment: string) =>
  ({author_id: ids[user], place_id: pid(place), outcome, card_network, surcharge, visited_on: day(ago), status, comment});
const reviews = [
  r("tester1", "Petrolimex", "success", "Visa", "no", 3, "approved", "Quẹt thẻ ở trụ bơm rất nhanh, có xuất hóa đơn ngay."),
  r("tester2", "Petrolimex", "success", "Mastercard", "no", 8, "approved", "Thanh toán tại quầy ổn, nhân viên hỗ trợ tốt."),
  r("tester3", "Petrolimex", "difficult", "JCB", "unknown", 15, "approved", "Máy báo lỗi lần đầu, thử lại lần hai mới được."),
  r("tester1", "WinMart", "success", "Visa", "no", 5, "approved", "Máy POS tại quầy tự chọn hoạt động bình thường."),
  r("tester4", "WinMart", "difficult", "JCB", "yes", 12, "approved", "Nhận JCB nhưng phải thanh toán ở quầy có nhân viên, quầy tự phục vụ không nhận."),
  r("tester5", "Thế Giới Di Động", "success", "UnionPay", "no", 6, "approved", "Mua điện thoại trả bằng thẻ, không phụ phí."),
  r("tester2", "Thế Giới Di Động", "success", "Visa", "no", 20, "approved", "Trả góp qua thẻ tín dụng làm nhanh."),
  r("tester3", "Điện Máy Xanh", "failed", "American Express", "unknown", 9, "approved", "Không nhận thẻ Amex, nhân viên cho biết chưa hỗ trợ."),
  r("tester5", "WinMart", "success", "NAPAS", "no", 1, "pending", "Quẹt thẻ nội địa được, đang chờ admin duyệt."),
  r("tester4", "Petrolimex", "failed", "Mastercard", "unknown", 2, "pending", "Hôm nay cây xăng báo máy POS bảo trì, không quẹt được."),
  r("tester1", "Điện Máy Xanh", "difficult", "Visa", "yes", 4, "pending", "Được nhận thẻ nhưng nhân viên báo thu thêm phụ phí nhỏ."),
  r("tester2", "Điện Máy Xanh", "success", "Mastercard", "no", 7, "rejected", "Bình luận quảng cáo không liên quan, đã bị từ chối."),
];
for (const review of reviews) await api("/rest/v1/reviews", {method: "POST", body: JSON.stringify(review)});
console.log(`Seeded ${names.length} accounts and ${reviews.length} reviews. Credentials in ignored .env.test-accounts.local (0600).`);
