import { describe, expect, it, vi } from 'vitest';
import { pedirPersistencia } from './persistencia';

describe('pedirPersistencia', () => {
  it('devolve o que o navegador concede', async () => {
    const persist = vi.fn(() => Promise.resolve(true));
    expect(await pedirPersistencia({ storage: { persist } })).toBe(true);
    expect(persist).toHaveBeenCalledOnce();
    expect(await pedirPersistencia({ storage: { persist: () => Promise.resolve(false) } })).toBe(false);
  });

  it('chama persist com o StorageManager como this', async () => {
    const storage = {
      persist(this: unknown) {
        return Promise.resolve(this === storage);
      },
    };
    expect(await pedirPersistencia({ storage })).toBe(true);
  });

  it('API ausente: devolve false sem quebrar', async () => {
    expect(await pedirPersistencia({})).toBe(false);
    expect(await pedirPersistencia({ storage: {} })).toBe(false);
  });

  it('promessa rejeitada: devolve false sem quebrar', async () => {
    expect(await pedirPersistencia({ storage: { persist: () => Promise.reject(new Error('negado')) } })).toBe(false);
  });

  it('usa o navigator global por padrão', async () => {
    const persist = vi.fn(() => Promise.resolve(true));
    // O jsdom não tem navigator.storage: sem API, false.
    expect(await pedirPersistencia()).toBe(false);
    Object.defineProperty(navigator, 'storage', { value: { persist }, configurable: true });
    try {
      expect(await pedirPersistencia()).toBe(true);
      expect(persist).toHaveBeenCalledOnce();
    } finally {
      Reflect.deleteProperty(navigator, 'storage');
    }
  });
});
