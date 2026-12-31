import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { listarAtivos } from '../../dados/repositorio';
import { comecarTreino } from '../../sessao/sessao';
import { UPPER_A, bancoComExercicio, criarRelogio, registrar, renderizarCom } from '../../test/sessaoExercicio';
import { SEGUNDA } from '../../test/ui';
import { TelaTreino } from './TelaTreino';

async function abrir(banco: IDBDatabase, relogio = criarRelogio()) {
  const usuario = userEvent.setup({ delay: null });
  renderizarCom(<TelaTreino treinoId={UPPER_A} />, banco, relogio);
  await screen.findByRole('list');
  return { usuario, relogio };
}

describe('TelaTreino: começar com um toque', () => {
  it('logo após começar, ignora o toque em Finalizar e em Descartar', async () => {
    const { banco } = await bancoComExercicio();
    const { usuario, relogio } = await abrir(banco);
    await usuario.click(screen.getByRole('button', { name: 'Começar treino' }));
    await usuario.click(await screen.findByRole('link', { name: 'Finalizar treino' }));
    await usuario.click(screen.getByRole('button', { name: 'Descartar treino' }));
    expect(window.location.hash).toBe('');
    expect(await listarAtivos(banco, 'sessao')).toHaveLength(1);
    relogio.avancar(2);
    await usuario.click(screen.getByRole('link', { name: 'Finalizar treino' }));
    expect(window.location.hash).toBe(`#/treino/${UPPER_A}/finalizar`);
  });

  it('sem séries, "Descartar treino" desfaz o começo', async () => {
    const { banco } = await bancoComExercicio();
    await comecarTreino(banco, UPPER_A, SEGUNDA);
    const relogio = criarRelogio();
    relogio.avancar(5);
    const { usuario } = await abrir(banco, relogio);
    await usuario.click(await screen.findByRole('button', { name: 'Descartar treino' }));
    expect(await screen.findByRole('button', { name: 'Começar treino' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Treino descartado.');
    expect(await listarAtivos(banco, 'sessao')).toHaveLength(0);
  });

  it('com série registrada não há o que descartar', async () => {
    const { banco, exercicio } = await bancoComExercicio();
    const sessao = await comecarTreino(banco, UPPER_A, SEGUNDA);
    await registrar(banco, sessao.id, exercicio.id, { peso: 50, reps: 10 });
    await abrir(banco);
    expect(await screen.findByRole('link', { name: 'Finalizar treino' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Descartar treino' })).not.toBeInTheDocument();
  });

  it('oferece finalizar o treino que venceu sem finalizar, e ainda deixa começar outro', async () => {
    const { banco, exercicio } = await bancoComExercicio();
    const antes = new Date(SEGUNDA.getTime() - 2 * 86_400_000);
    const sessao = await comecarTreino(banco, UPPER_A, antes);
    await registrar(banco, sessao.id, exercicio.id, { peso: 50, reps: 10, em: antes });
    const { usuario } = await abrir(banco);
    expect(await screen.findByText('O treino de 12/12 ficou sem finalizar.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Começar treino' })).toBeInTheDocument();
    await usuario.click(screen.getByRole('link', { name: 'Finalizar o treino de 12/12' }));
    await waitFor(() => {
      expect(window.location.hash).toBe(`#/treino/${UPPER_A}/finalizar`);
    });
  });
});
