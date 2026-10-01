import { motion } from 'framer-motion';

export type TimeRange = '15min' | '1hr' | '6hr' | '24hr';

interface TimeRangeSelectorProps {
  selected: TimeRange;
  onChange: (range: TimeRange) => void;
  counts: Record<TimeRange, number>;
}

const RANGES: { value: TimeRange; label: string; minutes: number }[] = [
  { value: '15min', label: '15 min', minutes: 15 },
  { value: '1hr', label: '1 hr', minutes: 60 },
  { value: '6hr', label: '6 hr', minutes: 360 },
  { value: '24hr', label: '24 hr', minutes: 1440 },
];

export function TimeRangeSelector({ selected, onChange, counts }: TimeRangeSelectorProps) {
  return (
    <div className="flex items-center gap-1 p-1 rounded-xl" style={{ background: 'rgba(13,20,36,0.9)', border: '1px solid rgba(26,39,68,0.8)' }}>
      {RANGES.map((range) => {
        const isActive = selected === range.value;
        return (
          <motion.button
            key={range.value}
            onClick={() => onChange(range.value)}
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.97 }}
            className="relative px-3 py-1.5 rounded-lg text-xs font-medium transition-all duration-200 flex items-center gap-1.5"
            style={{
              background: isActive
                ? 'linear-gradient(135deg, rgba(0, 212, 255, 0.15), rgba(124, 58, 237, 0.15))'
                : 'transparent',
              color: isActive ? '#00d4ff' : '#64748b',
              border: isActive ? '1px solid rgba(0,212,255,0.3)' : '1px solid transparent',
            }}
          >
            {range.label}
            <span
              className="text-xs px-1 py-0.5 rounded font-mono"
              style={{
                background: isActive ? 'rgba(0,212,255,0.15)' : 'rgba(100,116,139,0.1)',
                color: isActive ? '#00d4ff' : '#475569',
                fontSize: '10px',
              }}
            >
              {counts[range.value]}
            </span>
          </motion.button>
        );
      })}
    </div>
  );
}

export function getMinutesForRange(range: TimeRange): number {
  const map: Record<TimeRange, number> = {
    '15min': 15,
    '1hr': 60,
    '6hr': 360,
    '24hr': 1440,
  };
  return map[range];
}
