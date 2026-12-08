import {distanceKm, mapsLink, type Coordinates, type Place} from "./domain";
import {RatingLine, ReadinessBlock, TrustBlock, TrustChip} from "./rating";
import type {ReactNode} from "react";
import {PaymentDetail} from "./payment";
import {Icon} from "./icons";
import {VenueIcon, venueIcons} from "./venue-icons";
import {CardChip, MethodMarks} from "./network-marks";
import {Reviews} from "./reviews";
import type {Session, Stats} from "./api";
import neighborhoodArt from "./assets/brand/cardmap-scene.svg";

export function Sidebar({places, selected, origin, loading, error, onSelect, onBack, onRetry, onClearFilters, onEdit, session, onLogin, stats, onChanged, onHelp, routePanel, stopMeta, onHover}: {
  places: Place[]; selected?: Place; origin?: Coordinates; loading: boolean; error: string;
  onSelect: (id: string) => void; onBack: () => void; onRetry: () => void;
  onClearFilters: () => void; onEdit?: () => void;
  session: Session | null; onLogin: () => void; stats: Stats | null; onChanged: (message?: string) => void; onHelp?: () => void;
  routePanel?: ReactNode; stopMeta?: Record<string, string>; onHover?: (id: string | null) => void;
}) {
  return <aside className="sidebar" aria-label="Thông tin điểm bán">
    {selected ? <div className="sidebar-heading detail-mode"><button className="back-chip" onClick={onBack}><Icon name="back" />{routePanel ? "Lộ trình" : "Danh sách"}</button><span className="eyebrow">Hồ sơ điểm bán</span></div>
      : <div className="sidebar-heading"><div><p className="eyebrow">Tra cứu điểm chấp nhận thẻ</p><h1>{routePanel ? "Điểm dừng trên lộ trình" : "Thẻ của bạn, dùng ở đâu?"}</h1></div>
        <span className="count" aria-live="polite">{loading ? "…" : `${places.length} kết quả`}</span></div>}
    <div className="sidebar-scroll">
      {!selected && routePanel}
      {loading ? <div className="place-list" role="status" aria-label="Đang tải địa điểm">{[0, 1, 2].map(i => <div key={i} className="place-card skeleton" aria-hidden="true"><span className="venue-badge" /><div className="place-card-copy"><i /><i /><i /><i /></div></div>)}</div> : error ? <div className="empty error" role="alert"><p>{error}</p><button onClick={onRetry}>Thử lại</button></div>
        : selected ? <section className="place-detail" aria-label="Chi tiết địa điểm">
          <div className="detail-category"><span className="venue-badge" style={{background: venueIcons[selected.category].background}}><VenueIcon category={selected.category} /></span><p className="eyebrow">{selected.category}{!selected.published && " · Bản nháp"}</p></div>
          <h2>{selected.name}</h2><p className="address"><Icon name="pin" />{selected.address} · {selected.city}</p>
          <div className="quick-accept"><p className="eyebrow">Nhận thanh toán bằng</p><div className="card-tags">{selected.accepted_cards.length ? selected.accepted_cards.map(card => <CardChip key={card} name={card} />) : <span>Chưa rõ phương thức</span>}</div></div>
          <div className="detail-actions top"><a className="primary" href={mapsLink(selected)} target="_blank" rel="noreferrer">Chỉ đường với Google Maps</a>{onEdit && <button onClick={onEdit}>Chỉnh sửa</button>}</div>
          <ReadinessBlock place={selected} session={session} onLogin={onLogin} onChanged={onChanged} onHelp={onHelp} />
          <TrustBlock place={selected} session={session} stats={stats} onLogin={onLogin} onChanged={onChanged} onHelp={onHelp} />
          <PaymentDetail place={selected} />
          <p className="description">{selected.description}</p>
          <Reviews key={`${selected.id}:${session?.user.id ?? "guest"}`} placeId={selected.id} session={session} onLogin={onLogin} />
        </section> : places.length ? <div className="place-list" aria-label="Danh sách địa điểm">{places.map(place => <button key={place.id} className="place-card" onClick={() => onSelect(place.id)} onMouseEnter={() => onHover?.(place.id)} onMouseLeave={() => onHover?.(null)} onFocus={() => onHover?.(place.id)} onBlur={() => onHover?.(null)} aria-label={`Xem ${place.name}`}>
          <span className="venue-badge" style={{background: venueIcons[place.category].background}}><VenueIcon category={place.category} /></span>
          <div className="place-card-copy"><div className="pc-top"><span className="pc-cat">{place.category}{!place.published && <span className="draft-label"> · Bản nháp</span>}{origin && ` · ${distanceKm(origin, place).toFixed(1)} km`}</span><TrustChip place={place} /></div>
            <h2>{place.name}</h2><p className="list-address">{place.address}</p>
            <RatingLine place={place} />
            {stopMeta?.[place.id] && <p className="stop-meta">{stopMeta[place.id]}</p>}
            <MethodMarks methods={place.accepted_cards} />
          </div>
        </button>)}</div> : <div className="empty"><img className="empty-brand-art" src={neighborhoodArt} alt="" width="240" height="160" loading="lazy" decoding="async" /><h2>{routePanel ? "Chưa có điểm nhận thẻ trên tuyến" : "Chưa tìm thấy địa điểm"}</h2><p>{routePanel ? "Thử tăng bán kính quanh tuyến hoặc bỏ bớt bộ lọc." : "Thử tên khác hoặc bỏ bớt bộ lọc."}</p><button onClick={onClearFilters}>Xóa bộ lọc</button></div>}
      {!selected && <div className="sidebar-note"><img className="community-brand-art" src={neighborhoodArt} alt="" width="240" height="160" loading="lazy" decoding="async" /><strong>Biết trước, an tâm hơn.</strong><p>Thông tin thanh toán có thể thay đổi. Kiểm tra lại với điểm bán trước khi đến.</p><p className="demo-note">Bản POC dùng dữ liệu minh họa. Kiểm tra nguồn xác thực của từng điểm bán trước khi dùng thực tế.</p></div>}
    </div>
  </aside>;
}
