import { HeartPulse } from 'lucide-react';
import appleHealthIcon from '@/assets/apple-health.webp';
import { healthBrand } from '@/app/healthBrand';
import { cn } from '@/lib/cn';

/**
 * The health store's mark: Apple Health's own icon on iPhone (as Apple allows for apps that
 * read it), a plain heart tile on Android (no Google artwork in the app).
 */
export function HealthIcon({ size, className }: { size: number; className?: string }) {
  const style = { width: size, height: size };
  if (healthBrand().android) {
    return (
      <span
        aria-hidden
        style={style}
        className={cn(
          'flex shrink-0 items-center justify-center rounded-[22.5%] bg-surface-2 text-lime',
          className,
        )}
        data-health-icon="android"
      >
        <HeartPulse style={{ width: size * 0.55, height: size * 0.55 }} />
      </span>
    );
  }
  return (
    <img
      src={appleHealthIcon}
      alt=""
      width={size}
      height={size}
      style={style}
      className={cn('shrink-0 rounded-[22.5%]', className)}
      data-apple-health-icon
    />
  );
}
