import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from 'recharts';
import type { ThreatTimelinePoint } from '@/types/security';

interface ThreatChartProps {
  data: ThreatTimelinePoint[];
}

/**
 * Recharts takes colours as SVG paint strings, not class names, so each series
 * reads the severity token directly. `hsl(var(--severity-*))` resolves at paint
 * time, which means the chart follows the theme like everything else — these
 * were previously hardcoded hex values that would not have.
 */
const SERIES = [
  { key: 'critical', color: 'hsl(var(--severity-critical))' },
  { key: 'high', color: 'hsl(var(--severity-high))' },
  { key: 'medium', color: 'hsl(var(--severity-medium))' },
  { key: 'low', color: 'hsl(var(--severity-low))' },
] as const;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function CustomTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border border-border bg-surface p-3 text-xs shadow-raised">
      <p className="mb-2 font-semibold text-foreground">{label}</p>
      {payload.map((entry: { name: string; value: number; color: string }) => (
        <div key={entry.name} className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 capitalize text-foreground-muted">
            <span
              className="h-2 w-2 rounded-full"
              // Runtime paint value supplied by Recharts; not expressible as a class.
              style={{ background: entry.color }}
            />
            {entry.name}
          </span>
          <span className="font-mono font-semibold tabular-nums text-foreground">{entry.value}</span>
        </div>
      ))}
    </div>
  );
}

export function ThreatChart({ data }: ThreatChartProps) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={data} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
        <defs>
          {SERIES.map(({ key, color }) => (
            <linearGradient key={key} id={`gradient-${key}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor={color} stopOpacity={0.25} />
              <stop offset="95%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          ))}
        </defs>

        <CartesianGrid strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="date" tick={{ fontSize: 13, fill: 'hsl(var(--foreground-muted))' }} tickLine={false} axisLine={false} />
        {/* allowDecimals=false: these are counts of incidents, so a "2.5" tick
            would imply a precision the data does not have. */}
        <YAxis tick={{ fontSize: 13, fill: 'hsl(var(--foreground-muted))' }} tickLine={false} axisLine={false} allowDecimals={false} />
        <Tooltip content={<CustomTooltip />} />
        <Legend formatter={(value) => <span className="text-sm capitalize text-foreground-muted">{value}</span>} />

        {SERIES.map(({ key, color }) => (
          <Area
            key={key}
            type="monotone"
            dataKey={key}
            stroke={color}
            strokeWidth={2}
            fill={`url(#gradient-${key})`}
            dot={false}
            activeDot={{ r: 4, strokeWidth: 0 }}
          />
        ))}
      </AreaChart>
    </ResponsiveContainer>
  );
}
