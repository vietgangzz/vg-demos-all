import {useEffect, useRef, useState} from "react";
import * as L from "leaflet";
import type {Place} from "./domain";
import {Icon} from "./icons";
import {renderMapMarkers} from "./map-markers";
import "leaflet/dist/leaflet.css";

export function MapView({places, selectedId, onSelect, route, hoveredId = null, loading = false}: {
  places: Place[]; selectedId: string | null; onSelect: (id: string) => void; route?: [number, number][] | null;
  hoveredId?: string | null; loading?: boolean;
}) {
  const hovered = useRef(hoveredId);
  const routeLayer = useRef<L.LayerGroup | null>(null);
  const routeActive = useRef(false);
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const select = useRef(onSelect);
  const boundsKey = useRef("");
  const visiblePlaces = useRef(places);
  const selection = useRef(selectedId);
  const lastSelection = useRef("");
  const refreshMarkers = useRef<(() => void) | null>(null);
  const [tileError, setTileError] = useState(false);
  useEffect(() => { select.current = onSelect; }, [onSelect]);
  useEffect(() => { visiblePlaces.current = places; }, [places]);
  useEffect(() => { selection.current = selectedId; }, [selectedId]);
  useEffect(() => { hovered.current = hoveredId; refreshMarkers.current?.(); }, [hoveredId]);

  useEffect(() => {
    if (!container.current) return;
    const instance = L.map(container.current, {zoomControl: false, scrollWheelZoom: true, minZoom: 5, maxZoom: 19, maxBounds: [[4, 97], [26, 115]], maxBoundsViscosity: 0.7});
    map.current = instance;
    instance.setView([18.69, 105.69], 12);
    const tiles = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors',
    });
    tiles.on("tileerror", () => setTileError(true));
    tiles.on("tileload", () => setTileError(false));
    tiles.addTo(instance);
    L.control.zoom({position: "bottomright"}).addTo(instance);
    L.control.scale({position: "bottomleft", imperial: false}).addTo(instance);
    routeLayer.current = L.layerGroup().addTo(instance);
    const markerLayer = L.layerGroup().addTo(instance);
    layer.current = markerLayer;
    let frame: number | undefined;
    const refresh = () => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        frame = undefined;
        renderMapMarkers(instance, markerLayer, visiblePlaces.current, selection.current, id => select.current(id), hovered.current);
      });
    };
    refreshMarkers.current = refresh;
    instance.on("moveend zoomend", refresh);
    const observer = new ResizeObserver(() => {
      instance.invalidateSize({pan: true});
      const selected = visiblePlaces.current.find(place => place.id === selection.current);
      if (selected) centerOn(instance, selected, Math.max(15, instance.getZoom()));
      else if (!routeActive.current) fitPlaces(instance, visiblePlaces.current);
      refresh();
    });
    observer.observe(container.current);
    return () => {
      observer.disconnect(); instance.off("moveend zoomend", refresh);
      if (frame !== undefined) cancelAnimationFrame(frame);
      instance.remove(); map.current = null; layer.current = null;
      refreshMarkers.current = null; boundsKey.current = ""; lastSelection.current = "";
    };
  }, []);

  useEffect(() => {
    const instance = map.current;
    if (!instance) return;
    const key = places.map(place => `${place.id}:${place.latitude}:${place.longitude}`).join("|");
    if (places.length && key !== boundsKey.current && !routeActive.current) {
      fitPlaces(instance, places);
    }
    boundsKey.current = key;
    const selected = places.find(place => place.id === selectedId);
    const selectionKey = selected ? `${selected.id}:${selected.latitude}:${selected.longitude}` : "";
    if (selected && selectionKey !== lastSelection.current) {
      centerOn(instance, selected, Math.max(15, instance.getZoom()), true);
    }
    lastSelection.current = selectionKey;
    refreshMarkers.current?.();
  }, [places, selectedId]);

  useEffect(() => {
    const instance = map.current, layer = routeLayer.current;
    if (!instance || !layer) return;
    layer.clearLayers();
    routeActive.current = Boolean(route && route.length > 1);
    if (!route || route.length < 2) return;
    const latlngs = route.map(([lng, lat]) => [lat, lng] as [number, number]);
    L.polyline(latlngs, {color: "#fff", weight: 10, opacity: 0.95, lineCap: "round", lineJoin: "round", interactive: false}).addTo(layer);
    L.polyline(latlngs, {color: "#087F5B", weight: 5, opacity: 1, lineCap: "round", lineJoin: "round", interactive: false}).addTo(layer);
    for (const [index, point] of [latlngs[0], latlngs[latlngs.length - 1]].entries()) {
      L.marker(point, {interactive: false, keyboard: false, icon: L.divIcon({className: "route-end", html: `<span class="${index ? "to" : "from"}">${index ? "B" : "A"}</span>`, iconSize: [30, 30], iconAnchor: [15, 15]})}).addTo(layer);
    }
    instance.fitBounds(L.latLngBounds(latlngs), {paddingTopLeft: [panelInset(instance) + 40, 150], paddingBottomRight: [50, 80], animate: false});
  }, [route]);

  function showAll() {
    if (map.current && route && route.length > 1) map.current.fitBounds(L.latLngBounds(route.map(([lng, lat]) => [lat, lng] as [number, number])), {paddingTopLeft: [panelInset(map.current) + 40, 150], paddingBottomRight: [50, 80], animate: false});
    else if (map.current) fitPlaces(map.current, places);
  }
  return <section className="map-panel" aria-label="Bản đồ điểm chấp nhận thẻ">
    <div className="live-map" ref={container} data-testid="live-map" />
    <div className="map-topbar"><button onClick={showAll} disabled={!places.length && !route}><Icon name="layers" />Xem tất cả ghim</button></div>
    {tileError && <p className="map-network-notice" role="status">Chưa tải được một phần bản đồ. Kiểm tra kết nối mạng nhé.</p>}
    {!places.length && !loading && <p className="map-zero" role="status">Không có điểm bán trong bộ lọc hiện tại.</p>}
    <div className="map-legend"><span><i className="legend-green" />Sẵn sàng</span><span><i className="legend-amber" />Có điều kiện</span><span><i className="legend-red" />Hạn chế / không nhận</span><span><i className="legend-gray" />Chưa rõ</span></div>
  </section>;
}

function fitPlaces(map: L.Map, places: Place[]) {
  if (!places.length) return;
  const compact = map.getSize().y < 450;
  map.fitBounds(L.latLngBounds(places.map(place => [place.latitude, place.longitude])), {
    paddingTopLeft: [panelInset(map) + 50, compact ? 110 : 130], paddingBottomRight: [50, compact ? 100 : 80],
    maxZoom: 15, animate: false,
  });
}

// On wide screens the results panel floats over the map's left edge; keep content in the clear area.
function panelInset(map: L.Map) {
  return map.getSize().x > 900 ? (map.getSize().x > 1450 ? 464 : 432) : 0;
}
function centerOn(map: L.Map, place: Place, zoom: number, animate = false) {
  // Put the place in the middle of the area the floating panel leaves visible.
  const inset = panelInset(map);
  const target = map.unproject(map.project([place.latitude, place.longitude], zoom).subtract([inset / 2, 0]), zoom);
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (animate && !calm) map.flyTo(target, zoom, {duration: 0.6});
  else map.setView(target, zoom, {animate: false});
}
