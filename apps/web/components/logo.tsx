import { cn } from '@dentclinic/ui';

export function Logo({ className, inverted = false }: { className?: string; inverted?: boolean }) {
  return (
    <div className={cn('flex items-center gap-2.5', className)}>
      <svg viewBox="0 0 64 64" className="size-8 shrink-0" aria-hidden>
        <rect width="64" height="64" rx="14" fill={inverted ? '#1a3a69' : '#14335f'} />
        <path
          d="M22 16c-5 0-8 4-8 9 0 6 3 9 4 15 1 5 2 9 5 9s3-5 4-9c1-3 2-5 5-5s4 2 5 5c1 4 1 9 4 9s4-4 5-9c1-6 4-9 4-15 0-5-3-9-8-9-4 0-6 2-10 2s-6-2-10-2z"
          fill="none"
          stroke="#c9a24a"
          strokeWidth="3.5"
          strokeLinejoin="round"
        />
      </svg>
      <span className={cn('text-base font-semibold tracking-tight', inverted ? 'text-white' : 'text-primary')} dir="ltr">
        DentClinic <span className="text-accent">AI</span> DZ
      </span>
    </div>
  );
}
