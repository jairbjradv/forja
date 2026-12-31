import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { UsarBanco } from '../../dados/banco';
import { gravarTimer, lerTimer } from '../../dados/estadoLocal';
import { listarAtivos } from '../../dados/repositorio';
import { comecarTreino } from '../../sessao/sessao';
import { dia, sessaoFeita } from '../../test/recuperacao';
import { UPPER_A, bancoComExercicio, criarRelogio, registrar, renderizarCom } from '../../test/sessaoExercicio';
import { TelaFinalizar } from './TelaFinalizar';

/** Sessão de hoje em andamento, com 1 série de `reps` (antes: 10 repetições há 7 dias). */
async function preparar({ reps = 11, historico = true } = {}) {
  const { banco, exercicio } = await bancoComExercicio(3);
  if (historico) await sessaoFeita(banco, exercicio.id, { em: dia(7) });
  const sessao = await comecarTreino(banco, UPPER_A, dia(14));
  await registrar(banco, sessao.id, exercicio.id, { peso: 50, reps, em: dia(14) });
  return { banco, exercicio, sessao };
}

async function abrir(banco: IDBDatabase, usar?: UsarBanco) {
  const usuario = userEvent.setup({ delay: null });
  renderizarCom(<TelaFinalizar treinoId={UPPER_A} />, banco, criarRelogio(), usar);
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
  it('traz a energia sugerida pelo desempenho e grava quando a pessoa confirma', async () => {
    const { banco, sessao } = await preparar();
    await gravarTimer(banco, { iniciado_em_ms: dia(14).getTime(), duracao_ms: 90_000 });
    const usuario = await abrir(banco);
    expect(screen.getByText('Você fez 1 de 3 séries válidas planejadas.')).toBeInTheDocument();
    expect(grupo('Energia').getByRole('radio', { name: '5' })).toBeChecked();
    expect(screen.getByText(/Sugerimos 5: você subiu na maioria dos exercícios/)).toBeInTheDocument();
    expect(document.querySelectorAll('[style]')).toHaveLength(0);
    await usuario.click(screen.getByRole('button', { name: 'Finalizar treino' }));
    await esperarFim();
    expect(await sessaoDeHoje(banco, sessao.id)).toMatchObject({
      energia: 5,
      sono: null,
      dor_articular: null,
      so_cansaco: null,
      pulou_checkin: false,
    });
    expect((await sessaoDeHoje(banco, sessao.id)).fim).not.toBeNull();
    expect(await lerTimer(banco, dia(14).getTime())).toBeNull();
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

  it('cada resposta pode ser apagada, inclusive a sugerida', async () => {
    const { banco, sessao } = await preparar();
    const usuario = await abrir(banco);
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
    expect(screen.queryByText(/Sugerimos/)).not.toBeInTheDocument();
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
    expect(await screen.findByText('Não há treino em andamento.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Finalizar treino' })).not.toBeInTheDocument();
  });
});
