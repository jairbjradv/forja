import { describe, expect, it } from 'vitest';
import { RegistroNaoEncontrado, atualizar, excluir, listarAtivos, obter } from '../dados/repositorio';
import { semearTreinos, idTreinoSemente } from '../semente/treinos';
import { AGORA, bancoDeTeste, id } from '../test/dados';
import { exercicioNoTreino, registrarSerie } from '../test/treinos';
import {
  LIMITE_EM_ANDAMENTO_MS,
  ehEmAndamento,
  finalizarSessao,
  iniciarSessao,
  sessaoEmAndamento,
  type DadosIniciarSessao,
} from './sessao';
import type { Sessao } from '../dados/tipos';

const UPPER_A = idTreinoSemente(0);
const LOWER_A = idTreinoSemente(1);
const NORMAL: DadosIniciarSessao = { treinoId: UPPER_A, energia: 4, reduzir_5: false, pulou_checkin: false };
const emMs = (ms: number) => new Date(AGORA.getTime() + ms);

async function bancoComTreinos(): Promise<IDBDatabase> {
  const db = await bancoDeTeste();
  await semearTreinos(db, AGORA);
  return db;
}

describe('iniciarSessao', () => {
  it('cria a sessão com o check-in de energia e sem os campos fora da fase 1', async () => {
    const db = await bancoComTreinos();
    const sessao = await iniciarSessao(db, { ...NORMAL, energia: 2, reduzir_5: true }, AGORA);
    expect(sessao).toMatchObject({
      treino_id: UPPER_A,
      inicio: AGORA.toISOString(),
      fim: null,
      energia: 2,
      reduzir_5: true,
      pulou_checkin: false,
      sono: null,
      estresse: null,
      dor_articular: null,
      so_cansaco: null,
      excluido: false,
    });
    expect(await listarAtivos(db, 'sessao')).toEqual([sessao]);
    db.close();
  });

  it('check-in pulado: energia nula e sem Reduzir', async () => {
    const db = await bancoComTreinos();
    const sessao = await iniciarSessao(db, { treinoId: UPPER_A, energia: null, reduzir_5: false, pulou_checkin: true }, AGORA);
    expect(sessao).toMatchObject({ energia: null, reduzir_5: false, pulou_checkin: true });
    db.close();
  });

  it('começar o mesmo treino com sessão em andamento retoma, sem duplicar nem trocar o check-in', async () => {
    const db = await bancoComTreinos();
    const primeira = await iniciarSessao(db, NORMAL, AGORA);
    const segunda = await iniciarSessao(db, { ...NORMAL, energia: 1, reduzir_5: true }, emMs(60_000));
    expect(segunda).toEqual(primeira);
    expect(await listarAtivos(db, 'sessao')).toHaveLength(1);
    db.close();
  });

  it('dois toques ao mesmo tempo criam uma sessão só', async () => {
    const db = await bancoComTreinos();
    const [a, b] = await Promise.all([iniciarSessao(db, NORMAL, AGORA), iniciarSessao(db, NORMAL, AGORA)]);
    expect(a.id).toBe(b.id);
    expect(await listarAtivos(db, 'sessao')).toHaveLength(1);
    db.close();
  });

  it('treinos diferentes têm sessões independentes', async () => {
    const db = await bancoComTreinos();
    const a = await iniciarSessao(db, NORMAL, AGORA);
    const b = await iniciarSessao(db, { ...NORMAL, treinoId: LOWER_A }, AGORA);
    expect(b.id).not.toBe(a.id);
    expect(await listarAtivos(db, 'sessao')).toHaveLength(2);
    db.close();
  });

  it('sessão aberta há 12 h ou mais não é retomada: começa uma nova', async () => {
    const db = await bancoComTreinos();
    const velha = await iniciarSessao(db, NORMAL, AGORA);
    const nova = await iniciarSessao(db, NORMAL, emMs(LIMITE_EM_ANDAMENTO_MS));
    expect(nova.id).not.toBe(velha.id);
    db.close();
  });

  it('não retoma sessão excluída nem finalizada', async () => {
    const db = await bancoComTreinos();
    const a = await iniciarSessao(db, NORMAL, AGORA);
    await excluir(db, 'sessao', a.id, AGORA);
    const b = await iniciarSessao(db, NORMAL, AGORA);
    expect(b.id).not.toBe(a.id);
    await finalizarSessao(db, b.id, emMs(1000));
    const c = await iniciarSessao(db, NORMAL, emMs(2000));
    expect(c.id).not.toBe(b.id);
    db.close();
  });

  it('recusa dados incoerentes sem gravar nada', async () => {
    const db = await bancoComTreinos();
    await expect(iniciarSessao(db, { ...NORMAL, energia: 4, reduzir_5: true }, AGORA)).rejects.toThrow(RangeError);
    await expect(iniciarSessao(db, { ...NORMAL, energia: null, reduzir_5: true }, AGORA)).rejects.toThrow(RangeError);
    await expect(iniciarSessao(db, { ...NORMAL, energia: 3, pulou_checkin: true }, AGORA)).rejects.toThrow(RangeError);
    expect(await listarAtivos(db, 'sessao')).toEqual([]);
    db.close();
  });

  it('treino inexistente ou excluído: erro e nada gravado', async () => {
    const db = await bancoComTreinos();
    await expect(iniciarSessao(db, { ...NORMAL, treinoId: id(99) }, AGORA)).rejects.toThrow(RegistroNaoEncontrado);
    await excluir(db, 'treino', UPPER_A, AGORA);
    await expect(iniciarSessao(db, NORMAL, AGORA)).rejects.toThrow(RegistroNaoEncontrado);
    expect(await listarAtivos(db, 'sessao')).toEqual([]);
    db.close();
  });
});

describe('sessaoEmAndamento', () => {
  it('null sem sessão; acha a do treino, ou a mais recente de qualquer treino', async () => {
    const db = await bancoComTreinos();
    expect(await sessaoEmAndamento(db, UPPER_A, AGORA)).toBeNull();
    const a = await iniciarSessao(db, NORMAL, AGORA);
    const b = await iniciarSessao(db, { ...NORMAL, treinoId: LOWER_A }, emMs(60_000));
    expect((await sessaoEmAndamento(db, UPPER_A, emMs(120_000)))?.id).toBe(a.id);
    expect((await sessaoEmAndamento(db, LOWER_A, emMs(120_000)))?.id).toBe(b.id);
    expect((await sessaoEmAndamento(db, undefined, emMs(120_000)))?.id).toBe(b.id);
    db.close();
  });

  it('ignora finalizada, excluída e antiga demais', async () => {
    const db = await bancoComTreinos();
    const a = await iniciarSessao(db, NORMAL, AGORA);
    expect(await sessaoEmAndamento(db, UPPER_A, emMs(LIMITE_EM_ANDAMENTO_MS - 1))).not.toBeNull();
    expect(await sessaoEmAndamento(db, UPPER_A, emMs(LIMITE_EM_ANDAMENTO_MS))).toBeNull();
    await finalizarSessao(db, a.id, emMs(1000));
    expect(await sessaoEmAndamento(db, UPPER_A, emMs(2000))).toBeNull();
    db.close();
  });

  it('ehEmAndamento trata sessão com início no futuro (relógio recuado) como em andamento', () => {
    const sessao = {
      id: id(1),
      atualizado_em: AGORA.toISOString(),
      excluido: false,
      treino_id: UPPER_A,
      inicio: emMs(3_600_000).toISOString(),
      fim: null,
      sono: null,
      energia: null,
      estresse: null,
      dor_articular: null,
      reduzir_5: false,
      pulou_checkin: true,
      so_cansaco: null,
    } as const;
    expect(ehEmAndamento(sessao, AGORA)).toBe(true);
    expect(ehEmAndamento({ ...sessao, excluido: true }, AGORA)).toBe(false);
  });
});

/** Sessão com 1 série: sem série nenhuma, finalizar descarta. */
async function comSerie(db: IDBDatabase): Promise<Sessao> {
  const sessao = await iniciarSessao(db, NORMAL, AGORA);
  const { exercicio } = await exercicioNoTreino(db, UPPER_A, 'Supino', { agora: AGORA });
  await registrarSerie(db, sessao.id, exercicio.id, 'valida', AGORA);
  return sessao;
}

describe('finalizarSessao', () => {
  it('grava o fim e a sessão deixa de estar em andamento', async () => {
    const db = await bancoComTreinos();
    const sessao = await comSerie(db);
    const fim = emMs(45 * 60_000);
    const final = await finalizarSessao(db, sessao.id, fim);
    expect(final.fim).toBe(fim.toISOString());
    expect(final).toMatchObject({ treino_id: UPPER_A, energia: 4, inicio: sessao.inicio });
    expect(await sessaoEmAndamento(db, UPPER_A, fim)).toBeNull();
    db.close();
  });

  it('já finalizada: devolve como está, sem mudar o fim', async () => {
    const db = await bancoComTreinos();
    const sessao = await comSerie(db);
    const primeira = await finalizarSessao(db, sessao.id, emMs(1000));
    const segunda = await finalizarSessao(db, sessao.id, emMs(9000));
    expect(segunda).toEqual(primeira);
    db.close();
  });

  it('relógio que voltou: o fim nunca fica antes do início', async () => {
    const db = await bancoComTreinos();
    const sessao = await comSerie(db);
    const final = await finalizarSessao(db, sessao.id, emMs(-3_600_000));
    expect(final.fim).toBe(sessao.inicio);
    db.close();
  });

  it('sessão inexistente ou excluída: RegistroNaoEncontrado', async () => {
    const db = await bancoComTreinos();
    await expect(finalizarSessao(db, id(77), AGORA)).rejects.toThrow(RegistroNaoEncontrado);
    const sessao = await iniciarSessao(db, NORMAL, AGORA);
    await excluir(db, 'sessao', sessao.id, AGORA);
    await expect(finalizarSessao(db, sessao.id, AGORA)).rejects.toThrow(RegistroNaoEncontrado);
    expect((await obter(db, 'sessao', sessao.id))?.fim).toBeNull();
    db.close();
  });

  it('mudanças de outras partes continuam possíveis (atualizar) depois de finalizar', async () => {
    const db = await bancoComTreinos();
    const sessao = await comSerie(db);
    await finalizarSessao(db, sessao.id, emMs(1000));
    const editada = await atualizar(db, 'sessao', sessao.id, { energia: 5 }, emMs(2000));
    expect(editada.fim).not.toBeNull();
    db.close();
  });
});
