import { cn } from '@/lib/utils';

/** Shared styling for text inputs and selects in the create forms. */
export const fieldClass = cn(
  'w-full rounded-md border border-border bg-surface-sunken px-3 py-2 text-xs text-foreground',
  'placeholder:text-foreground-subtle focus-visible:border-primary focus-visible:outline-none',
  'disabled:cursor-not-allowed disabled:opacity-60'
);
