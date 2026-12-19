import { useEffect, useMemo } from 'react';
import { Circle, CircleMarker, MapContainer, Marker, Polyline, Popup, Tooltip, useMap, useMapEvents } from 'react-leaflet';
import { MapModeSwitch, OfflineBasemap, OnlineTiles, useMapMode } from './Basemap';
import L from 'leaflet';
import type { Complaint, Container, Facility, Vehicle, Zone } from '../../types';
import { useI18n } from '../../i18n/I18nContext';
import { COMPLAINT_STATUS, CONTAINER_TYPE, FACILITY_TYPE, VEHICLE_STATUS, WASTE_CATEGORY } from '../../data/constants';
import { Link } from 'react-router-dom';

export interface MapRoute {
  id: string;
  color: string;
  points: [number, number][];
  label: string;
}

export interface MapViewProps {
  height?: number | string;
  center?: [number, number];
  zoom?: number;
  zones?: Zone[];
  zoneColors?: Record<string, string>;
  containers?: Container[];
  vehicles?: (Vehicle & { label?: string; color?: string })[];
  complaints?: Complaint[];
  facilities?: Facility[];
  routes?: MapRoute[];
  fitTo?: [number, number][];
  onPick?: (lat: number, lng: number) => void;
  picked?: { lat: number; lng: number } | null;
  className?: string;
}

const fillColor = (f: number) => (f >= 85 ? '#dc2626' : f >= 60 ? '#f59e0b' : '#16a34a');

function vehicleIcon(color: string, label: string) {
  return L.divIcon({
    className: 'vehicle-marker',
    iconSize: [34, 34],
    iconAnchor: [17, 17],
    html: `<div style="position:relative;width:34px;height:34px">
      <span style="position:absolute;inset:0;border-radius:9999px;background:${color};opacity:.25;animation:ping 1.8s cubic-bezier(0,0,.2,1) infinite"></span>
      <span style="position:absolute;inset:4px;border-radius:9999px;background:${color};border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.3);display:flex;align-items:center;justify-content:center">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/></svg>
      </span>
      <span style="position:absolute;top:-14px;left:50%;transform:translateX(-50%);font-size:9px;font-weight:700;background:#fff;color:#0f172a;padding:0 4px;border-radius:4px;box-shadow:0 1px 2px rgba(0,0,0,.2);white-space:nowrap">${label}</span>
    </div>`,
  });
}

const facilityIcon = L.divIcon({
  className: '',
  iconSize: [28, 28],
  iconAnchor: [14, 14],
  html: `<div style="width:28px;height:28px;border-radius:8px;background:#0f3d2b;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.3);display:flex;align-items:center;justify-content:center"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#bbf7d0" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M7 19H4.815a1.83 1.83 0 0 1-1.57-.881 1.785 1.785 0 0 1-.004-1.784L7.196 9.5"/><path d="M11 19h8.203a1.83 1.83 0 0 0 1.556-.89 1.784 1.784 0 0 0 0-1.775l-1.226-2.12"/><path d="m14 16-3 3 3 3"/><path d="M8.293 13.596 7.196 9.5 3.1 10.598"/><path d="m9.344 5.811 1.093-1.892A1.83 1.83 0 0 1 11.985 3a1.784 1.784 0 0 1 1.546.888l3.943 6.843"/><path d="m13.378 9.633 4.096 1.098 1.097-4.096"/></svg></div>`,
});

const pickIcon = L.divIcon({
  className: '',
  iconSize: [26, 36],
  iconAnchor: [13, 34],
  html: `<svg width="26" height="36" viewBox="0 0 26 36"><path d="M13 0C5.8 0 0 5.8 0 13c0 9.8 13 23 13 23s13-13.2 13-23C26 5.8 20.2 0 13 0z" fill="#dc2626"/><circle cx="13" cy="13" r="5" fill="#fff"/></svg>`,
});

function FitBounds({ points }: { points?: [number, number][] }) {
  const map = useMap();
  const key = points?.map((p) => p.join(',')).join('|');
  useEffect(() => {
    if (!points || points.length === 0) return;
    if (points.length === 1) map.setView(points[0], 14);
    else map.fitBounds(L.latLngBounds(points), { padding: [30, 30], maxZoom: 15 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, map]);
  return null;
}

function PickHandler({ onPick }: { onPick: (lat: number, lng: number) => void }) {
  useMapEvents({ click: (e) => onPick(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6))) });
  return null;
}

function InvalidateOnResize() {
  const map = useMap();
  useEffect(() => {
    const t = setTimeout(() => map.invalidateSize(), 200);
    const ro = new ResizeObserver(() => map.invalidateSize());
    ro.observe(map.getContainer());
    return () => {
      clearTimeout(t);
      ro.disconnect();
    };
  }, [map]);
  return null;
}

export function MapView({ height = 420, center = [36.7538, 3.0588], zoom = 11, zones, zoneColors, containers, vehicles, complaints, facilities, routes, fitTo, onPick, picked, className = '' }: MapViewProps) {
  const { tl, L: tr } = useI18n();
  const { showTiles } = useMapMode();
  const autoFit = useMemo(() => fitTo ?? (picked ? [[picked.lat, picked.lng] as [number, number]] : undefined), [fitTo, picked]);
  return (
    <div className={`relative overflow-hidden rounded-xl border border-slate-200 ${className}`} style={{ height }}>
      <MapContainer center={center} zoom={zoom} scrollWheelZoom style={{ height: '100%', width: '100%' }}>
        <OfflineBasemap />
        {showTiles && <OnlineTiles />}
        <FitBounds points={autoFit} />
        <InvalidateOnResize />
        {onPick && <PickHandler onPick={onPick} />}
        {zones?.map((z) => {
          const color = zoneColors?.[z.id] ?? '#16442e';
          return (
            <Circle key={z.id} center={[z.lat, z.lng]} radius={z.radius} pathOptions={{ color, weight: 1.5, fillColor: color, fillOpacity: 0.08, dashArray: '4 4' }}>
              <Tooltip direction="center" opacity={0.9}>
                <b>{z.code}</b> — {z.commune}
              </Tooltip>
              <Popup>
                <p style={{ fontWeight: 700 }}>{z.name}</p>
                <p>
                  {z.wilaya} · {tr('Performance', 'الأداء')} {z.performance}%
                </p>
                <Link to={`/zones/${z.id}`}>{tr('Voir la zone →', 'عرض المنطقة ←')}</Link>
              </Popup>
            </Circle>
          );
        })}
        {routes?.map((r) => (
          <Polyline key={r.id} positions={r.points} pathOptions={{ color: r.color, weight: 4, opacity: 0.75, dashArray: '8 6' }}>
            <Tooltip sticky>{r.label}</Tooltip>
          </Polyline>
        ))}
        {containers?.map((c) => (
          <CircleMarker key={c.id} center={[c.lat, c.lng]} radius={6} pathOptions={{ color: '#fff', weight: 1.5, fillColor: fillColor(c.fillLevel), fillOpacity: 1 }}>
            <Popup>
              <p style={{ fontWeight: 700 }}>{c.code}</p>
              <p>{tl(CONTAINER_TYPE[c.type])}</p>
              <p>{tl(WASTE_CATEGORY[c.wasteCategory])}</p>
              <p>
                {tr('Remplissage', 'نسبة الامتلاء')} : <b>{c.fillLevel}%</b>
              </p>
              <p style={{ color: '#64748b' }}>{c.address}</p>
              <Link to={`/containers/${c.id}`}>{tr('Détails →', 'التفاصيل ←')}</Link>
            </Popup>
          </CircleMarker>
        ))}
        {complaints?.map((c) => (
          <CircleMarker key={c.id} center={[c.lat, c.lng]} radius={8} pathOptions={{ color: '#7c3aed', weight: 2, fillColor: '#ede9fe', fillOpacity: 1 }}>
            <Popup>
              <p style={{ fontWeight: 700 }}>{c.reference}</p>
              <p>{tl(COMPLAINT_STATUS[c.status])}</p>
              <p style={{ color: '#64748b' }}>{c.address}</p>
              <Link to={`/complaints/${c.id}`}>{tr('Détails →', 'التفاصيل ←')}</Link>
            </Popup>
          </CircleMarker>
        ))}
        {facilities?.map((f) => (
          <Marker key={f.id} position={[f.lat, f.lng]} icon={facilityIcon}>
            <Popup>
              <p style={{ fontWeight: 700 }}>{f.name}</p>
              <p>{tl(FACILITY_TYPE[f.type])}</p>
            </Popup>
          </Marker>
        ))}
        {vehicles?.map((v) => (
          <Marker key={v.id} position={[v.lat, v.lng]} icon={vehicleIcon(v.color ?? '#16442e', v.label ?? v.code)}>
            <Popup>
              <p style={{ fontWeight: 700 }}>
                {v.code} · {v.registration}
              </p>
              <p>
                {v.brand} {v.model}
              </p>
              <p>{tl(VEHICLE_STATUS[v.status])}</p>
              <p style={{ color: '#b45309', fontSize: 11 }}>{tr('Position simulée (démo) — pas de GPS réel', 'موقع محاكى (عرض) — ليس GPS حقيقي')}</p>
              <Link to={`/fleet/${v.id}`}>{tr('Fiche véhicule →', 'بطاقة المركبة ←')}</Link>
            </Popup>
          </Marker>
        ))}
        {picked && <Marker position={[picked.lat, picked.lng]} icon={pickIcon} />}
      </MapContainer>
      <MapModeSwitch />
    </div>
  );
}
