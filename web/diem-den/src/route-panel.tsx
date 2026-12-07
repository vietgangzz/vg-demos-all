import {useState} from "react";
import {fetchRoute, formatDuration, formatKm, geocode, type Geo, type RouteResult, type RouteStop} from "./routing";
import {categories, type Place} from "./domain";
import {VenueIcon} from "./venue-icons";
import {Icon} from "./icons";

const presetFrom: Geo = {name: "Thái Hòa, Nghệ An", latitude: 19.3226, longitude: 105.4561};
const presetTo: Geo = {name: "Vũng Tàu", latitude: 10.346, longitude: 107.0843};

function GeoField({label, value, onChange}: {label: string; value: Geo | null; onChange: (geo: Geo | null) => void}) {
  const [text, setText] = useState(value?.name ?? "");
  const [options, setOptions] = useState<Geo[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [shownValue, setShownValue] = useState(value);
  if (value !== shownValue) { setShownValue(value); setText(value?.name ?? ""); setOptions([]); }
  async function search() {
    if (text.trim().length < 2) return;
    setBusy(true); setError(""); setOptions([]);
    try {
      const found = await geocode(text.trim());
      if (!found.length) setError("Chưa tìm thấy. Thử thêm tên tỉnh, ví dụ “Vũng Tàu, Hồ Chí Minh”.");
      setOptions(found);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Chưa tìm được."); }
    finally { setBusy(false); }
  }
  return <div className="geo-field"><label><span>{label}</span>
    <div className="geo-input"><input value={text} placeholder="Gõ tên nơi, rồi nhấn Enter" onChange={event => {setText(event.target.value); onChange(null);}} onKeyDown={event => {if (event.key === "Enter") {event.preventDefault(); search();}}} />
      <button type="button" onClick={search} disabled={busy || text.trim().length < 2} aria-label={`Tìm ${label}`}><Icon name="search" /></button></div></label>
    {value && <p className="geo-ok">✓ {value.name}</p>}
    {error && <p className="error" role="alert"><span>{error}</span></p>}
    {options.length > 0 && <ul className="geo-options" role="listbox" aria-label={`Kết quả cho ${label}`}>{options.map(option => <li key={`${option.latitude},${option.longitude}`}><button type="button" role="option" aria-selected="false" onClick={() => {onChange(option); setOptions([]);}}>{option.name}</button></li>)}</ul>}
  </div>;
}

function RouteBar({route, stops, onSelect}: {route: RouteResult; stops: RouteStop<Place>[]; onSelect: (id: string) => void}) {
  return <div className="rp-bar"><div className="rp-bar-head"><span>A · {route.from.name.split(",")[0]}</span><span>{route.to.name.split(",")[0]} · B</span></div>
    <div className="rp-track" role="list" aria-label="Vị trí các điểm dừng dọc đường">{stops.map(stop => <button key={stop.place.id} type="button" role="listitem" className={`rp-dot level-${stop.place.readiness}`} style={{left: `${Math.min(100, stop.km / route.distanceKm * 100)}%`}}
      onClick={() => onSelect(stop.place.id)} title={`${stop.place.name.split(" · ")[0]} · km ${Math.round(stop.km)}`} aria-label={`${stop.place.name}, km ${Math.round(stop.km)}`} />)}</div>
    <div className="rp-bar-foot"><span>0 km</span><span>{formatKm(route.distanceKm)}</span></div></div>;
}

export function RoutePanel({route, radius, onRadius, onResult, onClose, stops, category, onCategory, onSelect}: {
  route: RouteResult | null; radius: number; onRadius: (value: number) => void;
  onResult: (route: RouteResult | null) => void; onClose: () => void; stops: RouteStop<Place>[];
  category: string; onCategory: (value: string) => void; onSelect: (id: string) => void;
}) {
  const stopCount = stops.length;
  const [from, setFrom] = useState<Geo | null>(route?.from ?? null);
  const [to, setTo] = useState<Geo | null>(route?.to ?? null);
  const [highway, setHighway] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function go(start = from, end = to) {
    if (!start || !end) { setError("Hãy chọn đủ điểm đi và điểm đến từ danh sách gợi ý."); return; }
    setBusy(true); setError("");
    try { onResult(await fetchRoute(start, end, highway)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Chưa lập được lộ trình."); }
    finally { setBusy(false); }
  }
  return <section className="route-panel" aria-label="Lập lộ trình">
    <div className="rp-head"><div><p className="eyebrow">Lộ trình</p><h2>Điểm dừng dọc đường</h2></div><button type="button" className="icon-button" onClick={onClose} aria-label="Đóng lộ trình">×</button></div>
    {route && <div className="rp-summary"><div><b>{formatKm(route.distanceKm)}</b><small>quãng đường</small></div><div><b>{formatDuration(route.durationMin)}</b><small>ước tính lái xe</small></div><div><b>{stopCount}</b><small>nơi nhận thẻ trong {radius} km</small></div>
      <button type="button" onClick={() => onResult(null)}>Xóa lộ trình</button></div>}
    {route && <RouteBar route={route} stops={stops} onSelect={onSelect} />}
    {route && <div className="rp-cats" role="group" aria-label="Chỉ hiện ngành hàng"><span>Chỉ hiện:</span>{["Tất cả", ...categories.filter(name => name !== "Điện tử" && name !== "Điện máy")].map(name => <button key={name} type="button" aria-pressed={category === name} onClick={() => onCategory(name)}>{name !== "Tất cả" && <VenueIcon category={name as typeof categories[number]} />}{name === "Xăng dầu" ? "Trạm xăng" : name}</button>)}</div>}
    <fieldset className="rp-radius"><legend>Tìm nơi nhận thẻ cách đường tối đa</legend>{[1, 3, 5, 10].map(value => <button key={value} type="button" aria-pressed={radius === value} onClick={() => onRadius(value)}>{value} km</button>)}</fieldset>
    <details className="rp-form" open={!route} key={route ? "has-route" : "no-route"}>
      <summary>{route ? `${route.from.name.split(",")[0]} → ${route.to.name.split(",")[0]} · sửa lộ trình` : "Nhập lộ trình"}</summary>
    <p className="muted small">Chọn đường đi, CardMap sẽ liệt kê điểm nhận thẻ nằm trong bán kính quanh tuyến và cho biết ở km thứ mấy, để bạn không chạy lố điểm cần dừng.</p>
    <button type="button" className="rp-preset" onClick={() => {setFrom(presetFrom); setTo(presetTo); go(presetFrom, presetTo);}}>Thử nhanh: Thái Hòa → Vũng Tàu</button>
    <GeoField label="① Điểm đi" value={from} onChange={setFrom} />
    <button type="button" className="rp-swap" onClick={() => {setFrom(to); setTo(from);}} aria-label="Đổi chiều">⇅ Đổi chiều</button>
    <GeoField label="② Điểm đến" value={to} onChange={setTo} />
    <label className="checkbox rp-highway"><input type="checkbox" checked={highway} onChange={event => setHighway(event.target.checked)} />Ưu tiên quốc lộ 1 cho chặng Bắc – Nam (tránh cắt qua Lào / Campuchia)</label>
    <button type="button" className="primary full" disabled={busy || !from || !to} onClick={() => go()}>{busy ? "Đang tính lộ trình…" : "Xem điểm dừng trên đường"}</button>
    {error && <p className="error" role="alert"><span>{error}</span></p>}
    </details>
  </section>;
}
