// Ember's mark: a flat orange flame. `tile` draws it on the dark macOS-style app-icon squircle.
export const FLAME_PATH =
  "M12 2.2c.5 3.1-1.3 4.9-3 6.7C7.3 10.6 6 12.4 6 14.9 6 18.4 8.7 21 12 21s6-2.6 6-6.1c0-2.4-1.1-4.2-2.4-5.6-.2 1.6-.9 2.8-2.1 3.4.5-3.9-.6-7.4-1.5-9.5Z";
export const FLAME_INNER = "M12 21c-1.9 0-3.3-1.4-3.3-3.3 0-1.6 1-2.6 2-3.6.6-.6 1.1-1.3 1.3-2.2 1.6 1.2 3.3 3 3.3 5.8 0 1.9-1.4 3.3-3.3 3.3Z";

export function Logo({ size = 18, tile = false }: { size?: number; tile?: boolean }) {
  if (tile)
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
        <rect x="0.5" y="0.5" width="23" height="23" rx="5.4" fill="#232325" />
        <g transform="translate(3.6 3.4) scale(0.7)">
          <path d={FLAME_PATH} fill="#ff9f0a" />
          <path d={FLAME_INNER} fill="#ffd60a" />
        </g>
      </svg>
    );
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <path d={FLAME_PATH} fill="#ff9f0a" />
      <path d={FLAME_INNER} fill="#ffd60a" />
    </svg>
  );
}
