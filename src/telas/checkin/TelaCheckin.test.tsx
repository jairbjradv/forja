import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { UsarBanco } from '../../dados/banco';
import { listarAtivos } from '../../dados/repositorio';
import { idTreinoSemente, semearTreinos } from '../../semente/treinos';
import { iniciarSessao } from '../../sessao/sessao';
import { bancoDeTeste } from '../../test/dados';
import { SEGUNDA, renderizar } from '../../test/ui';
import { criarRelogio, renderizarCom } from '../../test/sessaoExercicio';
import { TelaCheckin } from './TelaCheckin';

const UPPER_A = idTreinoSemente(0);

async function abrir() {
  const banco = await bancoDeTeste(SEGUNDA);
  await semearTreinos(banco, SEGUNDA);
  const usuario = userEvent.setup({ delay: null });
  await renderizar(<TelaCheckin treinoId={UPPER_A} />, { banco, caminho: `/treino/${UPPER_A}/checkin` });
  await screen.findByRole('button', { name: 'Pular por hoje' });
  return { banco, usuario };
}

async function comecar(usuario: ReturnType<typeof userEvent.setup>) {
  const botao = screen.getByRole('button', { name: 'Começar treino' });
  await waitFor(() => {
    expect(botao).toBeEnabled();
  });
  await usuario.click(botao);
}

async function sessaoGravada(banco: IDBDatabase) {
  const [sessao, ...resto] = await listarAtivos(banco, 'sessao');
  expect(resto).toHaveLength(0);
  if (sessao === undefined) throw new Error('sessão não gravada');
  return sessao;
}

describe('TelaCheckin', () => {
  it('pergunta só a energia (1 a 5), com o botão principal desligado até responder', async () => {
    const { usuario } = await abrir();
    expect(screen.getByRole('heading', { level: 1, name: 'Como você está hoje?' })).toBeInTheDocument();
    expect(screen.getByText('Treino de hoje · Upper A')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /sem responder/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole('radio')).toHaveLength(5);
    expect(screen.queryByText(/Sono|Estresse|Dor/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Começar treino' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Pular por hoje' })).toBeEnabled();
    await usuario.click(screen.getByRole('radio', { name: '4' }));
    expect(screen.getByRole('radio', { name: '4' })).toBeChecked();
    expect(screen.getByRole('button', { name: 'Começar treino' })).toBeEnabled();
    expect(document.querySelectorAll('[style]')).toHaveLength(0);
  });

  it('energia normal (3 a 5): começa o treino sem perguntar da redução', async () => {
    const { banco, usuario } = await abrir();
    await usuario.click(screen.getByRole('radio', { name: '4' }));
    expect(screen.queryByText(/Reduzir a carga/)).not.toBeInTheDocument();
    await comecar(usuario);
    await waitFor(() => {
      expect(window.location.hash).toBe(`#/treino/${UPPER_A}`);
    });
    expect(await sessaoGravada(banco)).toMatchObject({ energia: 4, reduzir_5: false, pulou_checkin: false });
  });

  it('energia 1 ou 2 pergunta "Reduzir 5% ou Manter" e só libera depois da escolha', async () => {
    const { usuario } = await abrir();
    await usuario.click(screen.getByRole('radio', { name: '2' }));
    expect(screen.getByText(/Energia baixa hoje/)).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Reduzir 5%' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Manter' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Começar treino' })).toBeDisabled();
    await usuario.click(screen.getByRole('radio', { name: 'Manter' }));
    expect(screen.getByRole('button', { name: 'Começar treino' })).toBeEnabled();
  });

  it('energia baixa + Reduzir 5% grava reduzir_5 verdadeiro', async () => {
    const { banco, usuario } = await abrir();
    await usuario.click(screen.getByRole('radio', { name: '2' }));
    await usuario.click(screen.getByRole('radio', { name: 'Reduzir 5%' }));
    await comecar(usuario);
    await waitFor(() => {
      expect(window.location.hash).toBe(`#/treino/${UPPER_A}`);
    });
    expect(await sessaoGravada(banco)).toMatchObject({ energia: 2, reduzir_5: true, pulou_checkin: false });
  });

  it('energia baixa + Manter grava reduzir_5 falso (conta como treino normal)', async () => {
    const { banco, usuario } = await abrir();
    await usuario.click(screen.getByRole('radio', { name: '1' }));
    await usuario.click(screen.getByRole('radio', { name: 'Manter' }));
    await comecar(usuario);
    await waitFor(async () => {
      expect(await listarAtivos(banco, 'sessao')).toHaveLength(1);
    });
    expect(await sessaoGravada(banco)).toMatchObject({ energia: 1, reduzir_5: false, pulou_checkin: false });
  });

  it('trocar a energia baixa por uma normal descarta o Reduzir já escolhido', async () => {
    const { banco, usuario } = await abrir();
    await usuario.click(screen.getByRole('radio', { name: '2' }));
    await usuario.click(screen.getByRole('radio', { name: 'Reduzir 5%' }));
    await usuario.click(screen.getByRole('radio', { name: '3' }));
    expect(screen.queryByRole('radio', { name: 'Reduzir 5%' })).not.toBeInTheDocument();
    await comecar(usuario);
    await waitFor(async () => {
      expect(await listarAtivos(banco, 'sessao')).toHaveLength(1);
    });
    expect(await sessaoGravada(banco)).toMatchObject({ energia: 3, reduzir_5: false });
  });

  it('Pular por hoje grava check-in pulado, sem energia e sem redução', async () => {
    const { banco, usuario } = await abrir();
    await usuario.click(screen.getByRole('radio', { name: '2' })); // escolher e depois desistir
    await usuario.click(screen.getByRole('button', { name: 'Pular por hoje' }));
    await waitFor(() => {
      expect(window.location.hash).toBe(`#/treino/${UPPER_A}`);
    });
    expect(await sessaoGravada(banco)).toMatchObject({ energia: null, reduzir_5: false, pulou_checkin: true });
  });

  it('se a gravação falhar, avisa e mantém a escolha para tentar de novo', async () => {
    const banco = await bancoDeTeste(SEGUNDA);
    await semearTreinos(banco, SEGUNDA);
    let falhar = false;
    const usar: UsarBanco = (acao) => {
      if (falhar) {
        falhar = false; // só a gravação da sessão falha
        return Promise.reject(new DOMException('cheio', 'QuotaExceededError'));
      }
      return acao(banco);
    };
    const usuario = userEvent.setup({ delay: null });
    renderizarCom(<TelaCheckin treinoId={UPPER_A} />, banco, criarRelogio(), usar);
    await usuario.click(await screen.findByRole('radio', { name: '2' }));
    await usuario.click(screen.getByRole('radio', { name: 'Reduzir 5%' }));
    falhar = true;
    await comecar(usuario);
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Não há espaço livre no aparelho');
    });
    expect(screen.getByRole('radio', { name: '2' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Reduzir 5%' })).toBeChecked();
    expect(await listarAtivos(banco, 'sessao')).toHaveLength(0);
    await comecar(usuario);
    await waitFor(async () => {
      expect(await listarAtivos(banco, 'sessao')).toHaveLength(1);
    });
  });

  it('com treino em andamento vai direto para ele, sem perguntar de novo', async () => {
    const banco = await bancoDeTeste(SEGUNDA);
    await semearTreinos(banco, SEGUNDA);
    await iniciarSessao(banco, { treinoId: UPPER_A, energia: 3, reduzir_5: false, pulou_checkin: false }, SEGUNDA);
    await renderizar(<TelaCheckin treinoId={UPPER_A} />, { banco, caminho: `/treino/${UPPER_A}/checkin` });
    await waitFor(() => {
      expect(window.location.hash).toBe(`#/treino/${UPPER_A}`);
    });
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    expect(await listarAtivos(banco, 'sessao')).toHaveLength(1);
  });

  it('treino que não existe avisa e não oferece começar', async () => {
    await renderizar(<TelaCheckin treinoId="nada" />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Treino não encontrado' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Começar treino' })).not.toBeInTheDocument();
  });
});
