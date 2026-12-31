import { useMemo } from 'react';
import { geoNaturalEarth1, geoPath, geoGraticule10 } from 'd3-geo';
import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import type { FeatureCollection } from 'geojson';
import worldTopology from 'world-atlas/countries-110m.json';
import { useReducedMotion } from 'framer-motion';
import type { ThreatEvent } from '@/types/api';
import type { Severity } from '@/types/security';
import { formatRelativeTime } from '@/lib/utils';

const WIDTH = 960;
const HEIGHT = 470;

const SEVERITY_FILL: Record<Severity, string> = {
  critical: 'hsl(var(--severity-critical))',
  high: 'hsl(var(--severity-high))',
  medium: 'hsl(var(--severity-medium))',
  low: 'hsl(var(--severity-low))',
  info: 'hsl(var(--severity-info))',
};

const SEVERITY_RADIUS: Record<Severity, number> = { critical: 7, high: 6, medium: 5, low: 4, info: 4 };
const SEVERITY_RANK: Record<Severity, number> = { info: 0, low: 1, medium: 2, high: 3, critical: 4 };

/** Detections newer than this get a pulse ring, so fresh activity stands out. */
const RECENT_MS = 60 * 60 * 1000;

// The country outlines ship with the bundle (Natural Earth 1:110m via
// world-atlas), so the map renders with no network access.
const topology = worldTopology as unknown as Topology<{ countries: GeometryCollection }>;
const countries = feature(topology, topology.objects.countries) as unknown as FeatureCollection;

/**
 * World map of ingested incidents.
 *
 * Only incidents whose source event reported coordinates are plotted; nothing
 * is geolocated, estimated or placed by region. Callers show how many
 * incidents could not be plotted so the map never implies completeness.
 */
export function ThreatMap({
  threats,
  selectedId,
  onSelect,
}: {
  threats: ThreatEvent[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const reduced = useReducedMotion() ?? false;

  const { path, project, graticule } = useMemo(() => {
    const projection = geoNaturalEarth1().fitExtent([[8, 8], [WIDTH - 8, HEIGHT - 8]], countries);
    return {
      path: geoPath(projection),
      project: (lng: number, lat: number) => projection([lng, lat]),
      graticule: geoGraticule10(),
    };
  }, []);

  const countryPaths = useMemo(
    () => countries.features.map((f, i) => ({ key: String(f.id ?? i), d: path(f) ?? '' })),
    [path]
  );

  // Draw lower severities first so critical markers sit on top.
  const markers = threats
    .filter((t): t is ThreatEvent & { lat: number; lng: number } => t.lat !== null && t.lng !== null)
    .map((t) => ({ threat: t, point: project(t.lng, t.lat) }))
    .filter((m): m is { threat: ThreatEvent & { lat: number; lng: number }; point: [number, number] } => m.point !== null)
    .sort((a, b) => SEVERITY_RANK[a.threat.severity] - SEVERITY_RANK[b.threat.severity]);

  const now = Date.now();

  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      className="h-auto w-full"
      role="group"
      aria-label={`World map with ${markers.length} incident${markers.length === 1 ? '' : 's'} at their reported locations`}
    >
      <path d={path(graticule) ?? ''} fill="none" stroke="hsl(var(--border))" strokeWidth={0.5} opacity={0.6} />
      <g>
        {countryPaths.map(({ key, d }) => (
          <path key={key} d={d} fill="hsl(var(--border))" stroke="hsl(var(--surface))" strokeWidth={0.6} />
        ))}
      </g>

      {markers.map(({ threat, point: [x, y] }) => {
        const r = SEVERITY_RADIUS[threat.severity];
        const fill = SEVERITY_FILL[threat.severity];
        const recent = threat.status === 'active' && now - new Date(threat.detectedAt).getTime() < RECENT_MS;
        const selected = threat.id === selectedId;
        const label = `${threat.title}, ${threat.severity}, ${[threat.region, threat.country].filter(Boolean).join(', ') || `${threat.lat}, ${threat.lng}`}, detected ${formatRelativeTime(threat.detectedAt)}`;

        return (
          <g
            key={threat.id}
            transform={`translate(${x} ${y})`}
            role="button"
            tabIndex={0}
            aria-label={label}
            aria-pressed={selected}
            className="cursor-pointer focus:outline-none [&:focus-visible>circle:last-child]:stroke-primary"
            onClick={() => onSelect(threat.id)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onSelect(threat.id);
              }
            }}
          >
            <title>{label}</title>
            {recent && !reduced && (
              <circle r={r} fill="none" stroke={fill} strokeWidth={2}>
                <animate attributeName="r" from={r} to={r * 3.2} dur="1.8s" repeatCount="indefinite" />
                <animate attributeName="opacity" from={0.8} to={0} dur="1.8s" repeatCount="indefinite" />
              </circle>
            )}
            <circle
              r={selected ? r + 3 : r}
              fill={fill}
              fillOpacity={threat.status === 'active' ? 0.9 : 0.35}
              stroke={selected ? 'hsl(var(--foreground))' : 'hsl(var(--surface))'}
              strokeWidth={selected ? 2.5 : 1.5}
            />
          </g>
        );
      })}
    </svg>
  );
}
