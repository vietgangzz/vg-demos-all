import * as L from "leaflet";
import {readinessLabels, type Place} from "./domain";
import {clusterMapPoints, type MapCluster, type MapPoint} from "./map-clusters";
import {createVenueMarker} from "./venue-icons";

type MerchantPoint = MapPoint & {place: Place};

export function renderMapMarkers(map: L.Map, layer: L.LayerGroup, places: Place[], selectedId: string | null, onSelect: (id: string) => void, hoveredId: string | null = null) {
  layer.clearLayers();
  const points = places.map(place => ({...map.latLngToContainerPoint([place.latitude, place.longitude]), id: place.id, place}));
  for (const cluster of clusterMapPoints(points)) {
    if (cluster.points.length > 1) {
      addCluster(map, layer, cluster, selectedId, onSelect);
      continue;
    }
    const place = cluster.points[0].place;
    const selected = selectedId === place.id;
    const hovered = hoveredId === place.id;
    const marker = L.marker([place.latitude, place.longitude], {
      title: `${place.name} · ${readinessLabels[place.readiness]}`, alt: place.name,
      keyboard: true, riseOnHover: true, zIndexOffset: selected ? 1000 : hovered ? 900 : 0,
      icon: L.divIcon({html: createVenueMarker(place.category, place.readiness, selected, selected || hovered || map.getZoom() >= 14 ? place.name.split(" · ")[0] : undefined, hovered), className: "merchant-marker", iconSize: [40, 52], iconAnchor: [20, 50]}),
    });
    marker.on("click", () => onSelect(place.id));
    marker.addTo(layer);
    marker.getElement()?.setAttribute("aria-label", `Xem trên bản đồ: ${place.name}`);
  }
}

function addCluster(map: L.Map, layer: L.LayerGroup, cluster: MapCluster<MerchantPoint>, selectedId: string | null, onSelect: (id: string) => void) {
  const element = document.createElement("span");
  element.className = `map-cluster-badge${cluster.points.some(point => point.id === selectedId) ? " active" : ""}`;
  element.textContent = String(cluster.points.length);
  const label = `${cluster.points.length} địa điểm gần nhau — bấm để phóng to`;
  const marker = L.marker(map.containerPointToLatLng(L.point(cluster.x, cluster.y)), {
    title: label, keyboard: true, zIndexOffset: 500,
    icon: L.divIcon({html: element, className: "merchant-cluster", iconSize: [44, 44], iconAnchor: [22, 22]}),
  });
  marker.on("click", () => {
    const bounds = L.latLngBounds(cluster.points.map(point => [point.place.latitude, point.place.longitude]));
    if (map.getZoom() < map.getMaxZoom() && !bounds.getNorthEast().equals(bounds.getSouthWest())) {
      map.fitBounds(bounds, {padding: [70, 70], maxZoom: Math.min(map.getZoom() + 3, map.getMaxZoom()), animate: false});
    } else {
      marker.bindPopup(placePicker(cluster.points, map, onSelect), {autoPan: false, minWidth: 210, maxWidth: 280, className: "cluster-picker"}).openPopup();
    }
  });
  marker.addTo(layer);
  marker.getElement()?.setAttribute("aria-label", label);
}

function placePicker(points: MerchantPoint[], map: L.Map, onSelect: (id: string) => void) {
  const container = document.createElement("div");
  container.className = "cluster-place-list";
  const heading = document.createElement("strong");
  heading.textContent = "Các địa điểm tại đây"; container.appendChild(heading);
  for (const {place} of points) {
    const button = document.createElement("button");
    button.type = "button"; button.textContent = place.name;
    button.addEventListener("click", () => {map.closePopup(); onSelect(place.id);});
    container.appendChild(button);
  }
  return container;
}
