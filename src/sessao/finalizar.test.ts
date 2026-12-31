import { describe, expect, it } from 'vitest';
import { listarAtivos, obter } from '../dados/repositorio';
import { SEM_RESPOSTAS, dia, sessaoFeita } from '../test/recuperacao';
import { UPPER_A, bancoComExercicio, gravarBruto, registrar } from '../test/sessaoExercicio';
import { comecarTreino, finalizarSessao } from './sessao';

async function emAndamento() {
  const { banco, exercicio } = await bancoComExercicio();
  const sessao = await comecarTreino(banco, UPPER_A, dia(14));
  return { banco, exercicio, sessao };
}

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
