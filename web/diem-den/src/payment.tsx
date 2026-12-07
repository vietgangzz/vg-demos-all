import {useState} from "react";
import {CardChip} from "./network-marks";
import {cardNetworks, isHttpsUrl, readinessLabels, verificationLabels, verificationState, type Place, type PlaceDraft, type VerificationSource} from "./domain";

export function PaymentDetail({place}: {place: Place}) {
  const verification = verificationState(place);
  return <section className="payment-detail" aria-label="Thông tin thanh toán">
    <p className="verification pd-source">Nguồn ghi nhận ban đầu: {verification.label}</p>
    {verification.stale && <p className="stale">Thông tin đã hơn 90 ngày, cần kiểm tra lại trước khi đến.</p>}
    <div className="card-tags sr-only" aria-label="Phương thức thanh toán được ghi nhận">{place.accepted_cards.length ? place.accepted_cards.map(card => <CardChip key={card} name={card} />) : <span>Chưa rõ loại thẻ</span>}</div>
    <dl><div><dt>Phụ phí</dt><dd>{({unknown: "Chưa có thông tin", none_reported: "Chưa ghi nhận", reported: "Có ghi nhận — xem điều kiện"})[place.surcharge]}</dd></div>
      <div><dt>Ghi nhận gần nhất</dt><dd>{place.last_verified_on ? new Intl.DateTimeFormat("vi-VN", {timeZone: "UTC"}).format(new Date(place.last_verified_on)) : "Chưa xác thực"}</dd></div>
      {place.chain && <div><dt>Chuỗi</dt><dd>{place.chain}</dd></div>}</dl>
    <p className="conditions">{place.payment_conditions || "Chưa có thông tin về điều kiện thanh toán."}</p>
    {place.source_note && <p className="source-note"><strong>Nguồn ghi nhận:</strong> {place.source_note}</p>}
    {place.source_url && isHttpsUrl(place.source_url) && <a className="source-link" href={place.source_url} target="_blank" rel="noreferrer">Xem nguồn tham khảo</a>}
    {place.verification_source === "chain_policy" && <p className="notice">Chính sách của chuỗi chưa đảm bảo mọi chi nhánh chấp nhận mọi loại thẻ tại mọi thời điểm.</p>}
  </section>;
}

export function PaymentFields({place}: {place?: Place}) {
  const [source, setSource] = useState<VerificationSource>(place?.verification_source ?? "unverified");
  return <section className="payment-fields" aria-label="Thông tin chấp nhận thẻ">
    <h3>Hồ sơ thanh toán</h3>
    <label>Chuỗi cửa hàng (nếu có)<input name="chain" defaultValue={place?.chain} maxLength={120} /></label>
    <fieldset className="card-options"><legend>Phương thức thanh toán được ghi nhận</legend>{cardNetworks.map(card => <label className="checkbox" key={card}><input name="accepted_cards" value={card} type="checkbox" defaultChecked={place?.accepted_cards.includes(card)} />{card}</label>)}</fieldset>
    <label>Mức sẵn sàng ban đầu (dùng khi chưa có bình chọn)<select name="readiness" defaultValue={place?.base_readiness ?? place?.readiness ?? 0}>{readinessLabels.map((label, index) => <option key={label} value={index}>{index === 0 ? label : `${index}/5 · ${label}`}</option>)}</select></label>
    <label className="checkbox"><input name="partner" type="checkbox" defaultChecked={place?.partner} />Đối tác thỏa thuận (mặc định hiển thị xanh “Đối tác xác thực”)</label>
    <label>Phụ phí<select name="surcharge" defaultValue={place?.surcharge ?? "unknown"}><option value="unknown">Chưa có thông tin</option><option value="none_reported">Chưa ghi nhận phụ phí</option><option value="reported">Có ghi nhận phụ phí</option></select></label>
    <label>Điều kiện / lưu ý<textarea name="payment_conditions" defaultValue={place?.payment_conditions} maxLength={1000} rows={3} /></label>
    <label>Nguồn xác thực<select name="verification_source" value={source} onChange={event => setSource(event.target.value as VerificationSource)}>{Object.entries(verificationLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
    <label>Nguồn / bằng chứng ghi nhận<textarea name="source_note" defaultValue={place?.source_note} maxLength={500} required={source !== "unverified"} rows={2} /></label>
    <label>Liên kết nguồn HTTPS<input name="source_url" type="url" defaultValue={place?.source_url} maxLength={1000} required={source === "chain_policy"} /></label>
    {source !== "unverified" && <label>Ngày ghi nhận<input name="last_verified_on" type="date" defaultValue={place?.last_verified_on ?? ""} max={new Date().toISOString().slice(0, 10)} required /></label>}
    <p className="muted small">Chỉ ghi thông tin điểm bán. Không nhập số thẻ, CVV, OTP hoặc thông tin khách hàng vào mô tả và bằng chứng.</p>
  </section>;
}

export function paymentDraft(data: FormData): Pick<PlaceDraft, "partner" | "chain" | "accepted_cards" | "readiness" | "surcharge" | "payment_conditions" | "verification_source" | "source_note" | "source_url" | "last_verified_on"> {
  const source = String(data.get("verification_source")) as VerificationSource;
  return {partner: data.get("partner") === "on", chain: String(data.get("chain") ?? "").trim(), accepted_cards: data.getAll("accepted_cards") as PlaceDraft["accepted_cards"],
    readiness: Number(data.get("readiness")), surcharge: String(data.get("surcharge")) as PlaceDraft["surcharge"],
    payment_conditions: String(data.get("payment_conditions") ?? "").trim(), verification_source: source,
    source_note: String(data.get("source_note") ?? "").trim(), source_url: String(data.get("source_url") ?? "").trim(),
    last_verified_on: source === "unverified" ? null : String(data.get("last_verified_on") ?? "") || null};
}
