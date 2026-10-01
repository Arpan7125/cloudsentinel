import { motion, AnimatePresence } from 'framer-motion';
import { formatDistanceToNow } from 'date-fns';
import type { ThreatEvent } from '../../data/threatEvents';
import { SEVERITY_COLORS, THREAT_TYPE_ICONS } from '../../data/threatEvents';

interface ThreatTooltipProps {
  event: ThreatEvent | null;
  x: number;
  y: number;
}

export function ThreatTooltip({ event, x, y }: ThreatTooltipProps) {
  const getTrustScoreColor = (score: number) => {
    if (score < 20) return '#ef4444';
    if (score < 40) return '#f97316';
    if (score < 60) return '#eab308';
    if (score < 80) return '#3b82f6';
    return '#22c55e';
  };

  const getTrustLabel = (score: number) => {
    if (score < 20) return 'Untrusted';
    if (score < 40) return 'Suspicious';
    if (score < 60) return 'Uncertain';
    if (score < 80) return 'Trusted';
    return 'Verified';
  };

  return (
    <AnimatePresence>
      {event && (
        <motion.div
          key={event.id}
          initial={{ opacity: 0, scale: 0.85, y: -8 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.85, y: -8 }}
          transition={{ duration: 0.18, ease: 'easeOut' }}
          className="threat-tooltip"
          style={{
            position: 'fixed',
            left: x + 16,
            top: y - 20,
            zIndex: 9999,
            pointerEvents: 'none',
            maxWidth: 280,
          }}
        >
          <div
            style={{
              background: 'rgba(8, 12, 20, 0.96)',
              border: `1px solid ${SEVERITY_COLORS[event.severity]}`,
              borderRadius: 12,
              padding: '14px 16px',
              boxShadow: `0 8px 32px rgba(0,0,0,0.6), 0 0 20px ${SEVERITY_COLORS[event.severity]}33`,
            }}
          >
            {/* Header */}
            <div className="flex items-center gap-2 mb-3">
              <span className="text-lg">{THREAT_TYPE_ICONS[event.type]}</span>
              <div>
                <div className="text-xs font-mono text-gray-400 uppercase tracking-wider">
                  {event.severity} severity
                </div>
                <div className="text-sm font-semibold text-white leading-tight">
                  {event.type}
                </div>
              </div>
              <div
                className="ml-auto w-2 h-2 rounded-full flex-shrink-0"
                style={{
                  background: SEVERITY_COLORS[event.severity],
                  boxShadow: `0 0 8px ${SEVERITY_COLORS[event.severity]}`,
                }}
              />
            </div>

            <div className="space-y-2 text-xs">
              {/* Source IP */}
              <div className="flex justify-between items-center">
                <span className="text-gray-500">Source IP</span>
                <span className="font-mono text-red-400">{event.sourceIp}</span>
              </div>

              {/* Target */}
              <div className="flex justify-between items-center">
                <span className="text-gray-500">Target</span>
                <span className="font-mono text-cyan-400 truncate ml-2 max-w-[150px]">
                  {event.targetWorkload}
                </span>
              </div>

              {/* Region */}
              <div className="flex justify-between items-center">
                <span className="text-gray-500">Region</span>
                <span className="font-mono text-blue-400">{event.region}</span>
              </div>

              {/* Trust Score */}
              <div className="flex justify-between items-center">
                <span className="text-gray-500">Trust Score</span>
                <div className="flex items-center gap-1.5">
                  <div className="w-16 h-1.5 bg-gray-700 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${event.trustScore}%`,
                        background: getTrustScoreColor(event.trustScore),
                      }}
                    />
                  </div>
                  <span
                    className="font-semibold"
                    style={{ color: getTrustScoreColor(event.trustScore) }}
                  >
                    {event.trustScore}
                  </span>
                  <span className="text-gray-500">
                    · {getTrustLabel(event.trustScore)}
                  </span>
                </div>
              </div>

              {/* Timestamp */}
              <div
                className="flex justify-between items-center pt-2 mt-2"
                style={{ borderTop: '1px solid rgba(26, 39, 68, 0.8)' }}
              >
                <span className="text-gray-500">Detected</span>
                <span className="text-gray-300">
                  {formatDistanceToNow(event.timestamp, { addSuffix: true })}
                </span>
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
