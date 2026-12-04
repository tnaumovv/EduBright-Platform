import * as ProgressPrimitive from '@radix-ui/react-progress';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

export function Progress({ value, className, ...props }: ComponentProps<typeof ProgressPrimitive.Root>) {
  return <ProgressPrimitive.Root data-slot="progress" value={value} max={100}
    className={cn('upload-progress', className)} {...props}>
    <ProgressPrimitive.Indicator data-slot="progress-indicator"
      style={value == null ? undefined : { transform: `translateX(-${100 - value}%)` }} />
  </ProgressPrimitive.Root>;
}
