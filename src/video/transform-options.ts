import type { VideoTransform } from './contracts.ts';

// Mediabunny rotates clockwise, then flips horizontally. A vertical flip
// is equivalent to an additional half-turn followed by a horizontal flip.
export function isValidVideoTransform(value: VideoTransform): boolean {
  return [0, 90, 180, 270].includes(value.rotation)
    && ['none', 'horizontal', 'vertical', 'both'].includes(value.mirror);
}

export function videoTransformOptions(value: VideoTransform) {
  const halfTurn = value.mirror === 'vertical' || value.mirror === 'both';
  return {
    rotate: ((value.rotation + (halfTurn ? 180 : 0)) % 360) as VideoTransform['rotation'],
    flip: value.mirror === 'horizontal' || value.mirror === 'vertical',
  };
}
