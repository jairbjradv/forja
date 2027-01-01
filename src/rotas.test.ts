import { describe, expect, it } from 'vitest';
import { acharRota } from './ui/caminhos';
import { ROTAS } from './rotas';

describe('ROTAS', () => {
  it.each([
    ['/', {}, true],
    ['/treino/t1', { treinoId: 't1' }, true],
    ['/treino/t1/finalizar', { treinoId: 't1' }, false],
    ['/volume', {}, true],
    ['/musculos', {}, true],
    ['/prioridade', {}, true],
    ['/treino/t1/exercicio/e1', { treinoId: 't1', exercicioId: 'e1' }, false],
    ['/treino/t1/adicionar', { treinoId: 't1' }, false],
    ['/treino/t1/novo', { treinoId: 't1' }, false],
    ['/treino/t1/exercicio/e1/editar', { treinoId: 't1', exercicioId: 'e1' }, false],
    ['/exercicio/e1/editar', { exercicioId: 'e1' }, false],
    ['/ajustes', {}, true],
    ['/montar', {}, false],
  ])('%s casa com os parâmetros certos (abas: %s)', (caminho, parametros, abas) => {
    const achada = acharRota(ROTAS, caminho);
    expect(achada?.parametros).toEqual(parametros);
    expect(achada?.rota.abas === true).toBe(abas);
  });

  it.each(['/treino', '/treino/t1/x', '/exercicio/e1', '/outra'])('%s não existe', (caminho) => {
    expect(acharRota(ROTAS, caminho)).toBeNull();
  });
});
