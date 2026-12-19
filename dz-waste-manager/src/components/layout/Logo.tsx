export function LogoMark({ className = 'size-9' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden>
      <rect width="64" height="64" rx="14" fill="url(#lg)" />
      <defs>
        <linearGradient id="lg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#4ade80" />
          <stop offset="1" stopColor="#15803d" />
        </linearGradient>
      </defs>
      <path d="M20 24h24l-2.5 26a3 3 0 0 1-3 2.7H25.5a3 3 0 0 1-3-2.7L20 24z" fill="#fff" fillOpacity=".95" />
      <rect x="17" y="18" width="30" height="5" rx="2.5" fill="#fff" />
      <rect x="27" y="13" width="10" height="5" rx="2" fill="#fff" />
      <path d="M32 29c-4.5 3.4-6.5 6.6-6.5 9.6a6.5 6.5 0 0 0 13 0c0-3-2-6.2-6.5-9.6z" fill="#15803d" />
    </svg>
  );
}
