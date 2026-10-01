import { motion } from 'framer-motion';
import { Radio, Wifi } from 'lucide-react';

interface LiveModeToggleProps {
  isLive: boolean;
  onToggle: (value: boolean) => void;
}

export function LiveModeToggle({ isLive, onToggle }: LiveModeToggleProps) {
  return (
    <motion.button
      onClick={() => onToggle(!isLive)}
      whileHover={{ scale: 1.03 }}
      whileTap={{ scale: 0.97 }}
      className="flex items-center gap-2.5 px-4 py-2 rounded-xl text-sm font-medium transition-all duration-300"
      style={{
        background: isLive
          ? 'linear-gradient(135deg, rgba(239, 68, 68, 0.2), rgba(239, 68, 68, 0.1))'
          : 'rgba(13, 20, 36, 0.9)',
        border: isLive ? '1px solid rgba(239,68,68,0.5)' : '1px solid rgba(26,39,68,0.8)',
        color: isLive ? '#ef4444' : '#64748b',
        boxShadow: isLive ? '0 0 20px rgba(239,68,68,0.2)' : 'none',
      }}
    >
      {/* Toggle track */}
      <div
        className="relative w-10 h-5 rounded-full transition-all duration-300 flex-shrink-0"
        style={{
          background: isLive
            ? 'linear-gradient(135deg, #ef4444, #dc2626)'
            : 'rgba(26,39,68,0.9)',
          border: '1px solid',
          borderColor: isLive ? '#ef4444' : 'rgba(26,39,68,0.8)',
        }}
      >
        <motion.div
          className="absolute top-0.5 w-4 h-4 rounded-full"
          style={{ background: isLive ? '#fff' : '#475569' }}
          animate={{ left: isLive ? '50%' : '2px' }}
          transition={{ type: 'spring', stiffness: 400, damping: 25 }}
        />
      </div>

      {/* Icon & label */}
      <div className="flex items-center gap-1.5">
        {isLive ? (
          <>
            <Wifi size={14} className="flex-shrink-0" />
            <span>LIVE</span>
            <span
              className="w-2 h-2 rounded-full flex-shrink-0"
              style={{
                background: '#ef4444',
                animation: 'status-blink 1s ease-in-out infinite',
                boxShadow: '0 0 6px #ef4444',
              }}
            />
          </>
        ) : (
          <>
            <Radio size={14} className="flex-shrink-0" />
            <span>Live Mode</span>
          </>
        )}
      </div>
    </motion.button>
  );
}
