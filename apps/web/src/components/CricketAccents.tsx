interface AccentProps {
  className?: string;
}

/**
 * Minimalist seam-ball icon accent (subtle cricket broadcast motif).
 */
export function SeamBallIcon({ className = 'h-3.5 w-3.5' }: AccentProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.8" />
      <path
        d="M6.2 6.8c3.2 2.4 8.4 7.6 11.6 10.4"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeDasharray="1.8 2.1"
      />
      <path
        d="M7.5 5.4c3.2 2.4 8.4 7.6 11.6 10.4"
        stroke="currentColor"
        strokeWidth="1.1"
        strokeLinecap="round"
        opacity="0.65"
      />
    </svg>
  );
}

/**
 * Minimalist willow bat icon accent.
 */
export function CricketBatIcon({ className = 'h-3.5 w-3.5' }: AccentProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M14.5 5.5l4 4L10 18a2 2 0 0 1-2.83 0l-1.17-1.17a2 2 0 0 1 0-2.83l8.5-8.5z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <path
        d="M16.5 7.5L20 4"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * Minimalist three-stumps + bails wicket accent.
 */
export function StumpsIcon({ className = 'h-3.5 w-3.5' }: AccentProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M7 6v14M12 6v14M17 6v14"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path
        d="M6.2 5.5h5M12.8 5.5h5"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}
