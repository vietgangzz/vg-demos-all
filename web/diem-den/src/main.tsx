import {useEffect, useState} from "react";
import {createRoot} from "react-dom/client";
import {configured, listPlaces, myStats, signOut, type Session, type Stats} from "./api";
import {filterPlaces, type Coordinates, type Place} from "./domain";
import {demoPlaces} from "./demo";
import {Login, PlaceForm} from "./forms";
import {MapView} from "./map-view";
import {Sidebar} from "./sidebar";
import {FilterBar} from "./filterbar";
import {Icon} from "./icons";
import {LevelChip, LevelDialog} from "./rating";
import {RoutePanel} from "./route-panel";
import {HelpDialog} from "./help";
import {alongRoute, formatKm, type RouteResult} from "./routing";
import appIcon from "./assets/brand/cardmap-mark.svg";
import "./styles.css";

function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [places, setPlaces] = useState<Place[]>(configured ? [] : demoPlaces);
  const [loading, setLoading] = useState(configured);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [reload, setReload] = useState(0);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("Tất cả");
  const [city, setCity] = useState("Tất cả");
  const [card, setCard] = useState("Tất cả");
  const [readyOnly, setReadyOnly] = useState(false);
  const [origin, setOrigin] = useState<Coordinates>();
  const [radius, setRadius] = useState(5);
  const [locating, setLocating] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loginOpen, setLoginOpen] = useState(false);
  const [editing, setEditing] = useState<Place | "new" | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [levelOpen, setLevelOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [routeOpen, setRouteOpen] = useState(false);
  const [route, setRoute] = useState<RouteResult | null>(null);
  const [routeRadius, setRouteRadius] = useState(5);

  useEffect(() => {
    if (!configured) return;
    let cancelled = false;
    listPlaces(session?.access_token).then(rows => { if (!cancelled) setPlaces(rows); })
      .catch(error => { if (!cancelled) {setPlaces([]); setError(error.message);} })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [session, reload]);

  // Toasts confirm and get out of the way.
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(""), 4500);
    return () => clearTimeout(timer);
  }, [message]);

  // On phones the detail renders below the map: bring it into view when a place is picked.
  useEffect(() => {
    if (selectedId && matchMedia("(max-width: 700px)").matches) document.querySelector(".sidebar")?.scrollIntoView({behavior: "smooth", block: "start"});
  }, [selectedId]);

  useEffect(() => {
    if (!session) return;
    let live = true;
    myStats(session.access_token).then(value => { if (live) setStats(value); }).catch(() => {});
    return () => { live = false; };
  }, [session, reload]);

  useEffect(() => {
    if (!session) return;
    const timer = setTimeout(() => {
      setLoading(true); setError(""); setSession(null); setEditing(null); setPlaces(previous => previous.filter(place => place.published));
      setMessage("Phiên đã hết hạn. Vui lòng đăng nhập lại để tiếp tục đóng góp.");
    }, Math.max(0, session.expires_at - Date.now()));
    return () => clearTimeout(timer);
  }, [session]);

  const visible = filterPlaces(places, query, category, city, {card, readyOnly, origin, radius});
  const stops = route ? alongRoute(route.coords, visible, routeRadius) : null;
  const shown = stops ? stops.map(stop => stop.place) : visible;
  const stopMeta = stops ? Object.fromEntries(stops.map(stop => [stop.place.id, `Km ${formatKm(stop.km).replace(" km", "")} · cách tuyến ${stop.offKm < 0.1 ? "dưới 100 m" : formatKm(stop.offKm)}`])) : undefined;
  const selected = shown.find(place => place.id === selectedId);
  function clearFilters() {
    setQuery(""); setCategory("Tất cả"); setCity("Tất cả"); setCard("Tất cả"); setReadyOnly(false); setOrigin(undefined);
  }
  function locate() {
    if (!navigator.geolocation) {setMessage("Trình duyệt chưa hỗ trợ tìm vị trí. Bạn có thể lọc theo tỉnh / thành."); return;}
    setLocating(true);
    navigator.geolocation.getCurrentPosition(position => {
      setOrigin({latitude: position.coords.latitude, longitude: position.coords.longitude}); setLocating(false);
      setMessage("Đang lọc theo vị trí gần đúng. Vị trí chỉ dùng trong tab này, không gửi về máy chủ hoặc lưu hồ sơ.");
    }, () => {setLocating(false); setMessage("Chưa lấy được vị trí. Bạn có thể cho phép vị trí hoặc lọc theo tỉnh / thành.");}, {timeout: 10000, maximumAge: 60000});
  }
  async function logout() {
    const token = session?.access_token;
    setLoading(configured); setError(""); setSession(null); setEditing(null); setPlaces(previous => previous.filter(place => place.published));
    if (token) {
      try { await signOut(token); setMessage("Đã đăng xuất."); }
      catch { setMessage("Đã xóa phiên trên trình duyệt. Chưa thể thu hồi phiên trên máy chủ do lỗi kết nối."); }
    }
  }
  function saved(place: Place) {
    setPlaces(previous => [place, ...previous.filter(item => item.id !== place.id)]);
    setSelectedId(place.id); clearFilters(); setEditing(null); setReload(value => value + 1);
    setMessage(place.published ? "Đã lưu và công khai địa điểm." : "Đã lưu bản nháp. Chỉ quản trị viên nhìn thấy.");
  }
  return <div className="app-shell">
    <a className="skip-link" href="#results">Đến danh sách địa điểm</a>
    <header className="app-header">
      <a className="brand" href="#" aria-label="CardMap — Trang chủ"><img className="brand-app-icon" src={appIcon} alt="" width="36" height="36" />CardMap<span className="brand-period">.</span></a>
      <span className="header-description">Biết nơi nhận thẻ. An tâm thanh toán.</span>
      <div className="header-actions"><span className="poc-label">BẢN THỬ NGHIỆM</span><button className="help-button" onClick={() => setHelpOpen(true)} aria-label="Hướng dẫn"><span aria-hidden="true">?</span><em className="hb-label">Hướng dẫn</em></button>{session ? <>{stats && <LevelChip stats={stats} onOpen={() => setLevelOpen(true)} />}{session.isAdmin && <button className="primary" onClick={() => setEditing("new")}><Icon name="plus" />Thêm địa điểm</button>}<button onClick={logout}>Đăng xuất</button></>
        : <button onClick={() => setLoginOpen(true)}>Đăng nhập</button>}</div>
    </header>
    <div className="stage">
    <FilterBar query={query} city={city} card={card} category={category} readyOnly={readyOnly} radius={radius} hasOrigin={Boolean(origin)} locating={locating} routeOpen={routeOpen} onRoute={() => {if (routeOpen) setRoute(null); setRouteOpen(!routeOpen); setSelectedId(null);}} filtersOpen={filtersOpen} onFilters={() => setFiltersOpen(value => !value)}
      onQuery={value => {setQuery(value); setSelectedId(null);}} onCity={value => {setCity(value); setSelectedId(null);}}
      onCard={value => {setCard(value); setSelectedId(null);}} onCategory={value => {setCategory(value); setSelectedId(null);}}
      onReady={value => {setReadyOnly(value); setSelectedId(null);}} onRadius={setRadius} onLocate={origin ? () => setOrigin(undefined) : locate} />
    {message && <div className="app-notice" role="status">{message}<button className="icon-button" aria-label="Ẩn thông báo" onClick={() => setMessage("")}><Icon name="close" /></button></div>}
    <main className="map-workspace" id="results">
      <Sidebar places={shown} selected={selected} origin={origin} loading={loading} error={error} onSelect={setSelectedId} onBack={() => setSelectedId(null)} onClearFilters={clearFilters}
        onRetry={() => {setLoading(true); setError(""); setReload(value => value + 1);}} onEdit={session?.isAdmin && selected ? () => setEditing(selected) : undefined}
        session={session} onLogin={() => setLoginOpen(true)} stats={session ? stats : null} onHelp={() => setHelpOpen(true)} onChanged={message => {setReload(value => value + 1); if (message) setMessage(message);}}
        stopMeta={stopMeta} onHover={setHoveredId} routePanel={routeOpen ? <RoutePanel route={route} radius={routeRadius} onRadius={setRouteRadius} stops={stops ?? []} category={category} onCategory={value => {setCategory(value); setSelectedId(null);}} onSelect={setSelectedId}
          onResult={value => {setRoute(value); setSelectedId(null);}} onClose={() => {setRouteOpen(false); setRoute(null);}} /> : undefined} />
      <MapView places={loading || error ? [] : shown} selectedId={selected?.id ?? null} onSelect={setSelectedId} route={route?.coords ?? null} hoveredId={hoveredId} loading={loading} />
    </main>
    </div>
    {helpOpen && <HelpDialog onClose={() => setHelpOpen(false)} onLevels={session && stats ? () => setLevelOpen(true) : undefined} />}
    {levelOpen && stats && session && <LevelDialog stats={stats} isAdmin={session.isAdmin} onClose={() => setLevelOpen(false)} />}
    {loginOpen && <Login onClose={() => setLoginOpen(false)} onSession={session => {setLoading(true); setError(""); setSession(session); setLoginOpen(false); setMessage(session.isAdmin ? "Đã đăng nhập quản trị." : "Đã đăng nhập. Bạn có thể gửi review trải nghiệm thanh toán.");}} />}
    {editing && session?.isAdmin && <PlaceForm place={editing === "new" ? undefined : editing} session={session} onClose={() => setEditing(null)} onSaved={saved} />}
  </div>;
}

// Email confirmation may return an implicit-flow token in the fragment.
// This app asks users to sign in normally and never stores that returned token.
const authFragment = new URLSearchParams(location.hash.slice(1));
if (authFragment.has("access_token") || authFragment.has("refresh_token")) {
  history.replaceState(null, "", `${location.pathname}${location.search}`);
}
createRoot(document.getElementById("root")!).render(<App />);
