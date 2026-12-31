import { describe, expect, it } from 'vitest';
import { RegistroNaoEncontrado, criar, listarAtivos, obter } from '../dados/repositorio';
import { lerRecuperacao } from '../recuperacao/leitura';
import { SEM_RESPOSTAS, dia, sessaoFeita } from '../test/recuperacao';
import { UPPER_A, bancoComExercicio, gravarBruto, registrar } from '../test/sessaoExercicio';
import {
  SessaoEncerrada,
  comecarTreino,
  descartarSessao,
  finalizarSessao,
  gravarSerie,
  sessaoEmAndamento,
  sessaoPendente,
  ultimasSeries,
} from './sessao';

/** Sessão aberta às 12 h de 14/12, com uma série feita no mesmo horário. */
async function emAndamento() {
  const { banco, exercicio } = await bancoComExercicio();
  const sessao = await comecarTreino(banco, UPPER_A, dia(14));
  await registrar(banco, sessao.id, exercicio.id, { peso: 50, reps: 10, em: dia(14) });
  return { banco, exercicio, sessao };
}

const horas = (h: number): Date => new Date(dia(14).getTime() + h * 3_600_000);

describe('comecarTreino', () => {
  it('abre a sessão sem check-in nem Reduzir', async () => {
    const { sessao } = await emAndamento();
    expect(sessao).toMatchObject({ energia: null, sono: null, reduzir_5: false, pulou_checkin: true, fim: null });
  });
});

describe('finalizarSessao com respostas', () => {
  it('grava as respostas e a dor de cada músculo, e marca que respondeu', async () => {
    const { banco, sessao } = await emAndamento();
    const fim = await finalizarSessao(banco, sessao.id, dia(14), {
      energia: 4,
      sono: 3,
      dor_articular: 1,
      so_cansaco: false,
      dores: [{ musculo: 'peito', nota: 2 }],
    });
    expect(fim).toMatchObject({ energia: 4, sono: 3, dor_articular: 1, so_cansaco: false, pulou_checkin: false });
    expect(fim.fim).not.toBeNull();
    expect(await listarAtivos(banco, 'dor_checkin')).toMatchObject([{ sessao_id: sessao.id, musculo: 'peito', nota: 2 }]);
  });

  it('tudo em branco continua contando como check-in pulado', async () => {
    const { banco, sessao } = await emAndamento();
    await finalizarSessao(banco, sessao.id, dia(14), SEM_RESPOSTAS);
    expect(await obter(banco, 'sessao', sessao.id)).toMatchObject({ energia: null, pulou_checkin: true });
    expect(await listarAtivos(banco, 'dor_checkin')).toHaveLength(0);
  });

  it('só a dor muscular respondida já conta como resposta', async () => {
    const { banco, sessao } = await emAndamento();
    const fim = await finalizarSessao(banco, sessao.id, dia(14), {
      ...SEM_RESPOSTAS,
      dores: [{ musculo: 'peito', nota: 5 }],
    });
    expect(fim.pulou_checkin).toBe(false);
  });

  it('calibra uma única vez por sessão e músculo', async () => {
    const { banco, exercicio } = await bancoComExercicio();
    await sessaoFeita(banco, exercicio.id, { em: dia(2), peso: 50 });
    const sessao = await comecarTreino(banco, UPPER_A, dia(14));
    await registrar(banco, sessao.id, exercicio.id, { peso: 40, reps: 10, em: dia(14) });
    const respostas = { ...SEM_RESPOSTAS, energia: 3, sono: 3 } as const;
    await finalizarSessao(banco, sessao.id, dia(14), respostas);
    const depois = await listarAtivos(banco, 'calibracao_musculo');
    // Estava pronto e caiu mais de 5%: primeiro sinal para aumentar a meia-vida.
    expect(depois).toMatchObject([{ musculo: 'peito', meia_vida_h: 30, sinais_pendentes: ['aumentar'] }]);
    await finalizarSessao(banco, sessao.id, dia(15), respostas);
    expect(await listarAtivos(banco, 'calibracao_musculo')).toEqual(depois);
  });

  it('dois toques ao mesmo tempo não repetem a dor nem a calibração', async () => {
    const { banco, sessao } = await emAndamento();
    const respostas = { ...SEM_RESPOSTAS, dores: [{ musculo: 'peito', nota: 2 }] } as const;
    await Promise.all([
      finalizarSessao(banco, sessao.id, dia(14), respostas),
      finalizarSessao(banco, sessao.id, dia(14), respostas),
    ]);
    expect(await listarAtivos(banco, 'dor_checkin')).toHaveLength(1);
  });

  it('data corrompida no histórico: encerra e guarda as respostas sem calibrar', async () => {
    const { banco, exercicio, sessao } = await emAndamento();
    const serie = await registrar(banco, sessao.id, exercicio.id, { peso: 40, reps: 10, em: dia(14) });
    await gravarBruto(banco, 'serie', { ...serie, feita_em: 'lixo' });
    const fim = await finalizarSessao(banco, sessao.id, dia(14), { ...SEM_RESPOSTAS, energia: 3, sono: 3 });
    expect(fim).toMatchObject({ energia: 3, sono: 3 });
    expect(await listarAtivos(banco, 'calibracao_musculo')).toHaveLength(0);
  });
});

describe('12 h contadas da última série', () => {
  it('ultimasSeries ignora séries excluídas e datas inválidas', () => {
    const serie = (feita_em: string, excluido = false) => ({ sessao_id: 's', feita_em, excluido });
    const ultimas = ultimasSeries([
      serie(horas(2).toISOString()),
      serie(horas(1).toISOString()),
      serie(horas(9).toISOString(), true),
      serie('lixo'),
    ]);
    expect(ultimas.get('s')).toBe(horas(2).getTime());
    expect(ultimasSeries([serie('lixo')]).size).toBe(0);
  });

  it('com série recente a sessão continua em andamento e é retomada', async () => {
    const { banco, exercicio, sessao } = await emAndamento();
    await registrar(banco, sessao.id, exercicio.id, { peso: 50, reps: 10, em: horas(3) });
    expect((await sessaoEmAndamento(banco, UPPER_A, horas(14)))?.id).toBe(sessao.id);
    expect((await comecarTreino(banco, UPPER_A, horas(14))).id).toBe(sessao.id);
    expect(await sessaoPendente(banco, UPPER_A, horas(14))).toBeNull();
    expect(await sessaoEmAndamento(banco, UPPER_A, horas(15))).toBeNull();
  });

  it('vencida com séries: fica pendente e finaliza com o fim na última série', async () => {
    const { banco, sessao } = await emAndamento();
    expect((await sessaoPendente(banco, UPPER_A, horas(20)))?.id).toBe(sessao.id);
    const fim = await finalizarSessao(banco, sessao.id, horas(20), { ...SEM_RESPOSTAS, energia: 4 });
    expect(fim).toMatchObject({ fim: horas(0).toISOString(), energia: 4 });
    expect(await sessaoPendente(banco, UPPER_A, horas(20))).toBeNull();
  });
});

describe('sessão sem série', () => {
  async function vazia() {
    const { banco } = await bancoComExercicio();
    return { banco, sessao: await comecarTreino(banco, UPPER_A, dia(14)) };
  }

  it('finalizar descarta: não vira treino feito nem guarda respostas', async () => {
    const { banco, sessao } = await vazia();
    await finalizarSessao(banco, sessao.id, horas(1), { ...SEM_RESPOSTAS, dores: [{ musculo: 'peito', nota: 4 }] });
    expect(await obter(banco, 'sessao', sessao.id)).toMatchObject({ excluido: true, fim: null });
    expect(await listarAtivos(banco, 'dor_checkin')).toHaveLength(0);
  });

  it('descartar exclui; repetir não dá erro; não fica pendente', async () => {
    const { banco, sessao } = await vazia();
    expect(await sessaoPendente(banco, UPPER_A, horas(20))).toBeNull();
    await descartarSessao(banco, sessao.id, horas(1));
    await expect(descartarSessao(banco, sessao.id, horas(1))).resolves.toMatchObject({ excluido: true });
  });

  it('descartar não toca em sessão com série', async () => {
    const { banco, sessao } = await emAndamento();
    await descartarSessao(banco, sessao.id, horas(1));
    expect(await obter(banco, 'sessao', sessao.id)).toMatchObject({ excluido: false });
    await expect(descartarSessao(banco, 'nao-existe', horas(1))).rejects.toThrow(RegistroNaoEncontrado);
  });

  it('semana leve aceita vale mesmo que a sessão do aceite seja descartada', async () => {
    const { banco, sessao } = await vazia();
    await criar(banco, 'sugestao', { sessao_id: sessao.id, musculo: null, tipo: 'deload', aceita: true }, dia(14));
    await descartarSessao(banco, sessao.id, horas(1));
    const nova = await comecarTreino(banco, UPPER_A, horas(2));
    const { historico } = await lerRecuperacao(banco);
    expect(historico?.sessoes.find((s) => s.id === nova.id)?.em_deload).toBe(true);
  });
});

describe('MVR no topo da faixa', () => {
  /** Duas semanas com 12 séries úteis (o máximo de Desenvolvimento) e progresso. */
  async function noTopo(energia: 4 | 2) {
    const { banco, exercicio } = await bancoComExercicio();
    await sessaoFeita(banco, exercicio.id, { em: dia(2), series: 12, peso: 50 });
    await sessaoFeita(banco, exercicio.id, {
      em: dia(9),
      series: 12,
      peso: 52.5,
      respostas: { energia, dor_articular: 1 },
    });
    await sessaoFeita(banco, exercicio.id, { em: dia(14), peso: 52.5 });
    return banco;
  }

  it('finalizar registra o MVR e mantém a meta', async () => {
    expect(await listarAtivos(await noTopo(4), 'musculo_prioridade')).toMatchObject([
      { musculo: 'peito', meta_semanal: 8, mvr: 12 },
    ]);
  });

  it('com energia baixa na semana não há topo a registrar', async () => {
    expect(await listarAtivos(await noTopo(2), 'musculo_prioridade')).toHaveLength(0);
  });
});

describe('gravarSerie', () => {
  const serie = (sessao_id: string, exercicio_id: string, em: Date) =>
    ({ sessao_id, exercicio_id, tipo: 'valida', peso_kg: 50, reps: 10, rir: 2, feita_em: em.toISOString() }) as const;

  it('grava enquanto a última série tem menos de 12 h; depois recusa', async () => {
    const { banco, exercicio, sessao } = await emAndamento();
    await gravarSerie(banco, serie(sessao.id, exercicio.id, horas(11)), horas(11));
    await gravarSerie(banco, serie(sessao.id, exercicio.id, horas(22)), horas(22));
    await expect(gravarSerie(banco, serie(sessao.id, exercicio.id, horas(34)), horas(34))).rejects.toThrow(
      SessaoEncerrada,
    );
    expect(await listarAtivos(banco, 'serie')).toHaveLength(3);
  });

  it('recusa sessão finalizada, descartada ou inexistente', async () => {
    const { banco, exercicio, sessao } = await emAndamento();
    await finalizarSessao(banco, sessao.id, horas(1));
    const vazia = await comecarTreino(banco, UPPER_A, horas(2));
    await descartarSessao(banco, vazia.id, horas(2));
    for (const id of [sessao.id, vazia.id, crypto.randomUUID()]) {
      await expect(gravarSerie(banco, serie(id, exercicio.id, horas(3)), horas(3))).rejects.toThrow(SessaoEncerrada);
    }
    expect(await listarAtivos(banco, 'serie')).toHaveLength(1);
  });
});
