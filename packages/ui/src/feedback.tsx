import { AlertCircle, CheckCircle2, Info } from 'lucide-react';
import * as React from 'react';
import { cn } from './utils';

export const Skeleton = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn('animate-pulse rounded-md bg-muted', className)} aria-hidden {...props} />
);

export const Separator = ({ className }: { className?: string }) => <div role="separator" className={cn('h-px w-full bg-border', className)} />;

const alertStyles = {
  info: 'border-primary/30 bg-primary/5 text-foreground',
  success: 'border-success/30 bg-success/10 text-foreground',
  error: 'border-destructive/40 bg-destructive/10 text-destructive',
};
const alertIcons = { info: Info, success: CheckCircle2, error: AlertCircle };

export function Alert({ variant = 'info', className, children }: { variant?: keyof typeof alertStyles; className?: string; children: React.ReactNode }) {
  const Icon = alertIcons[variant];
  return (
    <div role={variant === 'error' ? 'alert' : 'status'} className={cn('flex items-start gap-2 rounded-md border p-3 text-sm', alertStyles[variant], className)}>
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

export function EmptyState({ icon: Icon, title, children }: { icon?: React.ComponentType<{ className?: string }>; title: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-10 text-center">
      {Icon && <Icon className="size-8 text-muted-foreground" />}
      <p className="text-sm font-medium">{title}</p>
      {children}
    </div>
  );
}
