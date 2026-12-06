import {useState, type FormEvent} from "react";
import {configured, type Session} from "./api";
import {cardNetworks} from "./domain";
import {outcomeLabels, type Review, type ReviewDraft} from "./review-domain";
import {submitReview} from "./review-api";

export function ReviewForm({placeId, session, onLogin, onSaved}: {
  placeId: string; session: Session | null; onLogin: () => void; onSaved: (review: Review) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session) {onLogin(); return;}
    const form = event.currentTarget;
    const data = new FormData(form);
    const draft: ReviewDraft = {outcome: String(data.get("outcome")) as ReviewDraft["outcome"],
      card_network: String(data.get("card_network")) as ReviewDraft["card_network"],
      surcharge: String(data.get("surcharge")) as ReviewDraft["surcharge"],
      visited_on: String(data.get("visited_on")), comment: String(data.get("comment") ?? "").trim()};
    setBusy(true); setError("");
    try {const review = await submitReview(placeId, draft, session); form.reset(); onSaved(review);}
    catch (error) {setError(error instanceof Error ? error.message : "Chưa gửi được review.");}
    finally {setBusy(false);}
  }
  return <form className="review-form" onSubmit={submit} aria-label="Review trải nghiệm thanh toán">
    <fieldset disabled={busy}>
      <fieldset className="outcome-options"><legend>Lần thanh toán này thế nào?</legend>{Object.entries(outcomeLabels).map(([value, label]) => <label key={value} className={`outcome-option outcome-${value}`}><input type="radio" name="outcome" value={value} required /><span>{label}</span></label>)}</fieldset>
      <label>Phương thức đã dùng<select name="card_network" required defaultValue=""><option value="" disabled>Chọn phương thức</option>{cardNetworks.map(card => <option key={card}>{card}</option>)}</select></label>
      <div className="form-row"><label>Ngày trải nghiệm<input name="visited_on" type="date" required defaultValue={new Date().toISOString().slice(0, 10)} max={new Date().toISOString().slice(0, 10)} /></label>
        <label>Có phụ phí?<select name="surcharge" defaultValue="unknown"><option value="unknown">Chưa rõ</option><option value="no">Không ghi nhận</option><option value="yes">Có</option></select></label></div>
      <label>Chia sẻ thêm (không bắt buộc)<textarea name="comment" rows={3} maxLength={500} placeholder="Ví dụ: Nhân viên hỗ trợ nhanh, cần thử lại máy POS một lần…" /></label>
      <p className="muted small">Chỉ kể trải nghiệm tại điểm bán. Không nhập số thẻ, CVV, PIN, OTP hay thông tin cá nhân. Review cần được duyệt trước khi công khai.</p>
      {!configured && <p className="notice">Form minh họa: chưa kết nối dữ liệu nên chưa thể gửi review thật.</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {session ? <button className="primary full" type="submit" disabled={!configured}>{busy ? "Đang gửi…" : "Gửi review để duyệt"}</button>
        : <button type="button" className="primary full" onClick={onLogin}>Đăng nhập để gửi review</button>}
    </fieldset>
  </form>;
}
