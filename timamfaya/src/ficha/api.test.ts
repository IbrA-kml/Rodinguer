import { afterEach, describe, expect, it, vi } from 'vitest';
import { evidenceUrl, fetchVideo, pollVideo } from './api';

afterEach(() => vi.unstubAllGlobals());

describe('evidenceUrl (same rule as backend/app/demo/index.html)', () => {
  it('evidencias paths keep only the basename, encoded', () => {
    expect(evidenceUrl('s1', 'video360_a', 'evidencias/01_x frame.jpg'))
      .toBe('/demo/files/s1/video360_a/evidencias/01_x%20frame.jpg');
  });
  it('bare files go to root', () => {
    expect(evidenceUrl('s1', 'video360_a', 'hoja_contactos.jpg'))
      .toBe('/demo/files/s1/video360_a/root/hoja_contactos.jpg');
  });
});

const resp = (status: string) => ({ ok: true, status: 200, statusText: 'OK', json: async () => ({ id: 'v', damage: { status }, ficha: null }) });

describe('fetchVideo / pollVideo', () => {
  it('encodes the URL and throws on !ok', async () => {
    const f = vi.fn().mockResolvedValue({ ok: false, status: 404, statusText: 'Not Found' });
    vi.stubGlobal('fetch', f);
    await expect(fetchVideo('a b', 'v/1')).rejects.toThrow(/404 Not Found/);
    expect(f.mock.calls[0][0]).toBe('/demo/video/a%20b/v%2F1');
  });
  it('polls while queued/running, resolves with the final response', async () => {
    const f = vi.fn()
      .mockResolvedValueOnce(resp('queued'))
      .mockResolvedValueOnce(resp('running'))
      .mockResolvedValueOnce(resp('done'));
    vi.stubGlobal('fetch', f);
    const seen: string[] = [];
    const r = await pollVideo('s', 'v', (x) => seen.push(x.damage!.status), { intervalMs: 1 });
    expect(r.damage?.status).toBe('done');
    expect(seen).toEqual(['queued', 'running', 'done']);
  });
  it('stops on abort', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(resp('running')));
    const ac = new AbortController();
    const p = pollVideo('s', 'v', () => ac.abort(), { intervalMs: 10_000, signal: ac.signal });
    await expect(p).rejects.toBeDefined();
  });
});
