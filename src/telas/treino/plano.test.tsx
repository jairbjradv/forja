// Plano do exercício no treino: faixa, descanso, ordem, alternativa, observações e volume.
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { juntar, substituirTudo } from '../../backup/importar';
import { analisarBackup } from '../../backup/validar';
import { aguardar, abrirBanco, concluir } from '../../dados/banco';
import { criarContexto, validarRegistro } from '../../dados/esquema';
import { lerTimer } from '../../dados/estadoLocal';
import { MIGRACOES } from '../../dados/migracoes';
import { atualizar, criar, excluir, listarAtivos, obter } from '../../dados/repositorio';
import { deveSubirCarga } from '../../regras';
import { idTreinoSemente, semearTreinos } from '../../semente/treinos';
import { finalizarSessao, iniciarSessao } from '../../sessao/sessao';
import { AGORA, backupBruto, bancoDeTeste, id } from '../../test/dados';
import { exercicioNoTreino, registrarSerie } from '../../test/treinos';
import { SEGUNDA, renderizar } from '../../test/ui';
import { JaNoTreino, excluirExercicio, salvarExercicio } from '../catalogo/dados';
import { TelaExercicio } from '../exercicio/TelaExercicio';
import { lerVolume } from '../volume/dados';
import { TelaVolume } from '../volume/TelaVolume';
import { AlternativaEmUso, moverExercicio, normalizarObservacao, salvarPlano, salvarTreino } from './gerenciar';
import { alternativasEfetivas, textoDescanso, textoPlano } from './plano';
import { TelaPlano } from './TelaPlano';
import { TelaTreino } from './TelaTreino';

const UPPER_A = idTreinoSemente(0);

async function bancoComTres() {
  const banco = await bancoDeTeste(SEGUNDA);
  await semearTreinos(banco, SEGUNDA);
  const hack = await exercicioNoTreino(banco, UPPER_A, 'Hack', { ordem: 0 });
  const leg = await exercicioNoTreino(banco, UPPER_A, 'Leg press', { ordem: 1 });
  const extensora = await exercicioNoTreino(banco, UPPER_A, 'Extensora', { ordem: 2 });
  return { banco, hack, leg, extensora };
}

async function nomesNaOrdem(banco: IDBDatabase): Promise<string[]> {
  const exercicios = await listarAtivos(banco, 'exercicio');
  const ligacoes = await listarAtivos(banco, 'treino_exercicio');
  return ligacoes
    .filter((l) => l.treino_id === UPPER_A)
    .sort((a, b) => a.ordem - b.ordem)
    .map((l) => exercicios.find((e) => e.id === l.exercicio_id)?.nome ?? '?');
}

function exercicioSolto(banco: IDBDatabase, nome: string) {
  return criar(
    banco,
    'exercicio',
    {
      catalogo_id: null,
      nome,
      equipamento: 'maquina',
      estabilidade: 'alta',
      incremento_kg: 2,
      musculos_principais: ['quadriceps'],
      musculos_secundarios: ['gluteos'],
    },
    SEGUNDA,
  );
}

describe('textos do plano', () => {
  it('mostra faixa e descanso', () => {
    expect(textoPlano(3, 6, 9)).toBe('3×6–9');
    expect(textoPlano(0, 8, 8)).toBe('8 reps');
    expect(textoPlano(3, null, null)).toBe('');
    expect([60, 90, 120, 150, 180].map(textoDescanso)).toEqual(['60 s', '90 s', '2 min', '150 s', '3 min']);
  });

  it('observação: limpa sobras e vira null quando vazia', () => {
    expect(normalizarObservacao('  linha 1  \r\n\r\n\tlinha 2 \n ')).toBe('linha 1\n\nlinha 2');
    expect(normalizarObservacao(' \n ')).toBeNull();
  });
});

describe('regras do plano no esquema', () => {
  const base = {
    id: id(1),
    atualizado_em: AGORA.toISOString(),
    excluido: false,
    treino_id: id(2),
    exercicio_id: id(3),
    ordem: 0,
    series_planejadas: 3,
    reps_min: 6,
    reps_max: 9,
    descanso_s: 180,
    alternativa_id: null,
    observacao: 'cada perna\nrest-pause na última',
  };
  const validar = (extra: object) =>
    validarRegistro('treino_exercicio', { ...base, ...extra }, 't', criarContexto(AGORA));

  it('aceita o plano completo', () => {
    expect(validar({})).toEqual(base);
  });

  it.each([
    { reps_max: null },
    { reps_min: 10 },
    { descanso_s: 5 },
    { alternativa_id: id(3) },
    { observacao: '' },
    { observacao: 'a\u0000b' },
    { observacao: ' sobra' },
  ])('recusa %o', (extra) => {
    expect(() => validar(extra)).toThrow();
  });
});

interface Cru {
  versao: number;
  tabelas: Record<string, Record<string, unknown>[]>;
}
const bruto2 = (): Cru => backupBruto() as unknown as Cru;

describe('dados antigos', () => {
  it('banco na versão 2 ganha os campos vazios ao abrir', async () => {
    const fabrica = new IDBFactory();
    const antigo = await abrirBanco({ fabrica, migracoes: MIGRACOES.slice(0, 2), agora: () => AGORA });
    const tx = antigo.transaction(['treino', 'treino_exercicio'], 'readwrite');
    const fim = concluir(tx);
    await aguardar(tx.objectStore('treino').put({ id: id(1), nome: 'A' }));
    await aguardar(tx.objectStore('treino_exercicio').put({ id: id(2), series_planejadas: 3 }));
    await fim;
    antigo.close();

    const novo = await abrirBanco({ fabrica, agora: () => AGORA });
    expect(await obter(novo, 'treino', id(1))).toMatchObject({ nome: 'A', observacao: null });
    expect(await obter(novo, 'treino_exercicio', id(2))).toMatchObject({
      series_planejadas: 3,
      reps_min: null,
      reps_max: null,
      descanso_s: null,
      alternativa_id: null,
      observacao: null,
    });
    novo.close();
  });

  it('backup do formato 1 entra com os campos vazios', () => {
    const bruto = bruto2();
    bruto.versao = 1;
    for (const t of bruto.tabelas.treino ?? []) delete t.observacao;
    for (const l of bruto.tabelas.treino_exercicio ?? []) {
      for (const campo of ['reps_min', 'reps_max', 'descanso_s', 'alternativa_id', 'observacao']) {
        Reflect.deleteProperty(l, campo);
      }
    }
    const backup = analisarBackup(JSON.stringify(bruto), AGORA);
    expect(backup.tabelas.treino[0]?.observacao).toBeNull();
    expect(backup.tabelas.treino_exercicio[0]).toMatchObject({ reps_min: null, alternativa_id: null });
  });

  it('alternativa que aponta para exercício inexistente é recusada no backup', () => {
    const bruto = bruto2();
    const linha = bruto.tabelas.treino_exercicio?.[0];
    if (linha !== undefined) linha.alternativa_id = id(999);
    expect(() => analisarBackup(JSON.stringify(bruto), AGORA)).toThrow('alternativa_id');
  });
});

describe('ordem, plano e alternativa', () => {
  it('move para cima e para baixo; nas pontas não faz nada', async () => {
    const { banco, hack, extensora } = await bancoComTres();
    await moverExercicio(banco, UPPER_A, extensora.ligacaoId, -1, SEGUNDA);
    expect(await nomesNaOrdem(banco)).toEqual(['Hack', 'Extensora', 'Leg press']);
    await moverExercicio(banco, UPPER_A, hack.ligacaoId, -1, SEGUNDA);
    expect(await nomesNaOrdem(banco)).toEqual(['Hack', 'Extensora', 'Leg press']);
    await moverExercicio(banco, UPPER_A, hack.ligacaoId, 1, SEGUNDA);
    expect(await nomesNaOrdem(banco)).toEqual(['Extensora', 'Hack', 'Leg press']);
  });

  it('recusa como alternativa um exercício que o treino já usa', async () => {
    const { banco, hack, leg } = await bancoComTres();
    await expect(salvarPlano(banco, hack.ligacaoId, { alternativa_id: leg.exercicio.id }, SEGUNDA)).rejects.toThrow(
      AlternativaEmUso,
    );
  });

  it('excluir o exercício alternativo só tira a alternativa', async () => {
    const { banco, hack } = await bancoComTres();
    const pendulo = await exercicioSolto(banco, 'Pêndulo');
    await salvarPlano(banco, hack.ligacaoId, { alternativa_id: pendulo.id }, SEGUNDA);
    await excluirExercicio(banco, pendulo.id, SEGUNDA);
    expect(await obter(banco, 'treino_exercicio', hack.ligacaoId)).toMatchObject({
      excluido: false,
      alternativa_id: null,
    });
  });

  it('a tela de plano grava faixa, descanso, alternativa e observação', async () => {
    const usuario = userEvent.setup();
    const { banco, hack } = await bancoComTres();
    const pendulo = await exercicioSolto(banco, 'Pêndulo');
    await renderizar(<TelaPlano treinoId={UPPER_A} exercicioId={hack.exercicio.id} />, { banco });
    await usuario.type(await screen.findByLabelText('Reps: mínimo'), '9');
    await usuario.type(screen.getByLabelText('Reps: máximo'), '6');
    await usuario.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('O máximo não pode ser menor que o mínimo.')).toBeInTheDocument();

    await usuario.clear(screen.getByLabelText('Reps: mínimo'));
    await usuario.type(screen.getByLabelText('Reps: mínimo'), '4');
    await usuario.selectOptions(screen.getByLabelText('Descanso'), '180');
    await usuario.selectOptions(screen.getByLabelText('Alternativa (ou)'), pendulo.id);
    await usuario.type(screen.getByLabelText('Observação (opcional)'), 'devagar');
    await usuario.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => {
      expect(window.location.hash).toBe(`#/treino/${UPPER_A}`);
    });
    expect(await obter(banco, 'treino_exercicio', hack.ligacaoId)).toMatchObject({
      reps_min: 4,
      reps_max: 6,
      descanso_s: 180,
      alternativa_id: pendulo.id,
      observacao: 'devagar',
    });
  });

  it('a tela do treino mostra o plano, a alternativa e as observações, e move pelos botões', async () => {
    const usuario = userEvent.setup();
    const { banco, hack } = await bancoComTres();
    const pendulo = await exercicioSolto(banco, 'Pêndulo');
    await salvarPlano(
      banco,
      hack.ligacaoId,
      { alternativa_id: pendulo.id, reps_min: 6, reps_max: 9, descanso_s: 180, observacao: 'joelho alinhado' },
      SEGUNDA,
    );
    await salvarTreino(
      banco,
      { treinoId: UPPER_A, novo: false, nome: 'Upper A', dias: [1], observacao: 'Aquecer 5 min' },
      SEGUNDA,
    );
    await renderizar(<TelaTreino treinoId={UPPER_A} />, { banco });
    expect(await screen.findByText('3×6–9 · descanso 3 min')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'ou Pêndulo' })).toBeInTheDocument();
    expect(screen.getByText('joelho alinhado')).toBeInTheDocument();
    expect(screen.getByText('Aquecer 5 min')).toBeInTheDocument();

    await usuario.click(screen.getByRole('button', { name: 'Descer Hack' }));
    expect(await screen.findByText('Hack agora é o 2º de 3.')).toBeInTheDocument();
    expect(await nomesNaOrdem(banco)).toEqual(['Leg press', 'Hack', 'Extensora']);
  });
});

describe('exercício com plano', () => {
  it('usa o descanso do plano e conta as séries da alternativa', async () => {
    const usuario = userEvent.setup();
    const { banco, hack } = await bancoComTres();
    const pendulo = await exercicioSolto(banco, 'Pêndulo');
    await salvarPlano(banco, hack.ligacaoId, { alternativa_id: pendulo.id, descanso_s: 180 }, SEGUNDA);
    const sessao = await iniciarSessao(
      banco,
      { treinoId: UPPER_A, energia: 3, reduzir_5: false, pulou_checkin: false },
      SEGUNDA,
    );
    await registrarSerie(banco, sessao.id, hack.exercicio.id);
    await renderizar(<TelaExercicio treinoId={UPPER_A} exercicioId={pendulo.id} />, { banco });
    expect(await screen.findByText(/1 de 3 séries válidas hoje \(1 na alternativa\)/)).toBeInTheDocument();
    expect(screen.getByText(/descanso 3 min/)).toBeInTheDocument();
    await usuario.click(screen.getByRole('radio', { name: '1' }));
    await usuario.click(screen.getByRole('button', { name: 'Concluir série' }));
    await waitFor(async () => {
      expect((await lerTimer(banco))?.duracao_ms).toBe(180_000);
    });
  });

  it('avisa para subir a carga quando o último treino chegou ao topo da faixa', async () => {
    const { banco, hack } = await bancoComTres();
    await salvarPlano(banco, hack.ligacaoId, { series_planejadas: 2, reps_min: 6, reps_max: 8 }, SEGUNDA);
    const antes = new Date(SEGUNDA.getTime() - 7 * 86_400_000);
    const passada = await iniciarSessao(
      banco,
      { treinoId: UPPER_A, energia: 3, reduzir_5: false, pulou_checkin: false },
      antes,
    );
    await registrarSerie(banco, passada.id, hack.exercicio.id, 'valida', antes);
    await registrarSerie(banco, passada.id, hack.exercicio.id, 'valida', antes);
    await finalizarSessao(banco, passada.id, antes);
    await iniciarSessao(banco, { treinoId: UPPER_A, energia: 3, reduzir_5: false, pulou_checkin: false }, SEGUNDA);
    await renderizar(<TelaExercicio treinoId={UPPER_A} exercicioId={hack.exercicio.id} />, { banco });
    expect(await screen.findByText(/chegaram a 8 repetições: suba a carga \(\+2,5 kg\)/)).toBeInTheDocument();
  });

  it('deveSubirCarga ignora treino com Reduzir, faixa incompleta e séries a menos', () => {
    const sessoes = [
      { id: 'n', treino_id: 't', inicio: '2026-12-01T10:00:00.000Z', reduzir_5: false, excluido: false },
      { id: 'r', treino_id: 't', inicio: '2026-12-05T10:00:00.000Z', reduzir_5: true, excluido: false },
      // Outro treino, com outra faixa: não entra na conta.
      { id: 'o', treino_id: 'x', inicio: '2026-12-06T10:00:00.000Z', reduzir_5: false, excluido: false },
    ];
    const serie = (sessao_id: string, reps: number) => ({
      sessao_id,
      exercicio_id: 'e',
      tipo: 'valida' as const,
      reps,
      excluido: false,
    });
    const base = {
      exercicio_id: 'e',
      sessao_atual: { id: 'hoje', treino_id: 't', inicio: '2026-12-08T10:00:00.000Z' },
      sessoes,
      reps_max: 9,
      planejadas: 2,
    };
    expect(deveSubirCarga({ ...base, series: [serie('n', 9), serie('n', 10), serie('r', 5), serie('o', 4)] })).toBe(true);
    expect(deveSubirCarga({ ...base, series: [serie('n', 9), serie('n', 8)] })).toBe(false);
    expect(deveSubirCarga({ ...base, series: [serie('n', 9)] })).toBe(false);
    expect(deveSubirCarga({ ...base, series: [] })).toBe(false);
  });
});

describe('volume semanal', () => {
  it('soma as séries por dia da semana, com metade para os secundários', async () => {
    const { banco, hack } = await bancoComTres();
    const pendulo = await exercicioSolto(banco, 'Pêndulo');
    await exercicioNoTreino(banco, idTreinoSemente(1), 'Supino', { planejadas: 2 });
    const linha = await obter(banco, 'treino_exercicio', hack.ligacaoId);
    if (linha !== undefined) {
      await atualizar(banco, 'treino_exercicio', linha.id, { exercicio_id: pendulo.id }, SEGUNDA);
    }
    await salvarTreino(banco, { treinoId: UPPER_A, novo: false, nome: 'Upper A', dias: [1, 4] }, SEGUNDA);
    const { musculos, semDia } = await lerVolume(banco);
    // Upper A duas vezes: Leg press e Extensora (peito, 3 cada) + Pêndulo; Lower A: Supino (2).
    expect(musculos).toEqual([
      { musculo: 'peito', diretas: 14, total: 14 },
      { musculo: 'quadriceps', diretas: 6, total: 6 },
      { musculo: 'gluteos', diretas: 0, total: 3 },
    ]);
    expect(semDia).toBe(false);
    await renderizar(<TelaVolume />, { banco });
    expect(await screen.findByRole('rowheader', { name: 'Peito' })).toBeInTheDocument();
  });
});

describe('achados da revisão', () => {
  it('Juntar um backup do formato 1 não apaga o plano nem as observações daqui', async () => {
    const banco = await bancoDeTeste(AGORA);
    await substituirTudo(banco, analisarBackup(JSON.stringify(backupBruto()), AGORA), AGORA);
    const linha = (await listarAtivos(banco, 'treino_exercicio'))[0];
    if (linha === undefined) throw new Error('sem linha');
    await salvarPlano(banco, linha.id, { reps_min: 6, reps_max: 9, observacao: 'daqui' }, AGORA);

    const antigo = bruto2();
    antigo.versao = 1;
    for (const t of antigo.tabelas.treino ?? []) delete t.observacao;
    for (const l of antigo.tabelas.treino_exercicio ?? []) {
      for (const campo of ['reps_min', 'reps_max', 'descanso_s', 'alternativa_id', 'observacao']) {
        Reflect.deleteProperty(l, campo);
      }
      l.series_planejadas = 5;
      l.atualizado_em = new Date(AGORA.getTime() + 60_000).toISOString();
    }
    const depois = new Date(AGORA.getTime() + 120_000);
    await juntar(banco, analisarBackup(JSON.stringify(antigo), depois), depois);
    expect(await obter(banco, 'treino_exercicio', linha.id)).toMatchObject({
      series_planejadas: 5,
      reps_min: 6,
      reps_max: 9,
      observacao: 'daqui',
    });
  });

  it('o cadastro não põe como linha própria quem já é alternativa no treino', async () => {
    const { banco, hack } = await bancoComTres();
    const pendulo = await exercicioSolto(banco, 'Pêndulo');
    await salvarPlano(banco, hack.ligacaoId, { alternativa_id: pendulo.id }, SEGUNDA);
    await expect(
      salvarExercicio(
        banco,
        {
          exercicioId: pendulo.id,
          novo: false,
          valores: {
            catalogoId: null,
            nome: 'Pêndulo',
            equipamento: 'maquina',
            estabilidade: 'alta',
            incremento: 2,
            principais: ['quadriceps'],
            secundarios: [],
          },
          treinos: new Map([[UPPER_A, 3]]),
          treinosOferecidos: [UPPER_A],
        },
        SEGUNDA,
      ),
    ).rejects.toThrow(JaNoTreino);
  });

  it('excluir o principal promove a alternativa, com o plano', async () => {
    const { banco, hack } = await bancoComTres();
    const pendulo = await exercicioSolto(banco, 'Pêndulo');
    await salvarPlano(banco, hack.ligacaoId, { alternativa_id: pendulo.id, reps_min: 6, reps_max: 9 }, SEGUNDA);
    await excluirExercicio(banco, hack.exercicio.id, SEGUNDA);
    expect(await obter(banco, 'treino_exercicio', hack.ligacaoId)).toMatchObject({
      excluido: false,
      exercicio_id: pendulo.id,
      alternativa_id: null,
      reps_min: 6,
    });
  });

  it('alternativa repetida (depois de um Juntar) só vale uma vez', () => {
    const linha = (n: number, exercicio: string, alternativa: string | null) => ({
      id: String(n),
      ordem: n,
      exercicio_id: exercicio,
      alternativa_id: alternativa,
    });
    const efetivas = alternativasEfetivas([linha(2, 'b', 'x'), linha(1, 'a', 'x'), linha(3, 'c', 'a')]);
    expect([...efetivas]).toEqual([['1', 'x']]);
  });

  it('mover ignora a linha de um exercício excluído', async () => {
    const { banco, hack, leg } = await bancoComTres();
    await excluir(banco, 'exercicio', leg.exercicio.id, SEGUNDA);
    await moverExercicio(banco, UPPER_A, hack.ligacaoId, 1, SEGUNDA);
    const ordem = async (id_: string) => (await obter(banco, 'treino_exercicio', id_))?.ordem;
    const extensora = (await listarAtivos(banco, 'treino_exercicio')).find((l) => l.ordem === 0);
    expect(extensora?.id).not.toBe(hack.ligacaoId);
    expect(await ordem(hack.ligacaoId)).toBe(1);
  });
});
