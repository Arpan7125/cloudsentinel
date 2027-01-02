import { Button } from '@/components/ui/button';
import { useDemoStatus, useSendSampleEvent } from '@/hooks/useApi';
import { cn } from '@/lib/utils';

/** Shown on every page of the public demo, so sample rows are never taken for real ones. */
export function DemoBanner({ className }: { className?: string }) {
  const { data: demo } = useDemoStatus();
  const send = useSendSampleEvent();
  if (!demo?.enabled) return null;

  return (
    <div role="note" className={cn('min-w-0 items-center gap-4 text-sm', className)}>
      <Button size="sm" className="h-9 shrink-0 text-sm" onClick={() => send.mutate()} disabled={send.isPending}>
        Send a sample finding
      </Button>
      <p className="min-w-0 leading-snug text-foreground-muted">
        <strong className="font-medium text-foreground">Sample data.</strong> Your own copy, deleted after {demo.idleMinutes ?? 30} idle minutes or 2 hours.
      </p>
    </div>
  );
}
