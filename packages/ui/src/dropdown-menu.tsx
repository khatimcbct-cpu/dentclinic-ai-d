'use client';
import { DropdownMenu as Primitive } from 'radix-ui';
import * as React from 'react';
import { cn } from './utils';

export const DropdownMenu = Primitive.Root;
export const DropdownMenuTrigger = Primitive.Trigger;
export const DropdownMenuGroup = Primitive.Group;
export const DropdownMenuRadioGroup = Primitive.RadioGroup;

export function DropdownMenuContent({ className, sideOffset = 6, ...props }: React.ComponentProps<typeof Primitive.Content>) {
  return (
    <Primitive.Portal>
      <Primitive.Content
        sideOffset={sideOffset}
        className={cn('z-50 min-w-48 overflow-hidden rounded-md border bg-popover p-1 text-popover-foreground shadow-md', className)}
        {...props}
      />
    </Primitive.Portal>
  );
}

const itemClass =
  'relative flex cursor-pointer select-none items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-none transition-colors focus:bg-muted data-[disabled]:pointer-events-none data-[disabled]:opacity-50 [&_svg]:size-4';

export const DropdownMenuItem = ({ className, ...props }: React.ComponentProps<typeof Primitive.Item>) => (
  <Primitive.Item className={cn(itemClass, className)} {...props} />
);
export const DropdownMenuRadioItem = ({ className, children, ...props }: React.ComponentProps<typeof Primitive.RadioItem>) => (
  <Primitive.RadioItem className={cn(itemClass, 'ps-7', className)} {...props}>
    <span className="absolute start-2 flex size-3.5 items-center justify-center">
      <Primitive.ItemIndicator>
        <span className="block size-2 rounded-full bg-primary" />
      </Primitive.ItemIndicator>
    </span>
    {children}
  </Primitive.RadioItem>
);
export const DropdownMenuLabel = ({ className, ...props }: React.ComponentProps<typeof Primitive.Label>) => (
  <Primitive.Label className={cn('px-2 py-1.5 text-xs font-semibold text-muted-foreground', className)} {...props} />
);
export const DropdownMenuSeparator = ({ className, ...props }: React.ComponentProps<typeof Primitive.Separator>) => (
  <Primitive.Separator className={cn('-mx-1 my-1 h-px bg-border', className)} {...props} />
);
