import { motion, AnimatePresence } from 'framer-motion';
import { formatDistanceToNow } from 'date-fns';
import type { ThreatEvent } from '../../data/threatEvents';
import { SEVERITY_COLORS, SEVERITY_BG, THREAT_TYPE_ICONS } from '../../data/threatEvents';

interface ThreatFeedProps {
  events: ThreatEvent[];
}

function SeverityBadge({ severity }: { severity: ThreatEvent['severity'] }) {
  return (
    <span
      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold uppercase tracking-wide"
      style={{
        background: SEVERITY_BG[severity],
        color: SEVERITY_COLORS[severity],
        border: `1px solid ${SEVERITY_COLORS[severity]}44`,
      }}
    >
      <span
        className="w-1.5 h-1.5 rounded-full inline-block"
        style={{ background: SEVERITY_COLORS[severity] }}
      />
      {severity}
    </span>
  );
}

function TrustBar({ score }: { score: number }) {
  const color =
    score < 20 ? '#ef4444' :
    score < 40 ? '#f97316' :
    score < 60 ? '#eab308' :
    score < 80 ? '#3b82f6' : '#22c55e';

  return (
    <div className="flex items-center gap-2">
      <div className="w-16 h-1.5 rounded-full overflow-hidden" style={{ background: 'rgba(26,39,68,0.9)' }}>
        <div
          className="h-full rounded-full"
          style={{ width: `${score}%`, background: color, transition: 'width 0.5s ease' }}
        />
      </div>
      <span className="font-mono text-xs font-medium" style={{ color, minWidth: '24px' }}>
        {score}
      </span>
    </div>
  );
}

export function ThreatFeed({ events }: ThreatFeedProps) {
  const displayed = [...events].sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime()).slice(0, 20);

  return (
    <div
      className="rounded-2xl overflow-hidden"
      style={{
        background: 'rgba(13,20,36,0.85)',
        border: '1px solid rgba(26,39,68,0.8)',
        backdropFilter: 'blur(12px)',
      }}
    >
      {/* Header */}
      <div
        className="px-5 py-3 flex items-center justify-between"
        style={{ borderBottom: '1px solid rgba(26,39,68,0.8)' }}
      >
        <div className="flex items-center gap-2.5">
          <div
            className="w-2 h-2 rounded-full"
            style={{ background: '#00d4ff', boxShadow: '0 0 8px #00d4ff' }}
          />
          <span className="text-sm font-semibold text-white">Threat Feed</span>
          <span
            className="text-xs px-2 py-0.5 rounded-full font-mono"
            style={{ background: 'rgba(0,212,255,0.1)', color: '#00d4ff', border: '1px solid rgba(0,212,255,0.2)' }}
          >
            {displayed.length} events
          </span>
        </div>
        <span className="text-xs text-gray-500">Most recent first · auto-updating</span>
      </div>

      {/* Table */}
      <div style={{ maxHeight: '340px', overflowY: 'auto' }}>
        <table className="w-full text-xs">
          <thead>
            <tr style={{ background: 'rgba(17,24,39,0.5)', borderBottom: '1px solid rgba(26,39,68,0.6)' }}>
              <th className="text-left py-2.5 px-4 text-gray-500 font-medium uppercase tracking-wider">Severity</th>
              <th className="text-left py-2.5 px-4 text-gray-500 font-medium uppercase tracking-wider">Type</th>
              <th className="text-left py-2.5 px-4 text-gray-500 font-medium uppercase tracking-wider hidden sm:table-cell">Source IP</th>
              <th className="text-left py-2.5 px-4 text-gray-500 font-medium uppercase tracking-wider hidden md:table-cell">Target</th>
              <th className="text-left py-2.5 px-4 text-gray-500 font-medium uppercase tracking-wider hidden lg:table-cell">Region</th>
              <th className="text-left py-2.5 px-4 text-gray-500 font-medium uppercase tracking-wider">Trust</th>
              <th className="text-left py-2.5 px-4 text-gray-500 font-medium uppercase tracking-wider">Time</th>
            </tr>
          </thead>
          <tbody>
            <AnimatePresence initial={false}>
              {displayed.map((event, idx) => (
                <motion.tr
                  key={event.id}
                  initial={{ opacity: 0, x: 40, backgroundColor: `${SEVERITY_COLORS[event.severity]}22` }}
                  animate={{ opacity: 1, x: 0, backgroundColor: 'transparent' }}
                  exit={{ opacity: 0, x: -20 }}
                  transition={{ duration: 0.35, delay: idx === 0 ? 0 : 0, ease: 'easeOut' }}
                  className="threat-row"
                  style={{
                    borderBottom: '1px solid rgba(26,39,68,0.4)',
                  }}
                >
                  <td className="py-2.5 px-4">
                    <SeverityBadge severity={event.severity} />
                  </td>
                  <td className="py-2.5 px-4">
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm">{THREAT_TYPE_ICONS[event.type]}</span>
                      <span className="text-gray-300 font-medium truncate max-w-[120px]">{event.type}</span>
                    </div>
                  </td>
                  <td className="py-2.5 px-4 hidden sm:table-cell">
                    <span className="font-mono text-red-400">{event.sourceIp}</span>
                  </td>
                  <td className="py-2.5 px-4 hidden md:table-cell">
                    <span className="font-mono text-cyan-400 truncate max-w-[140px] block">
                      {event.targetWorkload}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 hidden lg:table-cell">
                    <span className="font-mono text-blue-400 text-xs">{event.region}</span>
                  </td>
                  <td className="py-2.5 px-4">
                    <TrustBar score={event.trustScore} />
                  </td>
                  <td className="py-2.5 px-4">
                    <span className="text-gray-400">
                      {formatDistanceToNow(event.timestamp, { addSuffix: true })}
                    </span>
                  </td>
                </motion.tr>
              ))}
            </AnimatePresence>
          </tbody>
        </table>
      </div>
    </div>
  );
}
