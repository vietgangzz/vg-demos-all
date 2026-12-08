import {useEffect, useRef, useState, type FormEvent, type ReactNode} from "react";
import {configured, savePlace, signIn, signUp, type Session} from "./api";
import {categories, type Category, type Place, type PlaceDraft} from "./domain";
import {provinces} from "./provinces";
import {PaymentFields, paymentDraft} from "./payment";
import neighborhoodArt from "./assets/brand/cardmap-scene.svg";
import markArt from "./assets/brand/cardmap-mark.svg";

export function Modal({title, onClose, busy = false, children}: {
  title: string; onClose: () => void; busy?: boolean; children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} onCancel={event => {event.preventDefault(); if (!busy) onClose();}} aria-labelledby="modal-title">
    <div className="modal-head"><h2 id="modal-title">{title}</h2><button className="icon-button" onClick={onClose} disabled={busy} aria-label="Đóng">×</button></div>
    {children}
  </dialog>;
}

const authIcons = {
  mail: "M4 6h16v12H4zM4 7l8 6 8-6",
  lock: "M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3",
  eye: "M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12ZM14.5 12a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0",
  eyeOff: "M3 3l18 18M10.6 6.1A9.6 9.6 0 0 1 12 6c6 0 9.5 6 9.5 6a16 16 0 0 1-3 3.6M6.6 7.7C4 9.4 2.5 12 2.5 12S6 18 12 18c1.5 0 2.8-.3 4-.9M9.9 10a2.5 2.5 0 0 0 3.6 3.5",
  star: "m12 3 2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.5 6.6 19.5l1.2-6L3.3 9.3l6.1-.7Z",
  shield: "M12 3 4.5 6v5.5c0 4.6 3.2 8.2 7.5 9.5 4.3-1.3 7.5-4.9 7.5-9.5V6ZM8.8 12l2.2 2.2 4.3-4.4",
  route: "M6 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM18 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM8 18h7a3.5 3.5 0 0 0 0-7H9a3.5 3.5 0 0 1 0-7h7",
} as const;
const AuthIcon = ({name}: {name: keyof typeof authIcons}) => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={authIcons[name]} /></svg>;

export function Login({onClose, onSession}: {onClose: () => void; onSession: (session: Session) => void}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [register, setRegister] = useState(false);
  const [message, setMessage] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  useEffect(() => { dialog.current?.showModal(); }, []);
  function switchMode(next: boolean) { setRegister(next); setError(""); setMessage(""); }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true); setError(""); setMessage("");
    try {
      const email = String(data.get("email")).trim();
      const password = String(data.get("password"));
      if (register) {
        await signUp(email, password); setRegister(false);
        setMessage("Đã gửi email xác nhận. Mở email (xem cả thư rác), bấm xác nhận rồi quay lại đăng nhập.");
      } else onSession(await signIn(email, password));
    }
    catch (error) { setError(error instanceof Error ? error.message : "Đăng nhập thất bại."); }
    finally { setBusy(false); }
  }
  return <dialog ref={dialog} className="auth-dialog" onCancel={event => {event.preventDefault(); if (!busy) onClose();}} aria-labelledby="auth-title">
    <aside className="auth-brand" aria-hidden="true">
      <div className="auth-logo"><img src={markArt} alt="" width="40" height="40" />CardMap<span>.</span></div>
      <p className="auth-headline">Biết nơi nhận thẻ.<br /><em>An tâm thanh toán.</em></p>
      <ul className="auth-perks">
        <li><i><AuthIcon name="star" /></i><span><b>Chấm điểm nơi bạn từng quẹt thẻ</b>Giúp người sau biết trước nơi nào nhận thẻ.</span></li>
        <li><i><AuthIcon name="shield" /></i><span><b>Lên cấp, trở thành người xác thực</b>Tích điểm từ review và bình chọn.</span></li>
        <li><i><AuthIcon name="route" /></i><span><b>Lập lộ trình đường dài</b>Biết trạm xăng nhận thẻ kế tiếp.</span></li>
      </ul>
      <img className="auth-scene" src={neighborhoodArt} alt="" width="720" height="440" decoding="async" />
    </aside>
    <div className="auth-main">
      <button type="button" className="auth-close" onClick={onClose} disabled={busy} aria-label="Đóng">×</button>
      <div className="auth-tabs" role="tablist" aria-label="Chọn cách vào CardMap">
        <button type="button" role="tab" aria-selected={!register} onClick={() => switchMode(false)}>Đăng nhập</button>
        <button type="button" role="tab" aria-selected={register} onClick={() => switchMode(true)}>Tạo tài khoản</button>
      </div>
      <h2 id="auth-title">{register ? "Tham gia cộng đồng" : "Chào mừng trở lại"}</h2>
      <p className="auth-sub">{register ? "Miễn phí. Chỉ cần email để chấm điểm và viết review." : "Đăng nhập để bình chọn, viết review và tích điểm."}</p>
      {!configured && <p className="notice">Bản minh họa chưa kết nối dữ liệu. Đăng nhập sẽ hoạt động sau khi kết nối.</p>}
      <form onSubmit={submit} noValidate={false}><fieldset disabled={busy || !configured}>
        <label className="auth-field"><span>Email</span>
          <span className="auth-input"><AuthIcon name="mail" /><input name="email" type="email" required autoComplete="username" autoFocus placeholder="ban@email.com" /></span></label>
        <label className="auth-field"><span>Mật khẩu</span>
          <span className="auth-input"><AuthIcon name="lock" /><input name="password" type={showPassword ? "text" : "password"} required minLength={register ? 10 : undefined} autoComplete={register ? "new-password" : "current-password"} placeholder={register ? "Ít nhất 10 ký tự" : "Mật khẩu của bạn"} />
            <button type="button" className="auth-eye" onClick={() => setShowPassword(value => !value)} aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"} aria-pressed={showPassword}><AuthIcon name={showPassword ? "eyeOff" : "eye"} /></button></span></label>
        {register && <p className="auth-hint">Bạn sẽ nhận email xác nhận trước khi gửi review.</p>}
        {message && <p className="auth-success" role="status">{message}</p>}
        {error && <p className="error" role="alert"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7.5v5M12 16h.01" /></svg><span>{error}</span></p>}
        <button className="primary full auth-submit" type="submit">{busy && <span className="spinner" aria-hidden="true" />}{busy ? "Đang xử lý…" : register ? "Tạo tài khoản" : "Đăng nhập"}</button>
      </fieldset></form>
      <p className="auth-foot"><AuthIcon name="shield" />CardMap không bao giờ hỏi số thẻ, CVV hay mã OTP của bạn.</p>
    </div>
  </dialog>;
}

export function PlaceForm({place, session, onClose, onSaved}: {
  place?: Place; session: Session; onClose: () => void; onSaved: (place: Place) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (Date.now() >= session.expires_at) { setError("Phiên đã hết hạn. Vui lòng đóng form và đăng nhập lại."); return; }
    const data = new FormData(event.currentTarget);
    const draft: PlaceDraft = {
      name: String(data.get("name")).trim(), city: String(data.get("city")).trim(),
      address: String(data.get("address")).trim(), description: String(data.get("description")).trim(),
      category: String(data.get("category")) as Category,
      latitude: Number(data.get("latitude")), longitude: Number(data.get("longitude")), published: data.get("published") === "on",
      ...paymentDraft(data),
    };
    setBusy(true); setError("");
    try { onSaved(await savePlace(draft, session.access_token, place?.id)); }
    catch (error) { setError(error instanceof Error ? error.message : "Chưa lưu được địa điểm."); }
    finally { setBusy(false); }
  }
  return <Modal title={place ? "Chỉnh sửa địa điểm" : "Thêm một điểm đến"} onClose={onClose} busy={busy}>
    <form onSubmit={submit}><fieldset disabled={busy}>
      <label>Tên địa điểm<input name="name" defaultValue={place?.name} required maxLength={120} autoFocus /></label>
      <div className="form-row"><label>Danh mục<select name="category" defaultValue={place?.category}>{categories.map(category => <option key={category}>{category}</option>)}</select></label>
        <label>Tỉnh / thành<select name="city" defaultValue={place?.city ?? ""} required><option value="" disabled>Chọn tỉnh / thành</option>{place?.city && !provinces.some(province => province.name === place.city) && <option>{place.city}</option>}{provinces.map(province => <option key={province.name} value={province.name}>{province.name}{province.former.length ? ` (gồm ${province.former.join(", ")})` : ""}</option>)}</select></label></div>
      <label>Địa chỉ<input name="address" defaultValue={place?.address} required maxLength={300} /></label>
      <label>Giới thiệu<textarea name="description" defaultValue={place?.description} required maxLength={2000} rows={4} /></label>
      <p className="muted small">Nhập tọa độ từ nguồn được phép sử dụng hoặc do điểm bán cung cấp. Vĩ độ trước, kinh độ sau.</p>
      <div className="form-row"><label>Vĩ độ<input name="latitude" type="number" step="any" min={-90} max={90} defaultValue={place?.latitude} required /></label>
        <label>Kinh độ<input name="longitude" type="number" step="any" min={-180} max={180} defaultValue={place?.longitude} required /></label></div>
      <PaymentFields place={place} />
      <label className="checkbox"><input name="published" type="checkbox" defaultChecked={place?.published ?? false} />Công khai địa điểm</label>
      <p className="muted small">Bỏ chọn để lưu bản nháp, chỉ quản trị viên nhìn thấy.</p>
      {error && <p className="error" role="alert"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7.5v5M12 16h.01" /></svg><span>{error}</span></p>}
      <button type="submit" className="primary full">{busy ? "Đang lưu…" : "Lưu địa điểm"}</button>
    </fieldset></form>
  </Modal>;
}
