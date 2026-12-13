export function CarArt({ color, number, className = 'h-16 w-28' }: { color: string; number: number; className?: string }) {
  return (
    <svg
      viewBox="-34 -20 68 40"
      className={className}
      style={{ filter: `drop-shadow(0 0 14px ${color}99)` }}
      role="img"
      aria-label={`Car number ${number}`}
    >
      <defs>
        <linearGradient id={`car-body-${number}`} x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor={color} stopOpacity="0.5" />
          <stop offset="0.55" stopColor={color} />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0.9" />
        </linearGradient>
      </defs>
      <rect x="-26" y="-13" width="52" height="26" rx="8" fill={`url(#car-body-${number})`} />
      <rect x="-22" y="-13" width="44" height="5" rx="2.5" fill="#ffffff" opacity="0.2" />
      <rect x="-10" y="-9.5" width="21" height="19" rx="5.5" fill="#080c18" />
      <rect x="2" y="-8" width="7.5" height="16" rx="3" fill="#9cc8ff" opacity="0.38" />
      <rect x="-27.5" y="-14" width="5.5" height="28" rx="2" fill="#000000" opacity="0.5" />
      <rect x="23" y="-11" width="3" height="5.5" rx="1" fill="#fff7d6" />
      <rect x="23" y="5.5" width="3" height="5.5" rx="1" fill="#fff7d6" />
      <rect x="-26.5" y="-11" width="2.4" height="5.5" fill="#ef4444" />
      <rect x="-26.5" y="5.5" width="2.4" height="5.5" fill="#ef4444" />
      <text
        x="-3.5"
        y="3.3"
        textAnchor="middle"
        fontSize="9.5"
        fontWeight="800"
        fill="#ffffff"
        opacity="0.92"
        fontFamily="Sora, system-ui, sans-serif"
      >
        {number}
      </text>
    </svg>
  );
}
