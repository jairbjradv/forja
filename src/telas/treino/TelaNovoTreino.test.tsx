import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { listarAtivos, obter } from '../../dados/repositorio';
import { ROTAS } from '../../rotas';
import { idTreinoSemente, semearTreinos } from '../../semente/treinos';
import { bancoDeTeste } from '../../test/dados';
import { exercicioNoTreino } from '../../test/treinos';
import { SEGUNDA, renderizar } from '../../test/ui';
import { casarCaminho } from '../../ui/caminhos';
import { chaveDoNome, excluirTreino, salvarTreino } from './gerenciar';
import { TelaNovoTreino } from './TelaNovoTreino';

const UPPER_A = idTreinoSemente(0);

async function abrir(treinoId?: string, semear = true) {
  const banco = await bancoDeTeste(SEGUNDA);
  if (semear) await semearTreinos(banco, SEGUNDA);
  const tela = await renderizar(<TelaNovoTreino treinoId={treinoId} />, { banco });
  await screen.findByLabelText('Nome do treino');
  return tela;
}

describe('chaveDoNome', () => {
  it('ignora caixa, acento e espaços repetidos', () => {
    expect(chaveDoNome('  Upper   A ')).toBe('upper a');
    expect(chaveDoNome('Peito Ômega')).toBe('peito omega');
  });
});

describe('rotas de treino', () => {
  it('/treino/novo vence /treino/:treinoId, e /treino/:id/editar existe', () => {
    expect(ROTAS.find((r) => casarCaminho(r.padrao, '/treino/novo') !== null)?.padrao).toBe('/treino/novo');
    expect(ROTAS.find((r) => casarCaminho(r.padrao, '/treino/abc') !== null)?.padrao).toBe('/treino/:treinoId');
    expect(ROTAS.find((r) => casarCaminho(r.padrao, '/treino/abc/editar') !== null)?.padrao).toBe(
      '/treino/:treinoId/editar',
    );
  });
});

describe('TelaNovoTreino: criar', () => {
  it('mostra as sugestões e os 7 dias, nenhum marcado', async () => {
    await abrir(undefined, false);
    expect(screen.getByRole('heading', { level: 1, name: 'Novo treino' })).toBeInTheDocument();
    const sugestoes = within(screen.getByRole('list', { name: 'Sugestões de nome' }));
    for (const nome of ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'Upper A', 'Upper B', 'Lower A', 'Lower B']) {
      expect(sugestoes.getByRole('button', { name: nome })).toBeEnabled();
    }
    const dias = within(screen.getByRole('group', { name: /Dias da semana/ })).getAllByRole('checkbox');
    expect(dias).toHaveLength(7);
    expect(dias.filter((c) => (c as HTMLInputElement).checked)).toHaveLength(0);
  });

  it('toque na sugestão preenche o nome; cria o treino com os dias marcados', async () => {
    const usuario = userEvent.setup();
    const { banco } = await abrir(undefined, false);
    await usuario.click(screen.getByRole('button', { name: 'C' }));
    expect(screen.getByLabelText('Nome do treino')).toHaveValue('C');
    await usuario.click(screen.getByRole('checkbox', { name: 'quarta-feira' }));
    await usuario.click(screen.getByRole('checkbox', { name: 'segunda-feira' }));
    await usuario.click(screen.getByRole('button', { name: 'Criar treino' }));

    await waitFor(async () => {
      const treinos = await listarAtivos(banco, 'treino');
      expect(treinos).toHaveLength(1);
      expect(treinos[0]?.nome).toBe('C');
      expect(treinos[0]?.dias_semana).toEqual([1, 3]);
    });
    await waitFor(() => {
      expect(window.location.hash).toMatch(/^#\/treino\/[0-9a-f-]{36}$/);
    });
  });

  it('aceita nome livre e dias vazios', async () => {
    const usuario = userEvent.setup();
    const { banco } = await abrir(undefined, false);
    await usuario.type(screen.getByLabelText('Nome do treino'), 'Peito e tríceps');
    await usuario.click(screen.getByRole('button', { name: 'Criar treino' }));
    await waitFor(async () => {
      const treinos = await listarAtivos(banco, 'treino');
      expect(treinos.map((t) => [t.nome, t.dias_semana])).toEqual([['Peito e tríceps', []]]);
    });
  });

  it('recusa nome vazio, com erro ligado ao campo e foco nele', async () => {
    const usuario = userEvent.setup();
    await abrir();
    await usuario.click(screen.getByRole('button', { name: 'Criar treino' }));
    const campo = screen.getByLabelText('Nome do treino');
    expect(campo).toHaveFocus();
    expect(campo).toHaveAttribute('aria-invalid', 'true');
    const erro = screen.getByText('Digite o nome do treino.');
    expect(campo.getAttribute('aria-describedby')?.split(' ')).toContain(erro.id);
  });

  it('recusa nome de outro treino ativo (sem diferenciar caixa e espaços)', async () => {
    const usuario = userEvent.setup();
    const { banco } = await abrir();
    await usuario.type(screen.getByLabelText('Nome do treino'), '  upper   a ');
    await usuario.click(screen.getByRole('button', { name: 'Criar treino' }));
    expect(await screen.findByText('Já existe um treino com este nome. Escolha outro nome.')).toBeInTheDocument();
    expect(await listarAtivos(banco, 'treino')).toHaveLength(4);
  });

  it('sugestão de nome que já existe fica desativada', async () => {
    await abrir();
    expect(screen.getByRole('button', { name: 'Upper A (já existe)' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'A' })).toBeEnabled();
  });
});

describe('TelaNovoTreino: editar e excluir', () => {
  it('mostra nome e dias atuais e salva a mudança no mesmo treino', async () => {
    const usuario = userEvent.setup();
    const { banco } = await abrir(UPPER_A);
    expect(screen.getByRole('heading', { level: 1, name: 'Editar treino' })).toBeInTheDocument();
    expect(screen.getByLabelText('Nome do treino')).toHaveValue('Upper A');
    expect(screen.getByRole('checkbox', { name: 'segunda-feira' })).toBeChecked();
    await usuario.clear(screen.getByLabelText('Nome do treino'));
    await usuario.type(screen.getByLabelText('Nome do treino'), 'Peito');
    await usuario.click(screen.getByRole('checkbox', { name: 'sexta-feira' }));
    await usuario.click(screen.getByRole('button', { name: 'Salvar alterações' }));
    await waitFor(async () => {
      const treino = await obter(banco, 'treino', UPPER_A);
      expect(treino?.nome).toBe('Peito');
      expect(treino?.dias_semana).toEqual([1, 5]);
    });
    expect(await listarAtivos(banco, 'treino')).toHaveLength(4);
  });

  it('manter o próprio nome não conta como nome em uso', async () => {
    const usuario = userEvent.setup();
    const { banco } = await abrir(UPPER_A);
    await usuario.click(screen.getByRole('checkbox', { name: 'terça-feira' }));
    await usuario.click(screen.getByRole('button', { name: 'Salvar alterações' }));
    await waitFor(async () => {
      expect((await obter(banco, 'treino', UPPER_A))?.dias_semana).toEqual([1, 2]);
    });
  });

  it('exclui o treino e as ligações com exercícios, depois de confirmar', async () => {
    const usuario = userEvent.setup();
    const banco = await bancoDeTeste(SEGUNDA);
    await semearTreinos(banco, SEGUNDA);
    await exercicioNoTreino(banco, UPPER_A, 'Supino');
    await renderizar(<TelaNovoTreino treinoId={UPPER_A} />, { banco });
    await usuario.click(await screen.findByRole('button', { name: 'Excluir treino' }));
    const dialogo = within(await screen.findByRole('dialog'));
    expect(dialogo.getByText(/Os exercícios e as séries já registradas continuam guardados/)).toBeInTheDocument();
    await usuario.click(dialogo.getByRole('button', { name: 'Excluir' }));
    await waitFor(async () => {
      expect((await listarAtivos(banco, 'treino')).map((t) => t.id)).not.toContain(UPPER_A);
    });
    expect(await listarAtivos(banco, 'treino_exercicio')).toHaveLength(0);
    expect(await listarAtivos(banco, 'exercicio')).toHaveLength(1);
    await waitFor(() => {
      expect(window.location.hash).toBe('#/');
    });
  });

  it('treino que não existe mais mostra aviso', async () => {
    const banco = await bancoDeTeste(SEGUNDA);
    await renderizar(<TelaNovoTreino treinoId="nao-existe" />, { banco });
    expect(await screen.findByText(/Este treino não existe mais/)).toBeInTheDocument();
  });
});

describe('gerenciar', () => {
  it('salvarTreino com o mesmo id repete sem duplicar, e excluir é idempotente', async () => {
    const banco = await bancoDeTeste(SEGUNDA);
    const pedido = { treinoId: crypto.randomUUID(), novo: true, nome: 'D', dias: [3, 1, 3] as const };
    await salvarTreino(banco, pedido, SEGUNDA);
    await salvarTreino(banco, pedido, SEGUNDA);
    const ativos = await listarAtivos(banco, 'treino');
    expect(ativos).toHaveLength(1);
    expect(ativos[0]?.dias_semana).toEqual([1, 3]);
    await excluirTreino(banco, pedido.treinoId, SEGUNDA);
    await excluirTreino(banco, pedido.treinoId, SEGUNDA);
    expect(await listarAtivos(banco, 'treino')).toHaveLength(0);
  });

  it('editar um treino excluído é recusado', async () => {
    const banco = await bancoDeTeste(SEGUNDA);
    const id = crypto.randomUUID();
    await salvarTreino(banco, { treinoId: id, novo: true, nome: 'E', dias: [] }, SEGUNDA);
    await excluirTreino(banco, id, SEGUNDA);
    await expect(salvarTreino(banco, { treinoId: id, novo: false, nome: 'E2', dias: [] }, SEGUNDA)).rejects.toThrow();
  });
});
