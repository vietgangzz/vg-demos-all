/// <reference types="bun" />
// Generates design/design-system.html from the real tokens and components, so the guide cannot drift.
import {renderToStaticMarkup} from "react-dom/server";
import {createElement} from "react";
import {CardChip} from "../src/network-marks";
import {venueIcons} from "../src/venue-icons";
import {cardNetworks} from "../src/domain";

const tokens = await Bun.file("./src/tokens.css").text();
const vars = [...tokens.matchAll(/--([\w-]+):\s*([^;]+);/g)].map(match => ({name: match[1], value: match[2].trim()}));
const colors = vars.filter(token => /^#/.test(token.value));
const groups: [string, RegExp][] = [
  ["Brand · Jade", /^jade-/], ["Accent", /^(coral|apricot)-/], ["Chrome & neutrals", /^(night|ink|line|surface|canvas|sunken)/],
  ["Status · Ready", /^ok-/], ["Status · Conditional", /^warn-/], ["Status · Limited", /^bad-/], ["Status · Unknown", /^none-/], ["Info", /^info-/],
];
const swatch = (token: {name: string; value: string}) => `<div class="sw"><i style="background:${token.value}"></i><b>--${token.name}</b><code>${token.value}</code></div>`;
const colorHtml = groups.map(([title, test]) => `<h3>${title}</h3><div class="swatches">${colors.filter(token => test.test(token.name)).map(swatch).join("")}</div>`).join("");

const levels = ["Chưa xác định", "Không chấp nhận", "Hạn chế", "Có điều kiện", "Sẵn sàng", "Rất sẵn sàng"];
const readiness = levels.map((label, index) => `<span class="readiness level-${index}">${label}</span>`).join("");
const chips = cardNetworks.map(name => renderToStaticMarkup(createElement(CardChip, {name}))).join("");
const compactChips = `<div class="card-tags compact">${chips}</div>`;
const categoryEntries = Object.entries(venueIcons);
const venueBadges = categoryEntries.map(([name, icon]) => `<div class="venue"><span class="venue-badge" style="background:${icon.background}"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="${icon.color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${icon.path}"/></svg></span><small>${name}</small></div>`).join("");
const categoryPills = ["Tất cả", ...categoryEntries.map(([name]) => name)].map((name, index) => {
  const icon = venueIcons[name as keyof typeof venueIcons];
  const glyph = icon ? `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="${icon.color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${icon.path}"/></svg>` : "";
  return `<button aria-pressed="${index === 0}">${glyph}${name}</button>`;
}).join("");

const pin = (category: keyof typeof venueIcons, level: number, active = false, label = "") => {
  const icon = venueIcons[category];
  return `<span class="demo-pin"><span class="map-pin level-${level}${active ? " active" : ""}"><svg viewBox="0 0 40 52" width="40" height="52"><path class="pin-body" d="M20 50.5C20 50.5 3.5 33.5 3.5 19.5a16.5 16.5 0 0 1 33 0C36.5 33.5 20 50.5 20 50.5Z"/><circle cx="20" cy="19.5" r="11.5" fill="#fff"/><svg x="12.5" y="12" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="${icon.color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="${icon.path}"/></svg></svg>${label ? `<span class="pin-label">${label}</span>` : ""}</span></span>`;
};
const pins = `
  <div class="pinrow">${pin("Xăng dầu", 5)}${pin("Siêu thị", 3)}${pin("Điện tử", 1)}${pin("Điện máy", 0)}<span class="demo-pin"><span class="map-cluster-badge">3</span></span><span class="demo-pin"><span class="map-cluster-badge active">5</span></span></div>
  <div class="pinrow" style="gap:10rem">${pin("Ẩm thực", 4, false, "Phở 24")}${pin("Xăng dầu", 5, true, "Petrolimex")}</div>`;

const css = await Bun.file("./src/styles.css").text();
const html = `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>CardMap Design System</title>
<link rel="icon" href="../src/assets/brand/cardmap-mark.svg"><link rel="stylesheet" href="../src/styles.css">
<style>
body{background:var(--canvas)}.ds{display:grid;grid-template-columns:220px minmax(0,1fr);min-height:100vh}
.ds nav{position:sticky;top:0;height:100vh;background:var(--night);color:#fff;padding:var(--s-6) var(--s-5);display:flex;flex-direction:column;gap:.2rem;overflow:auto}
.ds nav .brand{margin-bottom:var(--s-5)}.ds nav a{color:#B7D0C5;text-decoration:none;font-size:var(--text-sm);font-weight:600;padding:.4rem .6rem;border-radius:var(--r-sm)}.ds nav a:hover{background:#ffffff1a;color:#fff}
.ds main{padding:var(--s-8) clamp(1rem,4vw,3.5rem) 6rem;max-width:1100px}
section{margin-top:3.5rem;scroll-margin-top:1rem}section>h2{font-size:1.6rem;letter-spacing:-.03em;margin-bottom:.4rem}section>p.lead{color:var(--ink-500);margin-bottom:1.4rem;max-width:62ch}
h3{font-size:var(--text-sm);text-transform:uppercase;letter-spacing:.08em;color:var(--ink-500);margin:1.6rem 0 .7rem}
.card{background:#fff;border:1px solid var(--line-strong);border-radius:var(--r-md);padding:var(--s-5)}
.swatches{display:grid;grid-template-columns:repeat(auto-fill,minmax(132px,1fr));gap:.7rem}.sw{background:#fff;border:1px solid var(--line);border-radius:var(--r-md);padding:.5rem;display:flex;flex-direction:column;gap:.15rem;font-size:.7rem}.sw i{height:48px;border-radius:8px;border:1px solid #0001}.sw b{font-weight:700;margin-top:.3rem}.sw code{color:var(--ink-500)}
.row{display:flex;flex-wrap:wrap;gap:.7rem;align-items:center}.grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:1rem}
.type div{display:flex;align-items:baseline;gap:1rem;padding:.5rem 0;border-bottom:1px solid var(--line)}.type small{width:90px;color:var(--ink-500);flex-shrink:0}
.shapes{display:flex;gap:1rem;flex-wrap:wrap}.shapes div{width:110px;height:76px;background:#fff;border:1px solid var(--line-strong);display:grid;place-items:center;font-size:.7rem;font-weight:700}
.venue{display:flex;flex-direction:column;align-items:center;gap:.3rem;width:84px}.venue small{font-size:.7rem;font-weight:600}
.pinrow{display:flex;gap:3.2rem;flex-wrap:wrap;align-items:flex-end;padding:1.5rem 1rem 1rem;background:#e9eeea;border-radius:var(--r-md);margin-bottom:1rem}.demo-pin{display:inline-flex}.demo-pin .map-pin{margin:0}
.demo-pin .map-pin.active{transform:scale(1.32)}.dialogbox{max-width:420px}
.art{display:grid;grid-template-columns:140px 1fr;gap:1.2rem;align-items:center}.art img{width:140px;height:140px;border-radius:30px;box-shadow:var(--shadow-2)}.scene{width:100%;border-radius:var(--r-md)}
.rules li{margin:.4rem 0}.rules{padding-left:1.1rem;color:var(--ink-700)}
@media(max-width:800px){.ds{grid-template-columns:1fr}.ds nav{position:static;height:auto;flex-direction:row;flex-wrap:wrap}.art{grid-template-columns:1fr}}
</style></head><body><div class="ds">
<nav><a class="brand" href="#"><img class="brand-app-icon" src="../src/assets/brand/cardmap-mark.svg" alt="">CardMap<span class="brand-period">.</span></a>
<a href="#principles">Nguyên tắc</a><a href="#color">Màu sắc</a><a href="#type">Chữ</a><a href="#shape">Khoảng cách · Hình · Bóng</a><a href="#controls">Nút &amp; ô nhập</a><a href="#status">Trạng thái &amp; thẻ</a><a href="#venues">Ngành hàng</a><a href="#markers">Ghim bản đồ</a><a href="#reviews">Review</a><a href="#brand">Logo &amp; artwork</a></nav>
<main>
<h1 style="font-size:2.4rem;letter-spacing:-.04em">CardMap Design System</h1><p class="muted" style="margin-top:.4rem">Trang này được sinh từ <code>src/tokens.css</code> và component thật (<code>bun scripts/build-design-system.ts</code>). Token là nguồn duy nhất.</p>

<section id="principles"><h2>Nguyên tắc</h2><ul class="rules"><li><b>Bản đồ là nhân vật chính.</b> Giao diện mỏng, nổi trên bản đồ toàn màn hình.</li><li><b>Xanh là tín hiệu, không phải hình nền.</b> Chrome gần đen và xám trung tính; xanh chỉ cho hành động chính và "sẵn sàng".</li><li><b>Tin cậy rõ ràng.</b> Mức sẵn sàng và mức xác thực là hai tín hiệu riêng. Trạng thái luôn có chấm hoặc nhãn, không chỉ dựa vào màu.</li><li><b>Tương phản cao.</b> Chữ chính ≥ 7:1; mục đang chọn tô đặc màu đen, không dùng nền nhạt.</li></ul></section>

<section id="color"><h2>Màu sắc</h2><p class="lead">Mỗi vai trò một họ màu. Trạng thái dùng màu đặc bão hòa kèm chấm để quét nhanh.</p>${colorHtml}</section>

<section id="type"><h2>Chữ · Be Vietnam Pro</h2><div class="card type">
<div><small>xl · 22/700</small><span style="font-size:1.375rem;font-weight:700">Thẻ của bạn, dùng ở đâu?</span></div>
<div><small>lg · 18/700</small><span style="font-size:1.125rem;font-weight:700">Hồ sơ điểm bán</span></div>
<div><small>md · 15/600</small><span style="font-size:.9375rem;font-weight:600">Petrolimex · Chi nhánh minh họa A</span></div>
<div><small>sm · 13/500</small><span style="font-size:.8125rem">Mức sẵn sàng và mức xác thực là hai thông tin độc lập.</span></div>
<div><small>xs · 11/700 caps</small><span class="eyebrow" style="margin:0">Tra cứu điểm chấp nhận thẻ</span></div></div></section>

<section id="shape"><h2>Khoảng cách · Bo góc · Đổ bóng</h2><p class="lead">Lưới 4px (<code>--s-1…--s-8</code>). Bo góc sm 8 · md 12 · lg 16 · pill. Ba mức bóng.</p>
<div class="shapes"><div style="border-radius:var(--r-sm)">r-sm 8</div><div style="border-radius:var(--r-md)">r-md 12</div><div style="border-radius:var(--r-lg)">r-lg 16</div><div style="border-radius:999px">pill</div><div style="box-shadow:var(--shadow-1)">shadow-1</div><div style="box-shadow:var(--shadow-2)">shadow-2</div><div style="box-shadow:var(--shadow-3)">shadow-3</div></div></section>

<section id="controls"><h2>Nút &amp; ô nhập</h2><div class="card"><div class="row"><button class="primary">Chỉ đường</button><button>Mặc định</button><button disabled>Vô hiệu</button><button class="reviews-heading-demo" style="background:var(--night);color:#fff;border-color:var(--night)">Viết review</button></div>
<h3>Ô nhập</h3><div class="grid2"><label class="search"><input placeholder="Tên cửa hàng, chuỗi hoặc địa chỉ…"></label><select><option>Tất cả phương thức</option></select></div>
<h3>Chip danh mục</h3><div class="categories" style="flex-wrap:wrap">${categoryPills}</div></div></section>

<section id="status"><h2>Trạng thái &amp; phương thức thanh toán</h2><div class="card"><h3>Mức sẵn sàng (0–5)</h3><div class="row">${readiness}</div>
<h3>Phương thức · glyph đơn giản hóa theo màu nhận diện</h3><div class="card-tags">${chips}</div><h3>Dạng gọn trong danh sách</h3>${compactChips}</div></section>

<section id="venues"><h2>Ngành hàng</h2><div class="card row" style="gap:1.2rem">${venueBadges}</div></section>

<section id="markers"><h2>Ghim bản đồ</h2><p class="lead">Thân ghim = mức sẵn sàng. Đĩa trắng + icon = ngành hàng. Ghim chọn: to hơn, viền đen, nhãn đen. Cụm: tròn đen, số đếm.</p>${pins}</section>

<section id="reviews"><h2>Review</h2><div class="grid2"><div class="card"><div class="review-summary"><span><b>8</b>Thành công</span><span><b>2</b>Có khó khăn</span><span><b>1</b>Không được</span></div>
<form class="review-form" style="margin-top:1rem"><fieldset class="outcome-options"><legend>Lần thanh toán này thế nào?</legend>
<label class="outcome-option outcome-success"><input type="radio" name="o" checked><span>Thanh toán thành công</span></label><label class="outcome-option outcome-difficult"><input type="radio" name="o"><span>Thanh toán được, có khó khăn</span></label><label class="outcome-option outcome-failed"><input type="radio" name="o"><span>Không thanh toán được</span></label></fieldset></form></div>
<div class="card"><article class="review-card"><div class="review-meta"><span>Thành viên cộng đồng</span><span>4/12/2026</span></div><strong class="review-outcome outcome-success">Thanh toán thành công</strong><p class="small">NAPAS · Phụ phí: không ghi nhận</p><p class="review-comment">Quẹt thẻ nội địa được.</p><span class="review-state state-pending">Chờ duyệt · chưa công khai</span><div class="moderation-actions"><button>Duyệt công khai</button><button>Từ chối</button></div></article>
<article class="review-card"><strong class="review-outcome outcome-failed">Không thanh toán được</strong><p class="review-comment">Không nhận thẻ Amex.</p><span class="review-state state-rejected">Không được công khai</span></article>
<p class="notice">Thông báo thông tin</p><p class="stale">Thông tin đã hơn 90 ngày, cần kiểm tra lại.</p></div></div></section>

<section id="brand"><h2>Logo &amp; artwork</h2><div class="card"><div class="art"><img src="../src/assets/brand/cardmap-mark.svg" alt=""><p class="muted">Ghim bản đồ có khe thẻ thanh toán: vạch trắng + chip coral. Dùng làm logo duy nhất. SVG 1.1 KB, đọc được ở 24px.</p></div><h3>Cảnh minh họa</h3><img class="scene" src="../src/assets/brand/cardmap-scene.svg" alt="" style="max-width:640px"></div></section>
</main></div></body></html>`;
await Bun.write("./design/design-system.html", html);
console.log(`Wrote design/design-system.html (${css.length > 0 ? "uses src/styles.css" : ""})`);
