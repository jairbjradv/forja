import { describe, expect, it } from 'vitest';
import { AGORA, amostra, id, primeiro } from '../test/dados';
import { ROTULOS, nomeDaTabela, resumirBackup } from './resumo';

describe('resumirBackup', () => {
  it('conta só registros ativos e acha o último treino não excluído', () => {
    const tabelas = amostra();
    const sessao = primeiro(tabelas.sessao);
    tabelas.sessao = [
      { ...sessao, id: id(20), inicio: '2026-12-09T09:00:00.000Z' },
      sessao, // 11/12, a mais recente ativa
      { ...sessao, id: id(21), inicio: '2026-12-10T09:00:00.000Z' },
      { ...sessao, id: id(22), inicio: '2026-12-12T09:00:00.000Z', excluido: true },
    ];
    const resumo = resumirBackup({ versao_original: 1, exportado_em: AGORA.toISOString(), tabelas });
    expect(resumo.exportado_em).toBe(AGORA.toISOString());
    expect(resumo.ultimo_treino).toBe('2026-12-11T09:00:00.000Z');
    expect(resumo.ativos.sessao).toBe(3);
    expect(resumo.ativos.serie).toBe(1);
    expect(resumo.ativos.config).toBe(1);
  });
});

describe('nomeDaTabela', () => {
  it('dá o rótulo das tabelas de dados e o nome interno da config', () => {
    expect(nomeDaTabela('serie')).toBe('Séries');
    expect(nomeDaTabela('treino_exercicio')).toBe('Exercícios nos treinos');
    expect(nomeDaTabela('config')).toBe('config');
    expect(ROTULOS).toHaveLength(11);
  });
});
