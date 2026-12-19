/**
 * Offline basemap — works with no internet connection.
 *
 * Geography is bundled with the app (Natural Earth 1:10m, public domain):
 * land / sea, wilaya boundaries, urban areas, main roads and city names.
 * In "auto" mode the detailed OpenStreetMap tiles are drawn on top when the
 * network is available; if they cannot load, the offline map stays visible.
 */
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { GeoJSON, Marker, Pane, TileLayer, useMap } from 'react-leaflet';
import L from 'leaflet';
import type { FeatureCollection } from 'geojson';
import { Globe, WifiOff, Sparkles } from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import countriesJson from '../../data/geo/countries.json';
import wilayasJson from '../../data/geo/wilayas.json';
import roadsJson from '../../data/geo/roads.json';
import urbanJson from '../../data/geo/urban.json';
import placesJson from '../../data/geo/places.json';

const countries = countriesJson as unknown as FeatureCollection;
const wilayas = wilayasJson as unknown as FeatureCollection;
const roads = roadsJson as unknown as FeatureCollection;
const urban = urbanJson as unknown as FeatureCollection;
const places = placesJson as unknown as FeatureCollection;

/* ---------------- map mode store (shared by every map, persisted) ---------------- */
export type MapMode = 'auto' | 'online' | 'offline';
const KEY = 'dzwm-map-mode';
const listeners = new Set<() => void>();
let mode: MapMode = (typeof localStorage !== 'undefined' && (localStorage.getItem(KEY) as MapMode)) || 'auto';
/** Set once tiles failed to load in this session: other maps skip the network */
let tilesFailed = false;
const emit = () => listeners.forEach((l) => l());
export const setMapMode = (m: MapMode) => {
  mode = m;
  if (m === 'online') tilesFailed = false;
  try {
    localStorage.setItem(KEY, m);
  } catch {
    /* ignore */
  }
  emit();
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  window.addEventListener('online', l);
  window.addEventListener('offline', l);
  return () => {
    listeners.delete(l);
    window.removeEventListener('online', l);
    window.removeEventListener('offline', l);
  };
};
const snapshot = () => `${mode}|${tilesFailed}|${navigator.onLine}`;
export function useMapMode() {
  const s = useSyncExternalStore(subscribe, snapshot);
  const [m, failed, online] = s.split('|');
  const current = m as MapMode;
  const showTiles = current === 'online' || (current === 'auto' && online === 'true' && failed === 'false');
  return { mode: current, showTiles, setMode: setMapMode };
}

/* ---------------- styles ---------------- */
export const SEA = '#cfe2ec';
const landStyle = (f?: GeoJSON.Feature): L.PathOptions => ({
  stroke: true,
  color: '#b8b2a2',
  weight: 1,
  fillColor: f?.properties?.a3 === 'DZA' ? '#f7f5ee' : '#e9e6dc',
  fillOpacity: 1,
});
const wilayaStyle: L.PathOptions = { color: '#a89f8a', weight: 1, dashArray: '4 3', fill: false };
const urbanStyle: L.PathOptions = { stroke: false, fillColor: '#e3dccd', fillOpacity: 1 };

function labelIcon(text: string, kind: 'city' | 'capital' | 'wilaya') {
  const style =
    kind === 'wilaya'
      ? 'font-size:10px;font-weight:600;color:#8a8170;letter-spacing:.06em;text-transform:uppercase'
      : `font-size:${kind === 'capital' ? 13 : 11}px;font-weight:${kind === 'capital' ? 700 : 600};color:#3f3a30`;
  return L.divIcon({
    className: 'basemap-label',
    iconSize: [0, 0],
    html: `<span style="position:absolute;transform:translate(-50%,-50%);white-space:nowrap;${style};text-shadow:0 0 3px #fff,0 0 3px #fff,0 0 2px #fff">${kind !== 'wilaya' ? '<i style="display:inline-block;width:5px;height:5px;border-radius:9px;background:#3f3a30;margin-inline-end:4px;vertical-align:middle"></i>' : ''}${text}</span>`,
  });
}

function useZoom() {
  const map = useMap();
  const [z, setZ] = useState(map.getZoom());
  useEffect(() => {
    const on = () => setZ(map.getZoom());
    map.on('zoomend', on);
    return () => {
      map.off('zoomend', on);
    };
  }, [map]);
  return z;
}

/** Container background = sea colour, so everything outside the land polygons reads as water */
function SeaBackground() {
  const map = useMap();
  useEffect(() => {
    map.getContainer().style.background = SEA;
  }, [map]);
  return null;
}

function Labels() {
  const { lang } = useI18n();
  const z = useZoom();
  const wilayaLabels = useMemo(
    () =>
      wilayas.features.map((f) => {
        const c = L.geoJSON(f).getBounds().getCenter();
        return { pos: [c.lat, c.lng] as [number, number], fr: String(f.properties?.n ?? ''), ar: String(f.properties?.ar ?? '') };
      }),
    [],
  );
  // more city names appear as you zoom in
  const maxRank = z <= 5 ? 1 : z <= 6 ? 4 : z <= 7 ? 7 : 11;
  const norm = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z]/gi, '').toLowerCase();
  const visibleCities = new Set(places.features.filter((f) => Number(f.properties?.r ?? 10) <= maxRank).map((f) => norm(String(f.properties?.n))));
  return (
    <>
      {z >= 6 && z <= 8 && wilayaLabels.filter((w) => !visibleCities.has(norm(w.fr))).map((w) => <Marker key={w.fr} position={w.pos} icon={labelIcon(lang === 'ar' && w.ar ? w.ar : w.fr, 'wilaya')} interactive={false} keyboard={false} />)}
      {places.features
        .filter((f) => Number(f.properties?.r ?? 10) <= maxRank)
        .map((f) => {
          const [lng, lat] = (f.geometry as GeoJSON.Point).coordinates;
          const name = lang === 'ar' && f.properties?.ar ? String(f.properties.ar) : String(f.properties?.n);
          const capital = f.properties?.n === 'Alger' || Number(f.properties?.pop) > 400000;
          return <Marker key={String(f.properties?.n)} position={[lat, lng]} icon={labelIcon(name, capital ? 'capital' : 'city')} interactive={false} keyboard={false} />;
        })}
    </>
  );
}

function Roads() {
  const z = useZoom();
  const renderer = useMemo(() => L.canvas({ pane: 'basemap' }), []);
  const style = (f?: GeoJSON.Feature): L.PathOptions => {
    const k = Number(f?.properties?.k ?? 3);
    const w = Math.max(0.6, (z - 4) * (k === 1 ? 0.55 : k === 2 ? 0.4 : 0.28));
    return { color: k === 1 ? '#e9a04f' : k === 2 ? '#f2c86b' : '#cfc6b3', weight: w, opacity: z < 6 && k === 3 ? 0 : 1, lineCap: 'round' };
  };
  // key forces restyle on zoom change
  return <GeoJSON key={`roads-${z}`} data={roads} style={style} interactive={false} {...({ renderer } as object)} />;
}

/** Offline layers (always rendered underneath; hidden by tiles when those load) */
export function OfflineBasemap() {
  const renderer = useMemo(() => L.canvas({ pane: 'basemap' }), []);
  const extra = { renderer } as object;
  return (
    <>
      <SeaBackground />
      <Pane name="basemap" style={{ zIndex: 150 }}>
        <GeoJSON data={countries} style={landStyle} interactive={false} attribution="Fond hors ligne © Natural Earth" {...extra} />
        <GeoJSON data={urban} style={() => urbanStyle} interactive={false} {...extra} />
        <GeoJSON data={wilayas} style={() => wilayaStyle} interactive={false} {...extra} />
        <Roads />
      </Pane>
      <Pane name="basemap-labels" style={{ zIndex: 190, pointerEvents: 'none' }}>
        <Labels />
      </Pane>
    </>
  );
}

/** Online detailed tiles on top of the offline map (auto-disabled when unreachable) */
let errors = 0;
export function OnlineTiles() {
  return (
    <TileLayer
      attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
      url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      eventHandlers={{
        tileerror: () => {
          errors++;
          if (errors >= 4 && mode === 'auto' && !tilesFailed) {
            tilesFailed = true;
            emit();
          }
        },
        tileload: () => {
          errors = 0;
        },
      }}
    />
  );
}

/** Small switch shown in the corner of every map */
export function MapModeSwitch() {
  const { L: tr } = useI18n();
  const { mode: m, showTiles, setMode } = useMapMode();
  const items: { k: MapMode; icon: typeof Globe; label: string }[] = [
    { k: 'auto', icon: Sparkles, label: tr('Auto', 'تلقائي') },
    { k: 'online', icon: Globe, label: tr('En ligne', 'متصل') },
    { k: 'offline', icon: WifiOff, label: tr('Hors ligne', 'دون اتصال') },
  ];
  return (
    <div className="absolute top-2.5 right-2.5 z-[1000] flex flex-col items-end gap-1" onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
      <div className="flex overflow-hidden rounded-lg border border-slate-300 bg-white/95 text-[11px] font-medium shadow-sm backdrop-blur">
        {items.map((i) => (
          <button key={i.k} type="button" title={i.label} onClick={() => setMode(i.k)} className={`flex items-center gap-1 px-2 py-1.5 transition ${m === i.k ? 'bg-forest-700 text-white' : 'text-slate-600 hover:bg-slate-100'}`}>
            <i.icon className="size-3.5" />
            <span className="hidden sm:inline">{i.label}</span>
          </button>
        ))}
      </div>
      {!showTiles && (
        <span className="rounded bg-white/90 px-1.5 py-0.5 text-[10px] text-slate-500 shadow-sm">{tr('Carte hors ligne · Natural Earth', 'خريطة دون اتصال · Natural Earth')}</span>
      )}
    </div>
  );
}
