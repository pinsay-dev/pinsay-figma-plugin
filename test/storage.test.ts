// The sandbox (src/code.ts): allowlisted storage keys (including sign-in credentials) work through the bridge.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { STORAGE_KEYS } from '../src/shared/messages';

type Handler = (msg: unknown) => Promise<void>;

function fakeFigma() {
  const store = new Map<string, unknown>([['pinsay:lang', 'ar']]);
  const posted: any[] = [];
  const ui: { onmessage: Handler | null; postMessage: (m: unknown) => void; resize: () => void } = {
    onmessage: null,
    postMessage: (m) => posted.push(m),
    resize: () => {},
  };
  const figma = {
    showUI: vi.fn(),
    ui,
    on: vi.fn(),
    notify: vi.fn(),
    openExternal: vi.fn(),
    root: { name: 'Doc' },
    currentPage: { selection: [] },
    clientStorage: {
      getAsync: vi.fn(async (k: string) => store.get(k)),
      setAsync: vi.fn(async (k: string, v: unknown) => { store.set(k, v); }),
      deleteAsync: vi.fn(async (k: string) => { store.delete(k); }),
    },
  };
  return { figma, store, posted };
}

async function boot() {
  const f = fakeFigma();
  vi.stubGlobal('figma', f.figma);
  vi.stubGlobal('__html__', '<html></html>');
  await import('../src/code');
  return { ...f, send: (m: unknown) => f.figma.ui.onmessage!(m) };
}

describe('sandbox storage', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.unstubAllGlobals();
  });

  it('allowlist equals exactly the seven keys', () => {
    expect([...STORAGE_KEYS]).toEqual([
      'pinsay:auth',
      'pinsay:session',
      'pinsay:keys',
      'pinsay:lang',
      'pinsay:fileKeys',
      'pinsay:lastProjects',
      'pinsay:lastProject',
    ]);
  });

  it('the UI can write, read and delete sign-in keys through the bridge', async () => {
    const { store, send, posted } = await boot();
    await send({ type: 'storage-set', reqId: 1, key: 'pinsay:auth', value: { apiKey: 'x' } });
    expect(store.get('pinsay:auth')).toEqual({ apiKey: 'x' });
    await send({ type: 'storage-get', reqId: 2, key: 'pinsay:auth' });
    expect(posted.find((m) => m.reqId === 2)?.value).toEqual({ apiKey: 'x' });
    await send({ type: 'storage-delete', reqId: 3, key: 'pinsay:auth' });
    expect(store.has('pinsay:auth')).toBe(false);
  });

  it('non-allowlisted keys cannot be read, written or deleted through the bridge', async () => {
    const { store, send, posted } = await boot();
    await send({ type: 'storage-set', reqId: 4, key: 'pinsay:unknown', value: 'bad' });
    expect(store.has('pinsay:unknown')).toBe(false);
    store.set('pinsay:unknown', 'planted');
    await send({ type: 'storage-get', reqId: 5, key: 'pinsay:unknown' });
    expect(posted.find((m) => m.reqId === 5)?.value).toBeUndefined();
    await send({ type: 'storage-delete', reqId: 8, key: 'pinsay:unknown' });
    expect(store.get('pinsay:unknown')).toBe('planted');
  });

  it('allowlisted keys still work (last project per workspace)', async () => {
    const { send, posted } = await boot();
    await send({ type: 'storage-set', reqId: 6, key: 'pinsay:lastProjects', value: { 'ws-a': 'p1' } });
    await send({ type: 'storage-get', reqId: 7, key: 'pinsay:lastProjects' });
    expect(posted.find((m) => m.reqId === 7)?.value).toEqual({ 'ws-a': 'p1' });
  });
});
