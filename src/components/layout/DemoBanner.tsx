import { FlaskConical, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useDemoStatus, useSendSampleEvent } from '@/hooks/useApi';

/** Shown on every page of the public demo, so sample rows are never taken for real ones. */
export function DemoBanner() {
  const { data: demo } = useDemoStatus();
  const send = useSendSampleEvent();
  if (!demo?.enabled) return null;

  return (
    <div
      role="note"
      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-info/25 bg-info-soft px-4 py-2 text-xs text-info"
    >
      <p className="flex items-start gap-2 leading-relaxed">
        <FlaskConical className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>
          <strong className="font-semibold">Demo with sample data.</strong> This copy is yours alone and is deleted
          after {demo.idleMinutes ?? 30} minutes without use, or after 2 hours.
        </span>
      </p>
      <Button size="sm" variant="outline" className="h-7 gap-1.5 text-xs" onClick={() => send.mutate()} disabled={send.isPending}>
        <Send className="h-3.5 w-3.5" aria-hidden="true" />
        Send a sample cloud finding
      </Button>
    </div>
  );
}
