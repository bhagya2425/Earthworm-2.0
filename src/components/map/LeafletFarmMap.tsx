import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { GeocodeResult, GeoPoint, LanguageCode } from '../../types';
import { getTranslations } from '../../i18n';
import { earthwormApi } from '../../services/api';
import {
  computeGeodesicAreaHectares,
  computePolygonCentroid,
  formatCoordinates,
  hectaresToAcres,
} from '../../utils/geo';
import { MaterialIcon } from '../common/MaterialIcon';

interface LeafletFarmMapProps {
  points: GeoPoint[];
  onChangePoints?: (nextPoints: GeoPoint[]) => void;
  editable?: boolean;
  heightClassName?: string;
  initialCenter?: GeoPoint;
  initialSearchQuery?: string;
  language?: LanguageCode;
  onLocationMessage?: (text: string, type?: 'success' | 'info' | 'warning') => void;
}

const DEFAULT_CENTER: GeoPoint = { lat: 12.5244, lng: 76.895 };

function createVertexIcon(index: number, editable: boolean): L.DivIcon {
  return L.divIcon({
    className: 'ew-map-vertex-wrapper',
    html: `<div style="
      width: ${editable ? 28 : 16}px;
      height: ${editable ? 28 : 16}px;
      border-radius: 9999px;
      background: #ffffff;
      border: 3px solid #003b1b;
      color: #003b1b;
      font-weight: 700;
      font-size: 12px;
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 2px 6px rgba(0, 59, 27, 0.35);
      cursor: ${editable ? 'grab' : 'default'};
    ">${editable ? index + 1 : ''}</div>`,
    iconSize: editable ? [28, 28] : [16, 16],
    iconAnchor: editable ? [14, 14] : [8, 8],
  });
}

function createGpsPinIcon(): L.DivIcon {
  return L.divIcon({
    className: 'ew-gps-pin-wrapper',
    html: `<div style="
      width: 18px;
      height: 18px;
      border-radius: 9999px;
      background: #2563eb;
      border: 3px solid #ffffff;
      box-shadow: 0 0 0 6px rgba(37, 99, 235, 0.25);
    "></div>`,
    iconSize: [18, 18],
    iconAnchor: [9, 9],
  });
}

export const LeafletFarmMap: React.FC<LeafletFarmMapProps> = ({
  points,
  onChangePoints,
  editable = false,
  heightClassName = 'h-[360px] sm:h-[430px]',
  initialCenter,
  initialSearchQuery = '',
  language = 'en',
  onLocationMessage,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const osmLayerRef = useRef<L.TileLayer | null>(null);
  const satLayerRef = useRef<L.TileLayer | null>(null);
  const polygonRef = useRef<L.Polygon | null>(null);
  const polylineRef = useRef<L.Polyline | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const gpsMarkerRef = useRef<L.Marker | null>(null);
  const pointsRef = useRef<GeoPoint[]>(points);
  const onChangeRef = useRef(onChangePoints);

  const [baseLayer, setBaseLayer] = useState<'osm' | 'satellite'>('osm');
  const [searchQuery, setSearchQuery] = useState(initialSearchQuery);
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<GeocodeResult[]>([]);
  const [locatingGps, setLocatingGps] = useState(false);
  const [gpsStatus, setGpsStatus] = useState<{
    tone: 'error' | 'success';
    message: string;
  } | null>(null);

  const catalog = getTranslations(language);
  const m = catalog.map;
  const d = catalog.dashboard;
  pointsRef.current = points;
  onChangeRef.current = onChangePoints;

  useEffect(() => {
    if (initialSearchQuery && !searchQuery) {
      setSearchQuery(initialSearchQuery);
    }
  }, [initialSearchQuery, searchQuery]);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const centroid = computePolygonCentroid(pointsRef.current);
    const startCenter = centroid ?? initialCenter ?? DEFAULT_CENTER;

    const map = L.map(containerRef.current, {
      center: [startCenter.lat, startCenter.lng],
      zoom: pointsRef.current.length >= 3 ? 16 : 13,
      zoomControl: true,
    });

    const osmLayer = L.tileLayer(
      'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
      {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap contributors',
      }
    );

    const satLayer = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      {
        maxZoom: 19,
        attribution: 'Imagery &copy; Esri',
      }
    );

    osmLayer.addTo(map);

    osmLayerRef.current = osmLayer;
    satLayerRef.current = satLayer;
    markersLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    if (editable) {
      map.on('click', (e: L.LeafletMouseEvent) => {
        const next: GeoPoint[] = [
          ...pointsRef.current,
          {
            lat: Number(e.latlng.lat.toFixed(6)),
            lng: Number(e.latlng.lng.toFixed(6)),
          },
        ];
        onChangeRef.current?.(next);
      });
    }

    window.setTimeout(() => {
      map.invalidateSize();
    }, 150);

    return () => {
      map.remove();
      mapRef.current = null;
      osmLayerRef.current = null;
      satLayerRef.current = null;
      polygonRef.current = null;
      polylineRef.current = null;
      markersLayerRef.current = null;
      gpsMarkerRef.current = null;
    };
  }, [editable, initialCenter]);

  // Toggle OpenStreetMap vs Satellite Imagery
  useEffect(() => {
    const map = mapRef.current;
    const osm = osmLayerRef.current;
    const sat = satLayerRef.current;
    if (!map || !osm || !sat) return;

    if (baseLayer === 'osm') {
      if (map.hasLayer(sat)) map.removeLayer(sat);
      if (!map.hasLayer(osm)) osm.addTo(map);
    } else {
      if (map.hasLayer(osm)) map.removeLayer(osm);
      if (!map.hasLayer(sat)) sat.addTo(map);
    }
  }, [baseLayer]);

  // Render polygon + draggable corner markers
  useEffect(() => {
    const map = mapRef.current;
    const markerGroup = markersLayerRef.current;
    if (!map || !markerGroup) return;

    if (polygonRef.current) {
      map.removeLayer(polygonRef.current);
      polygonRef.current = null;
    }
    if (polylineRef.current) {
      map.removeLayer(polylineRef.current);
      polylineRef.current = null;
    }
    markerGroup.clearLayers();

    const latLngs: L.LatLngExpression[] = points.map((p) => [p.lat, p.lng]);

    if (points.length >= 3) {
      polygonRef.current = L.polygon(latLngs, {
        color: '#003b1b',
        weight: 2.5,
        fillColor: '#aef35e',
        fillOpacity: 0.35,
      }).addTo(map);
    } else if (points.length === 2) {
      polylineRef.current = L.polyline(latLngs, {
        color: '#003b1b',
        weight: 2.5,
        dashArray: '6 4',
      }).addTo(map);
    }

    points.forEach((pt, idx) => {
      const marker = L.marker([pt.lat, pt.lng], {
        draggable: editable,
        icon: createVertexIcon(idx, editable),
      });

      marker.bindTooltip(
        `Corner ${idx + 1}: ${pt.lat.toFixed(5)}, ${pt.lng.toFixed(5)}`,
        { direction: 'top', offset: [0, -10] }
      );

      if (editable) {
        marker.on('dragend', () => {
          const pos = marker.getLatLng();
          const updated = pointsRef.current.map((item, i) =>
            i === idx
              ? {
                  lat: Number(pos.lat.toFixed(6)),
                  lng: Number(pos.lng.toFixed(6)),
                }
              : item
          );
          onChangeRef.current?.(updated);
        });
      }

      marker.addTo(markerGroup);
    });

    if (!editable && points.length >= 3 && polygonRef.current) {
      map.fitBounds(polygonRef.current.getBounds(), {
        padding: [28, 28],
        maxZoom: 17,
      });
    }
  }, [points, editable]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (q.length < 2) return;
    setSearching(true);
    setSearchResults([]);
    try {
      const results = await earthwormApi.geocodeLocation(q);
      if (results.length > 0) {
        setSearchResults(results);
        if (results.length === 1) {
          handlePickLocation(results[0]);
        }
      } else {
        onLocationMessage?.(
          `No map matches found for "${q}". Try adding district or state name.`,
          'info'
        );
      }
    } catch {
      try {
        const direct = await fetch(
          `https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(q)}`
        );
        const json = (await direct.json()) as Array<{
          display_name: string;
          lat: string;
          lon: string;
        }>;
        const mapped: GeocodeResult[] = json.map((item) => ({
          displayName: item.display_name,
          latitude: Number(Number.parseFloat(item.lat).toFixed(6)),
          longitude: Number(Number.parseFloat(item.lon).toFixed(6)),
          source: 'OPENSTREETMAP_NOMINATIM',
        }));
        if (mapped.length > 0) {
          setSearchResults(mapped);
        } else {
          onLocationMessage?.(m.searchNoResults, 'info');
        }
      } catch {
        onLocationMessage?.(m.searchFailed, 'info');
      }
    } finally {
      setSearching(false);
    }
  };

  const handlePickLocation = (place: GeocodeResult) => {
    mapRef.current?.flyTo([place.latitude, place.longitude], 16, {
      duration: 0.8,
    });
    setSearchResults([]);
    setGpsStatus(null);
    onLocationMessage?.(
      `Map centered on ${place.displayName.split(',')[0]}. Tap the map to place farm boundary corners.`,
      'info'
    );
  };

  const handleUseMyLocation = () => {
    setGpsStatus(null);

    // Clear, honest check for browser secure-context requirement (HTTPS or localhost)
    if (typeof window !== 'undefined' && !window.isSecureContext) {
      setGpsStatus({ tone: 'error', message: m.gpsNeedsHttps });
      onLocationMessage?.(m.gpsNeedsHttps, 'warning');
      return;
    }

    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setGpsStatus({ tone: 'error', message: m.gpsNotSupported });
      return;
    }

    setLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocatingGps(false);
        const { latitude, longitude, accuracy } = pos.coords;
        const map = mapRef.current;
        if (map) {
          map.flyTo([latitude, longitude], 17, { duration: 0.8 });
          if (gpsMarkerRef.current) {
            map.removeLayer(gpsMarkerRef.current);
          }
          gpsMarkerRef.current = L.marker([latitude, longitude], {
            icon: createGpsPinIcon(),
          })
            .bindTooltip(`GPS (±${Math.round(accuracy)}m)`, {
              direction: 'top',
              offset: [0, -10],
            })
            .addTo(map);
        }
        const coordText = formatCoordinates(latitude, longitude);
        setGpsStatus({
          tone: 'success',
          message: `${m.gpsSuccess} (${coordText}, ±${Math.round(accuracy)}m)`,
        });
        onLocationMessage?.(m.gpsSuccess, 'success');
      },
      (err) => {
        setLocatingGps(false);
        let msg: string;
        if (err.code === err.PERMISSION_DENIED) {
          msg = m.gpsDenied;
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          msg = m.gpsUnavailable;
        } else if (err.code === err.TIMEOUT) {
          msg = m.gpsTimeout;
        } else {
          msg = m.gpsUnavailable;
        }
        setGpsStatus({ tone: 'error', message: msg });
        onLocationMessage?.(msg, 'warning');
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  const handleFitBoundary = () => {
    const map = mapRef.current;
    if (!map) return;
    if (polygonRef.current) {
      map.fitBounds(polygonRef.current.getBounds(), {
        padding: [32, 32],
        maxZoom: 17,
      });
    } else if (points.length > 0) {
      map.flyTo([points[0].lat, points[0].lng], 16);
    }
  };

  const centroid = computePolygonCentroid(points);
  const areaHa = computeGeodesicAreaHectares(points);
  const areaAcres = hectaresToAcres(areaHa);

  return (
    <div className="space-y-3">
      {/* GPS Button + Manual Location Search (Editable Mode) */}
      {editable && (
        <div className="space-y-2.5">
          <div className="flex flex-col md:flex-row gap-2.5">
            <button
              type="button"
              onClick={handleUseMyLocation}
              disabled={locatingGps}
              className="touch-target bg-secondary hover:bg-primary text-on-secondary px-4 py-2.5 rounded-xl text-label-md font-bold flex items-center justify-center gap-2 shadow-sm transition-colors disabled:opacity-60 shrink-0"
            >
              <MaterialIcon
                name="my_location"
                className={`text-xl ${locatingGps ? 'animate-spin' : ''}`}
              />
              <span>
                {locatingGps ? m.locating : m.useCurrentLocation}
              </span>
            </button>

            <form onSubmit={handleSearch} className="flex flex-1 gap-2">
              <div className="relative flex-1">
                <MaterialIcon
                  name="search"
                  className="text-on-surface-variant text-xl absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={m.searchPlaceholder}
                  className="w-full pl-10 pr-3 py-2.5 bg-surface-container-low border border-outline-variant rounded-xl text-body-md focus:ring-primary focus:border-primary"
                />
              </div>
              <button
                type="submit"
                disabled={searching}
                className="touch-target bg-primary text-on-primary px-4 py-2.5 rounded-xl text-label-md font-bold hover:bg-primary-container transition-colors disabled:opacity-60 shrink-0"
              >
                {searching ? m.searching : m.searchBtn}
              </button>
            </form>
          </div>

          {/* Persistent, Clear GPS Error or Confirmation Banner */}
          {gpsStatus && (
            <div
              role="alert"
              className={`rounded-xl p-3.5 border flex items-start gap-2.5 text-body-sm ${
                gpsStatus.tone === 'error'
                  ? 'bg-error-container/70 border-error/40 text-on-error-container'
                  : 'bg-primary-fixed/60 border-primary/30 text-on-primary-fixed'
              }`}
            >
              <MaterialIcon
                name={gpsStatus.tone === 'error' ? 'location_off' : 'check_circle'}
                className="text-xl shrink-0 mt-0.5"
              />
              <span className="flex-1">{gpsStatus.message}</span>
              <button
                type="button"
                aria-label="Dismiss GPS notice"
                onClick={() => setGpsStatus(null)}
                className="p-0.5 rounded hover:bg-black/10"
              >
                <MaterialIcon name="close" className="text-base" />
              </button>
            </div>
          )}

          {searchResults.length > 0 && (
            <div className="bg-surface-container-lowest border border-outline-variant rounded-xl shadow-organic-sm divide-y divide-outline-variant/60 overflow-hidden">
              {searchResults.map((place, idx) => (
                <button
                  key={`${place.latitude}-${place.longitude}-${idx}`}
                  type="button"
                  onClick={() => handlePickLocation(place)}
                  className="w-full text-left px-3.5 py-2.5 hover:bg-surface-container-low flex items-start gap-2.5 transition-colors"
                >
                  <MaterialIcon
                    name="location_on"
                    className="text-primary text-lg shrink-0 mt-0.5"
                  />
                  <div className="min-w-0">
                    <div className="text-body-sm font-medium text-on-surface truncate">
                      {place.displayName}
                    </div>
                    <div className="text-label-sm text-on-surface-variant telemetry-num">
                      {formatCoordinates(place.latitude, place.longitude)}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Map Layer & Boundary Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-lg border border-outline-variant bg-surface-container-low p-0.5">
          <button
            type="button"
            onClick={() => setBaseLayer('osm')}
            className={`px-3 py-1.5 rounded-md text-label-sm font-semibold transition-colors ${
              baseLayer === 'osm'
                ? 'bg-primary text-on-primary shadow-sm'
                : 'text-on-surface-variant hover:text-primary'
            }`}
          >
            {m.osmView}
          </button>
          <button
            type="button"
            onClick={() => setBaseLayer('satellite')}
            className={`px-3 py-1.5 rounded-md text-label-sm font-semibold transition-colors ${
              baseLayer === 'satellite'
                ? 'bg-primary text-on-primary shadow-sm'
                : 'text-on-surface-variant hover:text-primary'
            }`}
          >
            {m.satelliteView}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {points.length > 0 && (
            <button
              type="button"
              onClick={handleFitBoundary}
              className="px-3 py-1.5 rounded-lg bg-surface-container-low hover:bg-surface-container-high border border-outline-variant text-label-sm font-semibold text-primary flex items-center gap-1"
            >
              <MaterialIcon name="fit_screen" className="text-base" />
              <span>{m.fitFarm}</span>
            </button>
          )}
          {editable && points.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => onChangePoints?.(points.slice(0, -1))}
                className="px-3 py-1.5 rounded-lg bg-surface-container-low hover:bg-surface-container-high border border-outline-variant text-label-sm font-semibold text-on-surface flex items-center gap-1"
              >
                <MaterialIcon name="undo" className="text-base" />
                <span>{m.undoPoint}</span>
              </button>
              <button
                type="button"
                onClick={() => onChangePoints?.([])}
                className="px-3 py-1.5 rounded-lg bg-error-container/70 hover:bg-error-container text-on-error-container text-label-sm font-semibold flex items-center gap-1"
              >
                <MaterialIcon name="delete_outline" className="text-base" />
                <span>{m.clearAll}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Real Leaflet Map */}
      <div className="relative rounded-xl overflow-hidden border border-outline-variant shadow-organic-sm">
        <div
          ref={containerRef}
          className={`w-full ${heightClassName} z-0 bg-surface-container-high`}
        />
        {editable && (
          <div className="absolute bottom-2.5 left-2.5 right-2.5 sm:right-auto z-[400] bg-surface/95 backdrop-blur-md px-3 py-1.5 rounded-lg border border-outline-variant text-label-sm text-on-surface shadow-sm pointer-events-none">
            {m.tapInstructions} ({points.length})
          </div>
        )}
      </div>

      {/* Geographic Coordinates & Area Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 bg-surface-container-low p-3.5 rounded-xl border border-outline-variant text-body-sm">
        <div>
          <span className="text-label-sm text-on-surface-variant block">
            {m.centerLabel}
          </span>
          <strong className="text-on-surface font-bold telemetry-num">
            {centroid ? formatCoordinates(centroid.lat, centroid.lng) : '—'}
          </strong>
        </div>
        <div>
          <span className="text-label-sm text-on-surface-variant block">
            {m.pointsMarked}
          </span>
          <strong className="text-on-surface font-bold telemetry-num">
            {points.length}
          </strong>
        </div>
        <div>
          <span className="text-label-sm text-on-surface-variant block">
            {m.areaLabel}
          </span>
          <strong className="text-primary font-bold telemetry-num">
            {areaHa > 0
              ? `${areaHa.toFixed(2)} ${d.hectaresShort} (${areaAcres.toFixed(2)} ${d.acresShort})`
              : '—'}
          </strong>
        </div>
      </div>
    </div>
  );
};
