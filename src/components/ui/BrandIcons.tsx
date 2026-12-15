import { Aperture, type LucideProps } from 'lucide-react';
import { forwardRef } from 'react';
import { MARK_LIME, MARK_WHITE } from '@/app/brandPaths';

/**
 * Macrotrophy AI's icon: an aperture (owner, 15 December 2026, replacing the sparkle). One
 * component, so every AI entry point stays the same.
 */
export const AiIcon = forwardRef<SVGSVGElement, LucideProps>(function AiIcon(props, ref) {
  return <Aperture ref={ref} {...props} />;
});

/** The four-point star beside the M (owner's Pro artwork). */
const STAR = 'M44 -54 L46.8 -46.8 L54 -44 L46.8 -41.2 L44 -34 L41.2 -41.2 L34 -44 L41.2 -46.8 Z';

/**
 * Pro's icon: the Macrotrophy logo, the M holding its Y, with the star (owner's artwork,
 * 15 December 2026, replacing the crown). The M and Y are the brand's own traced shapes
 * (`brandPaths.ts`), in one colour so the icon takes the colour of the text around it.
 */
export const ProIcon = forwardRef<SVGSVGElement, LucideProps>(function ProIcon(
  { size = 24, className, color = 'currentColor', strokeWidth: _stroke, absoluteStrokeWidth: _abs, ...rest },
  ref,
) {
  return (
    <svg
      ref={ref}
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="-50 -60 106 106"
      fill={color}
      className={['lucide', className].filter(Boolean).join(' ')}
      aria-hidden={rest['aria-label'] ? undefined : true}
      {...rest}
    >
      <path d={MARK_WHITE} />
      <path d={MARK_LIME} />
      <path d={STAR} />
    </svg>
  );
});
