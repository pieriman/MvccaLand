export type ViewportLayoutMode = 'desktop' | 'mobile-portrait' | 'mobile-landscape';

/**
 * Classifies the active HUD layout mode cleanly into Desktop, Mobile Portrait, or Mobile Landscape.
 * Desktop (>= 900px non-touch) keeps the full horizontal HUD completely unchanged.
 * Smartphones / compact touch screens switch between a 2-row Portrait layout and a
 * thin top bar + left/right vertical edge-rail Landscape layout (ZERO hamburger menu).
 */
export function classifyViewportMode(
  width: number,
  height: number,
  isTouch: boolean
): ViewportLayoutMode {
  const safeW = Number.isFinite(width) && width > 0 ? width : 1280;
  const safeH = Number.isFinite(height) && height > 0 ? height : 720;

  const isMobileLike =
    safeW < 900 ||
    (safeH <= 460 && safeW < 1024) ||
    (isTouch && (safeW < 1024 || safeH < 560));

  if (!isMobileLike) return 'desktop';
  return safeH >= safeW ? 'mobile-portrait' : 'mobile-landscape';
}

/**
 * Resolves the active screen orientation angle in degrees normalized to 0 | 90 | 180 | 270.
 */
export function readScreenOrientationAngle(): 0 | 90 | 180 | 270 {
  if (typeof window === 'undefined') return 0;
  const raw =
    typeof window.screen?.orientation?.angle === 'number'
      ? window.screen.orientation.angle
      : typeof (window as unknown as { orientation?: number }).orientation === 'number'
        ? ((window as unknown as { orientation: number }).orientation)
        : 0;
  const norm = ((Math.round(raw / 90) * 90) % 360 + 360) % 360;
  if (norm === 90 || norm === 180 || norm === 270) return norm;
  return 0;
}

/**
 * Detects touch-capable devices reliably across iOS Safari, Android Chrome, and desktop touchscreens.
 */
export function detectTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;
  const maxTouch = typeof navigator !== 'undefined' ? navigator.maxTouchPoints ?? 0 : 0;
  return coarse || maxTouch > 0 || 'ontouchstart' in window;
}
