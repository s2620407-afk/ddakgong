"use client";

import { useEffect, useRef } from "react";
import type { Map as LeafletMapInstance } from "leaflet";
import type { MatchCandidate } from "../../lib/order";
import "leaflet/dist/leaflet.css";

type Props = {
  center: { latitude: number; longitude: number };
  regionName: string;
  candidates?: MatchCandidate[];
  selectedMartId?: string | number | null;
  onCandidateFocus?: (martId: string | number) => void;
  compact?: boolean;
};

export function LeafletMap({ center, regionName, candidates = [], selectedMartId = null, onCandidateFocus, compact = false }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMapInstance | null>(null);
  const layerRef = useRef<import("leaflet").LayerGroup | null>(null);

  useEffect(() => {
    let cancelled = false;
    void import("leaflet").then((L) => {
      if (cancelled || !containerRef.current || mapRef.current) return;
      const map = L.map(containerRef.current, { zoomControl: true, dragging: true, scrollWheelZoom: true, attributionControl: true })
        .setView([center.latitude, center.longitude], 14);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        maxZoom: 19,
      }).addTo(map);
      mapRef.current = map;
      layerRef.current = L.layerGroup().addTo(map);
      drawLayers(L, map, layerRef.current, center, regionName, candidates, selectedMartId, onCandidateFocus);
      window.setTimeout(() => map.invalidateSize(), 0);
    });
    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
    // Map is created once; the next effect updates its view and markers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let cancelled = false;
    void import("leaflet").then((L) => {
      if (cancelled || !mapRef.current || !layerRef.current) return;
      drawLayers(L, mapRef.current, layerRef.current, center, regionName, candidates, selectedMartId, onCandidateFocus);
    });
    return () => { cancelled = true; };
  }, [center.latitude, center.longitude, regionName, candidates, selectedMartId, onCandidateFocus]);

  return (
    <div className={`tile-map-frame ${compact ? "compact" : ""}`}>
      <span className="tile-map-badge">{regionName}</span>
      <div ref={containerRef} className="tile-map" aria-label={`${regionName} 반경 2km 공동배송 지도`} />
      <p>선택 지역을 기준으로 반경 2km 내 공동배송 가능 마트를 찾습니다</p>
    </div>
  );
}

function drawLayers(
  L: typeof import("leaflet"),
  map: LeafletMapInstance,
  layer: import("leaflet").LayerGroup,
  center: Props["center"],
  regionName: string,
  candidates: MatchCandidate[],
  selectedMartId: Props["selectedMartId"],
  onCandidateFocus: Props["onCandidateFocus"],
) {
  layer.clearLayers();
  const centerLatLng = L.latLng(center.latitude, center.longitude);
  L.circle(centerLatLng, { radius: 2000, color: "#ff6542", weight: 2, dashArray: "6 6", fillColor: "#ff6542", fillOpacity: 0.06 }).addTo(layer);
  L.marker(centerLatLng, { icon: markerIcon(L, "center") }).bindTooltip(regionName, { direction: "top", offset: [0, -12] }).addTo(layer);

  const bounds = L.latLngBounds([centerLatLng]);
  for (const candidate of candidates) {
    if (candidate.latitude === null || candidate.longitude === null) continue;
    const winner = candidate.martId === selectedMartId;
    const point = L.latLng(candidate.latitude, candidate.longitude);
    bounds.extend(point);
    const marker = L.marker(point, { icon: markerIcon(L, winner ? "winner" : candidate.eligible ? "eligible" : "excluded") });
    marker.bindPopup(candidatePopup(candidate, winner));
    marker.on("click", () => onCandidateFocus?.(candidate.martId));
    marker.addTo(layer);
  }

  if (candidates.length) map.fitBounds(bounds.pad(0.18), { maxZoom: 15, animate: false });
  else map.setView(centerLatLng, 14, { animate: false });
}

function markerIcon(L: typeof import("leaflet"), kind: "center" | "winner" | "eligible" | "excluded") {
  const label = kind === "winner" ? "★" : kind === "eligible" ? "✓" : kind === "excluded" ? "×" : "●";
  return L.divIcon({ className: `tile-marker ${kind}`, html: `<span><i>${label}</i></span>`, iconSize: [32, 38], iconAnchor: [16, 36], popupAnchor: [0, -34] });
}

function candidatePopup(candidate: MatchCandidate, winner: boolean) {
  const wrapper = document.createElement("div");
  const title = document.createElement("strong");
  title.textContent = candidate.martName;
  const details = document.createElement("p");
  details.textContent = `${formatDistance(candidate.distanceMeters)} · 상품 ${formatMoney(candidate.groupProductTotal)} · 배송 ${formatMoney(candidate.deliveryFee)} · 합계 ${formatMoney(candidate.groupTotal)}`;
  const status = document.createElement("small");
  status.textContent = winner ? "최종 선택 마트" : candidate.eligible ? "조건 통과 후보" : `제외 · ${candidate.exclusionReasons.join(" · ")}`;
  wrapper.append(title, details, status);
  return wrapper;
}

function formatMoney(value: number | null) {
  return value === null ? "계산 불가" : `${new Intl.NumberFormat("ko-KR").format(value)}원`;
}

function formatDistance(value: number | null) {
  if (value === null) return "거리 계산 불가";
  return value >= 1000 ? `${(value / 1000).toFixed(1)}km` : `${value}m`;
}
