/** The mark: a balance seen from the front. */
export function BalanceMark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 32 32" fill="currentColor" aria-hidden="true">
      <rect width="32" height="32" rx="8" />
      <path fill="#a9d6f7" d="M5 9.5h9a4.5 4.5 0 0 1-9 0zM18 13.5h9a4.5 4.5 0 0 1-9 0z" />
      <path fill="none" stroke="#a9d6f7" strokeWidth="2" strokeLinecap="round" d="M9.5 15.5l13 3.5M16 17.5V25M10.5 25.5h11" />
    </svg>
  );
}
