import {cardNetworks, categories, type Category} from "./domain";
import {Icon} from "./icons";
import {Dropdown} from "./dropdown";
import {NetworkMark} from "./network-marks";
import {provinces} from "./provinces";
import {VenueIcon} from "./venue-icons";

export function FilterBar({query, city, card, category, readyOnly, radius, hasOrigin, locating, routeOpen, filtersOpen,
  onQuery, onCity, onCard, onCategory, onReady, onRadius, onLocate, onRoute, onFilters}: {
  query: string; city: string; card: string; category: string; readyOnly: boolean;
  radius: number; hasOrigin: boolean; locating: boolean; routeOpen: boolean; onRoute: () => void; filtersOpen: boolean; onFilters: () => void; onQuery: (value: string) => void;
  onCity: (value: string) => void; onCard: (value: string) => void; onCategory: (value: string) => void;
  onReady: (value: boolean) => void; onRadius: (value: number) => void; onLocate: () => void;
}) {
  return <section className={`filterbar${filtersOpen ? " filters-open" : ""}`} aria-label="Bộ lọc địa điểm">
    <div className="filter-main"><label className="search"><Icon name="search" /><input aria-label="Tìm địa điểm" placeholder="Tên cửa hàng, chuỗi hoặc địa chỉ…" value={query} onChange={event => onQuery(event.target.value)} />{query && <button className="clear-search" onClick={() => onQuery("")} aria-label="Xóa tìm kiếm"><Icon name="close" /></button>}</label>
      <button type="button" className="filters-toggle" aria-expanded={filtersOpen} onClick={onFilters}><Icon name="layers" />Bộ lọc{(city !== "Tất cả" ? 1 : 0) + (card !== "Tất cả" ? 1 : 0) + (hasOrigin ? 1 : 0) + (routeOpen ? 1 : 0) > 0 && <b>{(city !== "Tất cả" ? 1 : 0) + (card !== "Tất cả" ? 1 : 0) + (hasOrigin ? 1 : 0) + (routeOpen ? 1 : 0)}</b>}</button>
      <div className="filter-more">
      <Dropdown className="select-filter" label="Tỉnh / thành" value={city} onChange={onCity} searchable searchPlaceholder="Tìm tỉnh / thành…"
        options={[{value: "Tất cả", label: "Tất cả tỉnh / thành"}, ...provinces.map(province => ({value: province.name, label: province.name, hint: province.former.length ? `gồm ${province.former.join(", ")}` : undefined, keywords: province.former.join(" ")}))]} />
      <Dropdown className="select-filter" label="Phương thức thanh toán" value={card} onChange={onCard}
        options={[{value: "Tất cả", label: "Tất cả phương thức"}, ...cardNetworks.map(network => ({value: network, label: network, leading: <NetworkMark name={network} />}))]} />
      <button className={`locate-button route-button ${routeOpen ? "is-active" : ""}`} onClick={onRoute} aria-pressed={routeOpen}><Icon name="route" />Lộ trình</button>
      <button className={`locate-button ${hasOrigin ? "is-active" : ""}`} onClick={onLocate} disabled={locating}><Icon name="locate" />{locating ? "Đang định vị…" : hasOrigin ? "Bỏ lọc gần tôi" : "Gần tôi"}</button>
      {hasOrigin && <label className="radius-filter"><span className="sr-only">Bán kính</span><select value={radius} onChange={event => onRadius(Number(event.target.value))}>{[1, 3, 5, 10].map(radius => <option key={radius} value={radius}>{radius} km</option>)}</select></label>}
      </div>
    </div>
    <div className="filter-secondary"><div className="categories" aria-label="Lọc theo danh mục">{["Tất cả", ...categories].map(item => <button key={item} aria-pressed={category === item} onClick={() => onCategory(item)}>{item !== "Tất cả" && <VenueIcon category={item as Category} />}{item}</button>)}</div>
      <label className="checkbox ready-filter"><input type="checkbox" checked={readyOnly} onChange={event => onReady(event.target.checked)} />Từ 4 sao trở lên</label>
    </div>
  </section>;
}
