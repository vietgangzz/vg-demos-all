/// <reference types="bun" />
// Builds the 1200x630 social-share image (Facebook, Zalo, iMessage, Slack need PNG/JPG, not SVG).
// Output: design/brand/og-image.svg (source) + public/og-image.png. Requires `rsvg-convert` (brew install librsvg).
import {renderToStaticMarkup} from "react-dom/server";
import {createElement} from "react";
import {NetworkMark} from "../src/network-marks";
import {cardNetworks} from "../src/domain";

const inner = (path: string) => Bun.file(path).text().then(text => text.replace(/^<svg[^>]*>/, "").replace(/<\/svg>\s*$/, ""));
const mark = await inner("./src/assets/brand/cardmap-mark.svg");
const scene = await inner("./src/assets/brand/cardmap-scene.svg");
const font = "font-family=\"Helvetica Neue, Helvetica, Arial, sans-serif\"";
const pills = cardNetworks.map((name, index) => `<g transform="translate(${72 + index * 78} 530)"><rect width="68" height="54" rx="14" fill="#fff"/><g transform="translate(13 15) scale(1.5)">${renderToStaticMarkup(createElement(NetworkMark, {name})).replace(/^<svg[^>]*>/, "").replace(/<\/svg>$/, "")}</g></g>`).join("");

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0A8A63"/><stop offset="1" stop-color="#055A41"/></linearGradient>
<clipPath id="logo"><rect width="92" height="92" rx="24"/></clipPath><clipPath id="card"><rect width="468" height="286" rx="28"/></clipPath></defs>
<rect width="1200" height="630" fill="url(#bg)"/>
<circle cx="1120" cy="60" r="300" fill="#fff" opacity=".06"/><circle cx="980" cy="640" r="220" fill="#fff" opacity=".05"/>
<g transform="translate(72 64)"><g clip-path="url(#logo)"><svg width="92" height="92" viewBox="0 0 1024 1024">${mark}</svg></g>
<text x="116" y="66" ${font} font-size="58" font-weight="800" fill="#fff" letter-spacing="-2.5">CardMap<tspan fill="#F08060">.</tspan></text></g>
<text x="72" y="272" ${font} font-size="62" font-weight="800" fill="#fff" letter-spacing="-2">Biết nơi nhận thẻ.</text>
<text x="72" y="344" ${font} font-size="62" font-weight="800" fill="#F5C77C" letter-spacing="-2">An tâm thanh toán.</text>
<text x="72" y="416" ${font} font-size="27" fill="#fff" opacity=".92">Tra cứu điểm chấp nhận thẻ</text>
<text x="72" y="452" ${font} font-size="27" fill="#fff" opacity=".92">tín dụng trên bản đồ, kèm review</text>
<text x="72" y="488" ${font} font-size="27" fill="#fff" opacity=".92">thực tế từ cộng đồng.</text>
${pills}
<g transform="translate(660 150)"><rect x="-10" y="-10" width="488" height="306" rx="36" fill="#fff" opacity=".16"/><g clip-path="url(#card)"><svg width="468" height="286" viewBox="0 0 720 440" fill="none" preserveAspectRatio="xMidYMid slice">${scene}</svg></g></g>
</svg>`;
await Bun.write("./design/brand/og-image.svg", svg);
const run = Bun.spawnSync(["rsvg-convert", "-w", "1200", "-h", "630", "design/brand/og-image.svg", "-o", "public/og-image.png"]);
if (run.exitCode !== 0) throw new Error(`rsvg-convert failed: ${run.stderr.toString()}`);
console.log("Wrote design/brand/og-image.svg and public/og-image.png");
