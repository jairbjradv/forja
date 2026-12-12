import { describe, expect, it } from 'vitest';
import { CSP, DIRETIVAS_CSP, montarCsp, REFERRER_POLICY } from './csp';

function diretivas(politica: string): Map<string, string[]> {
  return new Map(
    politica
      .split(';')
      .map((parte) => parte.trim())
      .filter((parte) => parte.length > 0)
      .map((parte) => {
        const [nome = '', ...valores] = parte.split(/\s+/);
        return [nome, valores];
      }),
  );
}

describe('CSP', () => {
  const mapa = diretivas(CSP);
  const valores = [...mapa.values()].flat();

  it('bloqueia tudo por padrão', () => {
    expect(mapa.get('default-src')).toEqual(["'none'"]);
  });

  it('não permite inline nem eval', () => {
    expect(CSP).not.toContain("'unsafe-inline'");
    expect(CSP).not.toContain("'unsafe-eval'");
    expect(CSP).not.toContain("'unsafe-hashes'");
    expect(CSP).not.toContain("'wasm-unsafe-eval'");
  });

  it('não tem curingas nem esquemas inseguros ou genéricos', () => {
    for (const valor of valores) {
      expect(valor).not.toContain('*');
      expect(valor).not.toMatch(/^(http|https|ws|wss|blob):?$/);
      expect(valor).not.toMatch(/^(http|ws):\/\//);
    }
    expect(CSP).not.toContain('http:');
    expect(CSP).not.toContain('data:');
    expect(CSP).not.toContain('blob:');
  });

  it('restringe scripts, estilos e workers à própria origem', () => {
    expect(mapa.get('script-src')).toEqual(["'self'"]);
    expect(mapa.get('style-src')).toEqual(["'self'"]);
    expect(mapa.get('worker-src')).toEqual(["'self'"]);
    expect(mapa.get('manifest-src')).toEqual(["'self'"]);
    expect(mapa.get('connect-src')).toEqual(["'self'"]);
    expect(mapa.get('img-src')).toEqual(["'self'"]);
  });

  it('fecha base, formulários e plugins', () => {
    expect(mapa.get('base-uri')).toEqual(["'none'"]);
    expect(mapa.get('form-action')).toEqual(["'none'"]);
    expect(mapa.get('object-src')).toEqual(["'none'"]);
  });

  it('não usa diretivas ignoradas em meta tag', () => {
    for (const nome of ['frame-ancestors', 'report-uri', 'report-to', 'sandbox']) {
      expect(mapa.has(nome)).toBe(false);
    }
  });

  it('serializa todas as diretivas, separadas por "; "', () => {
    expect(mapa.size).toBe(Object.keys(DIRETIVAS_CSP).length);
    expect(montarCsp({ 'default-src': ["'none'"], 'img-src': ["'self'"] })).toBe(
      "default-src 'none'; img-src 'self'",
    );
  });

  it('cabe num atributo HTML entre aspas duplas', () => {
    expect(CSP).not.toMatch(/["<>&\n]/);
  });

  it('não envia referrer', () => {
    expect(REFERRER_POLICY).toBe('no-referrer');
  });
});
