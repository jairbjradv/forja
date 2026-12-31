import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { UsarBanco } from '../../dados/banco';
import { gravarTimer, lerTimer } from '../../dados/estadoLocal';
import { listarAtivos } from '../../dados/repositorio';
import { comecarTreino } from '../../sessao/sessao';
import { dia, sessaoFeita } from '../../test/recuperacao';
import { UPPER_A, bancoComExercicio, criarRelogio, registrar, renderizarCom } from '../../test/sessaoExercicio';
import { TelaFinalizar } from './TelaFinalizar';

const timer = vi.hoisted(() => ({ falhar: false }));
vi.mock('../../dados/estadoLocal', async (original) => {
  const modulo = await original<typeof import('../../dados/estadoLocal')>();
  return {
    ...modulo,
    limparTimer: (db: IDBDatabase) =>
      timer.falhar ? Promise.reject(new Error('timer quebrado')) : modulo.limparTimer(db),
  };
});

/** Sessão de hoje em andamento, com 1 série de `reps` (antes: 10 repetições há 7 dias). */
async function preparar({ reps = 11, historico = true } = {}) {
  const { banco, exercicio } = await bancoComExercicio(3);
  if (historico) await sessaoFeita(banco, exercicio.id, { em: dia(7) });
  const sessao = await comecarTreino(banco, UPPER_A, dia(14));
  await registrar(banco, sessao.id, exercicio.id, { peso: 50, reps, em: dia(14) });
  return { banco, exercicio, sessao };
}

async function abrir(banco: IDBDatabase, usar?: UsarBanco, agora: Date = dia(14)) {
  const usuario = userEvent.setup({ delay: null });
  renderizarCom(<TelaFinalizar treinoId={UPPER_A} />, banco, criarRelogio(agora), usar);
  await screen.findByRole('button', { name: 'Finalizar treino' });
  return usuario;
}

const grupo = (nome: string) => within(screen.getByRole('group', { name: nome }));

async function sessaoDeHoje(banco: IDBDatabase, id: string) {
  const achada = (await listarAtivos(banco, 'sessao')).find((s) => s.id === id);
  if (achada === undefined) throw new Error('sessão sumiu');
  return achada;
}

async function esperarFim() {
  await waitFor(() => {
    expect(window.location.hash).toBe('#/');
  });
}

describe('TelaFinalizar', () => {
  it('mostra a sugestão sem marcar: só grava energia se a pessoa tocar', async () => {
    const { banco, sessao } = await preparar();
    await gravarTimer(banco, { iniciado_em_ms: dia(14).getTime(), duracao_ms: 90_000 });
    const usuario = await abrir(banco);
    expect(screen.getByText('Você fez 1 de 3 séries válidas planejadas.')).toBeInTheDocument();
    expect(grupo('Energia').queryByRole('radio', { checked: true })).not.toBeInTheDocument();
    expect(screen.getByText(/Sugestão: 5 \(você subiu na maioria dos exercícios\)/)).toBeInTheDocument();
    expect(document.querySelectorAll('[style]')).toHaveLength(0);
    await usuario.click(screen.getByRole('button', { name: 'Finalizar treino' }));
    await esperarFim();
    expect(await sessaoDeHoje(banco, sessao.id)).toMatchObject({
      energia: null,
      sono: null,
      dor_articular: null,
      so_cansaco: null,
      pulou_checkin: true,
    });
    expect((await sessaoDeHoje(banco, sessao.id)).fim).not.toBeNull();
    expect(await lerTimer(banco, dia(14).getTime())).toBeNull();
  });

  it('"Usar N" marca a sugestão e ela é gravada', async () => {
    const { banco, sessao } = await preparar();
    const usuario = await abrir(banco);
    await usuario.click(screen.getByRole('button', { name: 'Usar 5' }));
    expect(grupo('Energia').getByRole('radio', { name: '5' })).toBeChecked();
    expect(screen.queryByRole('button', { name: 'Usar 5' })).not.toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Finalizar treino' }));
    await esperarFim();
    expect(await sessaoDeHoje(banco, sessao.id)).toMatchObject({ energia: 5, pulou_checkin: false });
  });

  it('se o descanso não puder ser limpo, o treino encerra e a tela segue', async () => {
    const { banco, sessao } = await preparar();
    const usuario = await abrir(banco);
    timer.falhar = true;
    try {
      await usuario.click(screen.getByRole('button', { name: 'Finalizar treino' }));
      await esperarFim();
    } finally {
      timer.falhar = false;
    }
    expect(screen.queryByText('Não há treino para finalizar.')).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).toBeEmptyDOMElement();
    expect((await sessaoDeHoje(banco, sessao.id)).fim).not.toBeNull();
  });

  it('treino vencido e não finalizado: avisa a data e usa o horário da última série', async () => {
    const { banco, sessao } = await preparar();
    const usuario = await abrir(banco, undefined, dia(16));
    expect(screen.getByText(/Treino de 14\/12, que ficou sem finalizar/)).toBeInTheDocument();
    expect(screen.getByText('Você fez 1 de 3 séries válidas planejadas.')).toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Finalizar treino' }));
    await esperarFim();
    expect((await sessaoDeHoje(banco, sessao.id)).fim).toBe(dia(14).toISOString());
  });

  it('sem série nenhuma só oferece descartar', async () => {
    const { banco } = await bancoComExercicio();
    await comecarTreino(banco, UPPER_A, dia(14));
    const usuario = userEvent.setup({ delay: null });
    renderizarCom(<TelaFinalizar treinoId={UPPER_A} />, banco, criarRelogio(dia(14)));
    await usuario.click(await screen.findByRole('button', { name: 'Descartar treino' }));
    await esperarFim();
    expect(await listarAtivos(banco, 'sessao')).toHaveLength(0);
  });

  it('grava o que a pessoa escolher em cada pergunta, inclusive a dor por grupo', async () => {
    const { banco, sessao } = await preparar();
    const usuario = await abrir(banco);
    await usuario.click(grupo('Energia').getByRole('radio', { name: '2' }));
    await usuario.click(grupo('Sono da última noite').getByRole('radio', { name: '4' }));
    await usuario.click(grupo('Dor muscular: Peito').getByRole('radio', { name: '3' }));
    await usuario.click(grupo('Dor nas articulações').getByRole('radio', { name: '1' }));
    await usuario.click(screen.getByRole('radio', { name: 'Só cansaço' }));
    await usuario.click(screen.getByRole('button', { name: 'Finalizar treino' }));
    await esperarFim();
    expect(await sessaoDeHoje(banco, sessao.id)).toMatchObject({
      energia: 2,
      sono: 4,
      dor_articular: 1,
      so_cansaco: true,
    });
    expect(await listarAtivos(banco, 'dor_checkin')).toMatchObject([{ musculo: 'peito', nota: 3 }]);
  });

  it('cada resposta pode ser apagada, inclusive a vinda da sugestão', async () => {
    const { banco, sessao } = await preparar();
    const usuario = await abrir(banco);
    await usuario.click(screen.getByRole('button', { name: 'Usar 5' }));
    await usuario.click(screen.getByRole('button', { name: 'Apagar resposta: Energia' }));
    await usuario.click(screen.getByRole('radio', { name: 'Tensão no músculo' }));
    await usuario.click(screen.getByRole('button', { name: /Apagar resposta: Hoje foi/ }));
    await usuario.click(grupo('Dor muscular: Peito').getByRole('radio', { name: '2' }));
    await usuario.click(screen.getByRole('button', { name: 'Apagar resposta: Dor muscular: Peito' }));
    await usuario.click(screen.getByRole('button', { name: 'Finalizar treino' }));
    await esperarFim();
    expect(await sessaoDeHoje(banco, sessao.id)).toMatchObject({ energia: null, so_cansaco: null, pulou_checkin: true });
    expect(await listarAtivos(banco, 'dor_checkin')).toHaveLength(0);
  });

  it('"Finalizar sem responder" não grava nem a sugestão', async () => {
    const { banco, sessao } = await preparar();
    const usuario = await abrir(banco);
    await usuario.click(screen.getByRole('button', { name: 'Finalizar sem responder' }));
    await esperarFim();
    const fim = await sessaoDeHoje(banco, sessao.id);
    expect(fim).toMatchObject({ energia: null, pulou_checkin: true });
    expect(fim.fim).not.toBeNull();
  });

  it('sem histórico não há sugestão de energia', async () => {
    const { banco } = await preparar({ historico: false });
    await abrir(banco);
    expect(grupo('Energia').queryByRole('radio', { checked: true })).not.toBeInTheDocument();
    expect(screen.queryByText(/Sugestão:/)).not.toBeInTheDocument();
  });

  it('se a gravação falhar, avisa e mantém as respostas', async () => {
    const { banco } = await preparar();
    let falhar = false;
    const usuario = await abrir(banco, (acao) => {
      if (!falhar) return acao(banco);
      falhar = false; // só a gravação falha; a releitura volta a funcionar
      return Promise.reject(new DOMException('cheio', 'QuotaExceededError'));
    });
    await usuario.click(grupo('Sono da última noite').getByRole('radio', { name: '2' }));
    falhar = true;
    await usuario.click(screen.getByRole('button', { name: 'Finalizar treino' }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Não há espaço livre no aparelho');
    });
    expect(grupo('Sono da última noite').getByRole('radio', { name: '2' })).toBeChecked();
    expect(screen.getByRole('button', { name: 'Finalizar treino' })).toBeEnabled();
  });

  it('sem treino em andamento só avisa', async () => {
    const { banco } = await bancoComExercicio();
    renderizarCom(<TelaFinalizar treinoId={UPPER_A} />, banco, criarRelogio());
    expect(await screen.findByText('Não há treino para finalizar.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Finalizar treino' })).not.toBeInTheDocument();
  });
});
