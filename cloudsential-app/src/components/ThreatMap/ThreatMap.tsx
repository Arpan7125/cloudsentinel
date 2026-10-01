import { useState, useEffect, useCallback, useRef } from 'react';
import { ComposableMap, Geographies, Geography, Marker, ZoomableGroup } from 'react-simple-maps';
import { motion, AnimatePresence } from 'framer-motion';
import type { ThreatEvent } from '../../data/threatEvents';
import {
  INITIAL_THREAT_EVENTS,
  SEVERITY_COLORS,
  generateRandomThreat,
} from '../../data/threatEvents';
import { ThreatTooltip } from './ThreatTooltip';
import { TimeRangeSelector, getMinutesForRange } from './TimeRangeSelector';
import type { TimeRange } from './TimeRangeSelector';
import { LiveModeToggle } from './LiveModeToggle';
import { ThreatFeed } from './ThreatFeed';
import {
  ShieldAlert,
  Activity,
  AlertTriangle,
  Flame,
  Zap,
  Globe2,
} from 'lucide-react';

const GEO_URL =
  'https://raw.githubusercontent.com/holtzy/D3-graph-gallery/master/DATA/world.geojson';

function StatCard({
  icon: Icon,
  label,
  value,
  color,
  glowColor,
}: {
  icon: React.ElementType;
  label: string;
  value: number;
  color: string;
  glowColor: string;
}) {
  return (
    <div
      className="flex items-center gap-3 px-4 py-3 rounded-xl"
      style={{
        background: 'rgba(13,20,36,0.85)',
        border: `1px solid ${glowColor}33`,
        boxShadow: `0 0 15px ${glowColor}11`,
        backdropFilter: 'blur(8px)',
      }}
    >
      <div
        className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0"
        style={{ background: `${glowColor}22`, border: `1px solid ${glowColor}44` }}
      >
        <Icon size={18} style={{ color }} />
      </div>
      <div>
        <div className="text-2xl font-bold font-mono stat-number" style={{ color }}>
          {value}
        </div>
        <div className="text-xs text-gray-500 leading-tight">{label}</div>
      </div>
    </div>
  );
}

export function ThreatMap() {
  const [allEvents, setAllEvents] = useState<ThreatEvent[]>(INITIAL_THREAT_EVENTS);
  const [timeRange, setTimeRange] = useState<TimeRange>('1hr');
  const [isLive, setIsLive] = useState(false);
  const [tooltipEvent, setTooltipEvent] = useState<ThreatEvent | null>(null);
  const [tooltipPos, setTooltipPos] = useState({ x: 0, y: 0 });
  const [newEventIds, setNewEventIds] = useState<Set<string>>(new Set());
  const liveIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Filter events by time range
  const filteredEvents = allEvents.filter((evt) => {
    const ageMs = Date.now() - evt.timestamp.getTime();
    return ageMs <= getMinutesForRange(timeRange) * 60 * 1000;
  });

  // Counts per range for display
  const counts: Record<TimeRange, number> = {
    '15min': allEvents.filter(e => Date.now() - e.timestamp.getTime() <= 15 * 60 * 1000).length,
    '1hr': allEvents.filter(e => Date.now() - e.timestamp.getTime() <= 60 * 60 * 1000).length,
    '6hr': allEvents.filter(e => Date.now() - e.timestamp.getTime() <= 360 * 60 * 1000).length,
    '24hr': allEvents.length,
  };

  // Severity breakdown
  const criticalCount = filteredEvents.filter(e => e.severity === 'critical').length;
  const highCount = filteredEvents.filter(e => e.severity === 'high').length;
  const mediumCount = filteredEvents.filter(e => e.severity === 'medium').length;
  const lowCount = filteredEvents.filter(e => e.severity === 'low').length;

  // Live mode interval
  const startLive = useCallback(() => {
    if (liveIntervalRef.current) clearInterval(liveIntervalRef.current);
    liveIntervalRef.current = setInterval(() => {
      const newThreat = generateRandomThreat();
      setAllEvents(prev => [newThreat, ...prev].slice(0, 200));
      setNewEventIds(prev => {
        const next = new Set(prev);
        next.add(newThreat.id);
        // Remove the "new" flag after 3s
        setTimeout(() => {
          setNewEventIds(p => {
            const n = new Set(p);
            n.delete(newThreat.id);
            return n;
          });
        }, 3000);
        return next;
      });
    }, 3000);
  }, []);

  const stopLive = useCallback(() => {
    if (liveIntervalRef.current) {
      clearInterval(liveIntervalRef.current);
      liveIntervalRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (isLive) startLive();
    else stopLive();
    return stopLive;
  }, [isLive, startLive, stopLive]);

  function handleMarkerHover(evt: ThreatEvent, e: React.MouseEvent) {
    setTooltipEvent(evt);
    setTooltipPos({ x: e.clientX, y: e.clientY });
  }

  function handleMarkerLeave() {
    setTooltipEvent(null);
  }

  function handleMouseMove(e: React.MouseEvent) {
    if (tooltipEvent) {
      setTooltipPos({ x: e.clientX, y: e.clientY });
    }
  }

  const markerRadius = (severity: ThreatEvent['severity']) => {
    return { low: 4, medium: 5, high: 6, critical: 7 }[severity];
  };

  return (
    <div className="min-h-screen cyber-grid-bg flex flex-col" onMouseMove={handleMouseMove}>
      {/* Header */}
      <header
        className="flex items-center justify-between px-6 py-4"
        style={{
          background: 'rgba(8,12,20,0.95)',
          borderBottom: '1px solid rgba(26,39,68,0.8)',
          backdropFilter: 'blur(12px)',
        }}
      >
        <div className="flex items-center gap-3">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center"
            style={{
              background: 'linear-gradient(135deg, rgba(0,212,255,0.2), rgba(124,58,237,0.2))',
              border: '1px solid rgba(0,212,255,0.3)',
            }}
          >
            <ShieldAlert size={22} style={{ color: '#00d4ff' }} />
          </div>
          <div>
            <div className="text-lg font-bold gradient-text tracking-wide">CloudSentinel</div>
            <div className="text-xs text-gray-500 -mt-0.5">Threat Intelligence Platform</div>
          </div>
        </div>

        {/* Live indicator */}
        <div className="flex items-center gap-2 text-xs">
          {isLive && (
            <motion.div
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 20 }}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-full"
              style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)' }}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-red-500 status-live" />
              <span className="text-red-400 font-medium">LIVE FEED</span>
            </motion.div>
          )}
          <div className="flex items-center gap-1.5 text-gray-400">
            <Globe2 size={13} />
            <span>{filteredEvents.length} active threats</span>
          </div>
        </div>
      </header>

      {/* Main content */}
      <main className="flex-1 flex flex-col gap-4 p-5">
        {/* Controls bar */}
        <div className="flex flex-wrap items-center gap-3">
          <TimeRangeSelector selected={timeRange} onChange={setTimeRange} counts={counts} />
          <LiveModeToggle isLive={isLive} onToggle={setIsLive} />

          {/* Severity legend */}
          <div
            className="flex items-center gap-3 px-4 py-2 rounded-xl ml-auto"
            style={{ background: 'rgba(13,20,36,0.85)', border: '1px solid rgba(26,39,68,0.8)' }}
          >
            {(['low', 'medium', 'high', 'critical'] as const).map(sev => (
              <div key={sev} className="flex items-center gap-1.5">
                <div
                  className="w-2.5 h-2.5 rounded-full"
                  style={{
                    background: SEVERITY_COLORS[sev],
                    boxShadow: `0 0 6px ${SEVERITY_COLORS[sev]}`,
                  }}
                />
                <span className="text-xs text-gray-400 capitalize">{sev}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Stats row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <StatCard icon={Flame} label="Critical Threats" value={criticalCount} color="#a855f7" glowColor="#a855f7" />
          <StatCard icon={AlertTriangle} label="High Severity" value={highCount} color="#ef4444" glowColor="#ef4444" />
          <StatCard icon={Zap} label="Medium Severity" value={mediumCount} color="#eab308" glowColor="#eab308" />
          <StatCard icon={Activity} label="Low Severity" value={lowCount} color="#22c55e" glowColor="#22c55e" />
        </div>

        {/* Map */}
        <div
          className="relative rounded-2xl overflow-hidden"
          style={{
            background: 'rgba(8,12,20,0.95)',
            border: '1px solid rgba(26,39,68,0.8)',
            boxShadow: '0 8px 40px rgba(0,0,0,0.5)',
          }}
        >
          {/* Scan line */}
          <div className="scan-line" />

          {/* Map header */}
          <div
            className="px-5 py-3 flex items-center justify-between"
            style={{ borderBottom: '1px solid rgba(26,39,68,0.6)' }}
          >
            <div className="flex items-center gap-2">
              <Globe2 size={15} style={{ color: '#00d4ff' }} />
              <span className="text-sm font-semibold text-white">Global Threat Map</span>
            </div>
            <div className="text-xs text-gray-500 font-mono">
              {filteredEvents.length} markers · {timeRange} window
            </div>
          </div>

          <ComposableMap
            projection="geoMercator"
            projectionConfig={{ scale: 140, center: [0, 20] }}
            style={{ width: '100%', height: '420px' }}
          >
            <ZoomableGroup zoom={1} minZoom={0.8} maxZoom={5}>
              {/* Ocean */}
              <rect x="-1000" y="-1000" width="3000" height="3000" fill="#060b16" />

              <Geographies geography={GEO_URL}>
                {({ geographies }: { geographies: any[] }) =>
                  geographies.map((geo: any) => (
                    <Geography
                      key={geo.rsmKey}
                      geography={geo}
                      style={{
                        default: { fill: '#0f1a2e', stroke: '#1a2744', strokeWidth: 0.5, outline: 'none' },
                        hover: { fill: '#152236', stroke: '#1e3054', strokeWidth: 0.5, outline: 'none' },
                        pressed: { fill: '#152236', outline: 'none' },
                      }}
                    />
                  ))
                }
              </Geographies>

              {/* Threat Markers */}
              {filteredEvents.map((event) => {
                const color = SEVERITY_COLORS[event.severity];
                const r = markerRadius(event.severity);
                const isNew = newEventIds.has(event.id);

                return (
                  <Marker key={event.id} coordinates={[event.lng, event.lat]}>
                    <g
                      onMouseEnter={(e) => handleMarkerHover(event, e as unknown as React.MouseEvent)}
                      onMouseLeave={handleMarkerLeave}
                      style={{ cursor: 'pointer' }}
                    >
                      {/* Outer pulse ring */}
                      {(isNew || event.severity === 'critical') && (
                        <motion.circle
                          r={r + 2}
                          fill="none"
                          stroke={color}
                          strokeWidth="1"
                          initial={{ r: r, opacity: 0.8 }}
                          animate={{ r: r + 12, opacity: 0 }}
                          transition={{
                            duration: isNew ? 1.0 : 2,
                            repeat: Infinity,
                            ease: 'easeOut',
                            repeatDelay: isNew ? 0 : 0.5,
                          }}
                        />
                      )}

                      {/* Medium pulse for high */}
                      {event.severity === 'high' && (
                        <motion.circle
                          r={r}
                          fill="none"
                          stroke={color}
                          strokeWidth="1"
                          animate={{ r: [r, r + 8], opacity: [0.6, 0] }}
                          transition={{ duration: 2.5, repeat: Infinity, ease: 'easeOut' }}
                        />
                      )}

                      {/* Subtle pulse for medium */}
                      {event.severity === 'medium' && (
                        <motion.circle
                          r={r}
                          fill="none"
                          stroke={color}
                          strokeWidth="0.8"
                          animate={{ r: [r, r + 5], opacity: [0.5, 0] }}
                          transition={{ duration: 3, repeat: Infinity, ease: 'easeOut' }}
                        />
                      )}

                      {/* NEW event burst animation */}
                      {isNew && (
                        <motion.circle
                          r={r}
                          fill={color}
                          initial={{ r: 0, opacity: 1 }}
                          animate={{ r: r + 16, opacity: 0 }}
                          transition={{ duration: 0.8, ease: 'easeOut' }}
                        />
                      )}

                      {/* Core dot */}
                      <motion.circle
                        r={r}
                        fill={color}
                        fillOpacity={0.9}
                        stroke={color}
                        strokeWidth="1.5"
                        strokeOpacity={0.6}
                        initial={isNew ? { scale: 0 } : { scale: 1 }}
                        animate={{ scale: 1 }}
                        transition={isNew ? { type: 'spring', stiffness: 300, damping: 15 } : {}}
                        style={{
                          filter: `drop-shadow(0 0 ${r + 2}px ${color})`,
                        }}
                      />

                      {/* Inner glow */}
                      <circle
                        r={r * 0.4}
                        fill="white"
                        fillOpacity={0.5}
                      />
                    </g>
                  </Marker>
                );
              })}
            </ZoomableGroup>
          </ComposableMap>

          {/* Map overlay: zoom hint */}
          <div
            className="absolute bottom-3 right-4 text-xs text-gray-600 font-mono"
          >
            Scroll to zoom · Drag to pan
          </div>
        </div>

        {/* Threat Feed */}
        <ThreatFeed events={filteredEvents} />
      </main>

      {/* Tooltip */}
      <ThreatTooltip event={tooltipEvent} x={tooltipPos.x} y={tooltipPos.y} />
    </div>
  );
}
