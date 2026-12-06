import {useEffect, useRef, useState, type FormEvent, type ReactNode} from "react";
import {configured, savePlace, signIn, signUp, type Session} from "./api";
import {categories, type Category, type Place, type PlaceDraft} from "./domain";
import {provinces} from "./provinces";
import {PaymentFields, paymentDraft} from "./payment";
import neighborhoodArt from "./assets/brand/cardmap-scene.svg";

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

export function Login({onClose, onSession}: {onClose: () => void; onSession: (session: Session) => void}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [register, setRegister] = useState(false);
  const [message, setMessage] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true); setError(""); setMessage("");
    try {
      const email = String(data.get("email")).trim();
      const password = String(data.get("password"));
      if (register) {
        await signUp(email, password); setRegister(false);
        setMessage("Nếu thông tin hợp lệ, hãy kiểm tra email xác nhận tài khoản rồi đăng nhập. Email có thể mất vài phút hoặc nằm trong thư rác.");
      } else onSession(await signIn(email, password));
    }
    catch (error) { setError(error instanceof Error ? error.message : "Đăng nhập thất bại."); }
    finally { setBusy(false); }
  }
  return <Modal title={register ? "Tham gia cộng đồng CardMap" : "Đăng nhập CardMap"} onClose={onClose} busy={busy}>
    <img className="login-brand-art" src={neighborhoodArt} alt="" width="1536" height="1024" decoding="async" />
    <p className="muted">Thành viên chia sẻ trải nghiệm thanh toán. Quản trị viên quản lý địa điểm và duyệt review.</p>
    {!configured && <p className="notice">Bản minh họa chưa kết nối Supabase. Tài khoản và review sẽ hoạt động sau khi kết nối dữ liệu.</p>}
    <form onSubmit={submit}><fieldset disabled={busy || !configured}>
      <label>Email<input name="email" type="email" required autoComplete="username" autoFocus /></label>
      <label>Mật khẩu<input name="password" type="password" required minLength={register ? 10 : undefined} autoComplete={register ? "new-password" : "current-password"} /></label>
      {register && <p className="muted small">Dùng ít nhất 10 ký tự. Bạn cần xác nhận email trước khi gửi review.</p>}
      {message && <p className="notice" role="status">{message}</p>}
      {error && <p className="error" role="alert"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7.5v5M12 16h.01" /></svg><span>{error}</span></p>}
      <button className="primary full" type="submit">{busy ? "Đang xử lý…" : register ? "Tạo tài khoản" : "Đăng nhập"}</button>
      <button type="button" className="auth-switch full" onClick={() => {setRegister(value => !value); setError(""); setMessage("");}}>{register ? "Đã có tài khoản? Đăng nhập" : "Chưa có tài khoản? Đăng ký"}</button>
    </fieldset></form>
  </Modal>;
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
