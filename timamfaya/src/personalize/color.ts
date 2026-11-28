/** STUB — data module. Dominant paint colour from RGBA pixel buffers, or null if not reliable. */
export function estimatePaintColor(_buffers: Uint8ClampedArray[]): { hex: string; confidence: number } | null { throw new Error('TODO'); }
/** STUB — data module. Loads images (same-origin), downsamples on a canvas, runs estimatePaintColor. */
export async function paintColorFromImages(_urls: string[]): Promise<{ hex: string; confidence: number } | null> { throw new Error('TODO'); }
/** STUB — data module. Catalan colour name for the mechanic ("gris plata", "blanc", ...). */
export function paintName(_hex: string): string { throw new Error('TODO'); }
