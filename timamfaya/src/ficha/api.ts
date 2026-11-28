import type { DemoVideoResponse } from './types';
/** STUB — data module. GET /demo/video/{session}/{videoId}. */
export async function fetchVideo(_session: string, _videoId: string, _signal?: AbortSignal): Promise<DemoVideoResponse> { throw new Error('TODO data module'); }
/** STUB — data module. Evidence URL for a path relative to ficha.json (same rule as /demo page). */
export function evidenceUrl(_session: string, _videoId: string, _relPath: string): string { throw new Error('TODO data module'); }
