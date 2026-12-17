import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { acharRota, casarCaminho, caminhoDoHash, navegar, segmento, useCaminho, voltar, type Rota } from './caminhos';

afterEach(() => {
  window.location.hash = '';
});

describe('caminhoDoHash', () => {
  it.each([
    ['', '/'],
    ['#', '/'],
    ['#/', '/'],
    ['#/ajustes', '/ajustes'],
    ['#ajustes', '/ajustes'],
    ['#/treino/abc/', '/treino/abc'],
    ['#/treino/abc?x=1', '/treino/abc'],
  ])('%s vira %s', (hash, esperado) => {
    expect(caminhoDoHash(hash)).toBe(esperado);
  });
});

describe('casarCaminho', () => {
  it('extrai e decodifica os parâmetros', () => {
    expect(casarCaminho('/treino/:treinoId/exercicio/:exercicioId', '/treino/a%20b/exercicio/c')).toEqual({
      parametros: { treinoId: 'a b', exercicioId: 'c' },
    });
  });

  it('não casa com tamanho ou texto diferente', () => {
    expect(casarCaminho('/ajustes', '/ajuste')).toBeNull();
    expect(casarCaminho('/treino/:id', '/treino')).toBeNull();
    expect(casarCaminho('/treino/:id', '/treino/a/b')).toBeNull();
  });

  it('não casa com segmento mal codificado', () => {
    expect(casarCaminho('/treino/:id', '/treino/%E0%A4%A')).toBeNull();
  });

  it('a raiz casa só com a raiz', () => {
    expect(casarCaminho('/', '/')).toEqual({ parametros: {} });
    expect(casarCaminho('/', '/x')).toBeNull();
  });
});

describe('acharRota', () => {
  const rotas: Rota[] = [
    { padrao: '/', elemento: () => null },
    { padrao: '/treino/:id', abas: true, elemento: () => null },
  ];

  it('devolve a primeira rota que casa, com os parâmetros', () => {
    expect(acharRota(rotas, '/treino/x')?.rota).toBe(rotas[1]);
    expect(acharRota(rotas, '/treino/x')?.parametros).toEqual({ id: 'x' });
  });

  it('devolve null para caminho desconhecido', () => {
    expect(acharRota(rotas, '/nada')).toBeNull();
  });
});

it('segmento codifica o texto para uso no caminho', () => {
  expect(segmento('a/b c')).toBe('a%2Fb%20c');
});

describe('navegação', () => {
  it('useCaminho acompanha o hash e navegar muda o caminho', async () => {
    const { result } = renderHook(() => useCaminho());
    expect(result.current).toBe('/');
    act(() => {
      navegar('/ajustes');
    });
    expect(window.location.hash).toBe('#/ajustes');
    // o jsdom avisa a mudança do hash de forma assíncrona
    await waitFor(() => {
      expect(result.current).toBe('/ajustes');
    });
  });

  it('navegar com substituir leva ao caminho sem criar passo no histórico', () => {
    const tamanho = window.history.length;
    navegar('/ajustes', { substituir: true });
    expect(window.location.hash).toBe('#/ajustes');
    expect(window.history.length).toBe(tamanho);
  });

  it('voltar usa o histórico quando já houve navegação', () => {
    const volta = vi.spyOn(window.history, 'back').mockImplementation(() => undefined);
    navegar('/ajustes');
    voltar('/');
    expect(volta).toHaveBeenCalledOnce();
  });

  it('voltar sem navegação anterior vai para a alternativa (não sai do app)', async () => {
    vi.resetModules();
    const modulo = await import('./caminhos');
    const volta = vi.spyOn(window.history, 'back');
    modulo.voltar('/ajustes');
    expect(volta).not.toHaveBeenCalled();
    expect(window.location.hash).toBe('#/ajustes');
  });
});
