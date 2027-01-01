// Dados de exemplo e banco em memória para os testes de src/dados e src/backup.
import { IDBFactory } from 'fake-indexeddb';
import { abrirBanco } from '../dados/banco';
import { ID_PERFIL, idDoMusculo } from '../dados/esquema';
import { CAMPOS_NOVOS_V2 } from '../dados/migracoes';
import type { ConteudoTabelas } from '../dados/tipos';
import { FORMATO_BACKUP, VERSAO_BACKUP } from '../backup/formato';

/** "Agora" fixo dos testes. */
export const AGORA = new Date('2026-12-12T12:00:00.000Z');

/** UUID v4 canônico e previsível: id(7) = 00000000-0000-4000-8000-000000000007. */
export function id(n: number): string {
  return `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
}

/** Banco novo e isolado (uma fábrica em memória por chamada). */
export function bancoDeTeste(agora: Date = AGORA): Promise<IDBDatabase> {
  return abrirBanco({ fabrica: new IDBFactory(), agora: () => agora });
}

const em = '2026-12-01T10:00:00.000Z';

/** Um registro de cada tabela, com referências coerentes, e uma série excluída. */
export function amostra(): ConteudoTabelas {
  return {
    exercicio: [
      {
        id: id(1),
        atualizado_em: em,
        excluido: false,
        catalogo_id: null,
        nome: 'Supino reto',
        equipamento: 'barra',
        estabilidade: 'media',
        incremento_kg: 2.5,
        musculos_principais: ['peito'],
        musculos_secundarios: ['triceps', 'ombros'],
      },
    ],
    musculo_prioridade: [
      { id: idDoMusculo('musculo_prioridade', 'peito'), atualizado_em: em, excluido: false, musculo: 'peito', nivel: 'foco', meta_semanal: 10, mvr: null, teto_sessao: 6 },
    ],
    treino: [{ id: id(3), atualizado_em: em, excluido: false, nome: 'Upper A', dias_semana: [1, 4], observacao: null }],
    treino_exercicio: [
      { id: id(4), atualizado_em: em, excluido: false, treino_id: id(3), exercicio_id: id(1), ordem: 0, series_planejadas: 3, ...CAMPOS_NOVOS_V2.treino_exercicio },
    ],
    sessao: [
      {
        id: id(5),
        atualizado_em: em,
        excluido: false,
        treino_id: id(3),
        inicio: '2026-12-11T09:00:00.000Z',
        fim: '2026-12-11T10:00:00.000Z',
        sono: 4,
        energia: 3,
        estresse: 2,
        dor_articular: 1,
        reduzir_5: false,
        pulou_checkin: false,
        so_cansaco: null,
      },
    ],
    dor_checkin: [{ id: id(6), atualizado_em: em, excluido: false, sessao_id: id(5), musculo: 'peito', nota: 2 }],
    serie: [
      {
        id: id(7),
        atualizado_em: em,
        excluido: false,
        sessao_id: id(5),
        exercicio_id: id(1),
        tipo: 'valida',
        peso_kg: 80,
        reps: 8,
        rir: 2,
        feita_em: '2026-12-11T09:10:00.000Z',
      },
      {
        id: id(13),
        atualizado_em: em,
        excluido: true,
        sessao_id: id(5),
        exercicio_id: id(1),
        tipo: 'aquecimento',
        peso_kg: 40,
        reps: 12,
        rir: null,
        feita_em: '2026-12-11T09:05:00.000Z',
      },
    ],
    peso_corporal: [{ id: id(8), atualizado_em: em, excluido: false, data: '2026-12-10', kg: 82.5 }],
    medida: [{ id: id(9), atualizado_em: em, excluido: false, data: '2026-12-10', tipo: 'cintura', valor: 85 }],
    calibracao_musculo: [
      { id: idDoMusculo('calibracao_musculo', 'peito'), atualizado_em: em, excluido: false, musculo: 'peito', meia_vida_h: 30, ultimo_ajuste_em: null, sinais_pendentes: [] },
    ],
    sugestao: [
      { id: id(11), atualizado_em: em, excluido: false, sessao_id: id(5), musculo: 'peito', tipo: 'aumentar_serie', aceita: null },
    ],
    perfil: [
      {
        id: ID_PERFIL,
        atualizado_em: em,
        excluido: false,
        nivel: 'intermediario',
        enfases: ['peito'],
        dias_semana: [1, 4],
        equipamento: 'tanto_faz',
        nivel_plano: 2,
        inicio_nivel: em,
        adiado_em: null,
        treinos_do_plano: [id(3)],
        antes_das_enfases: [{ musculo: 'peito', nivel: 'desenvolvimento', meta_semanal: 8 }],
      },
    ],
    config: [
      {
        id: id(12),
        atualizado_em: em,
        excluido: false,
        ultimo_backup_em: null,
        lembrete_dias: 10,
        lembrete_atualizado_em: em,
        versao_esquema: 1,
      },
    ],
  };
}

/** Raiz de um backup válido (objeto JSON simples, fácil de estragar nos testes). */
export function backupBruto(): Record<string, unknown> {
  return {
    formato: FORMATO_BACKUP,
    versao: VERSAO_BACKUP,
    exportado_em: '2026-12-12T11:00:00.000Z',
    tabelas: structuredClone(amostra()),
  };
}

/** Primeiro item de uma lista (falha o teste se estiver vazia). */
export function primeiro<T>(itens: readonly T[]): T {
  const [item] = itens;
  if (item === undefined) throw new Error('lista vazia no teste');
  return item;
}
