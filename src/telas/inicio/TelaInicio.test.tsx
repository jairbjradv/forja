import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { listarAtivos } from '../../dados/repositorio';
import { finalizarSessao, iniciarSessao } from '../../sessao/sessao';
import { idTreinoSemente, semearTreinos } from '../../semente/treinos';
import { bancoDeTeste } from '../../test/dados';
import { exercicioNoTreino, registrarSerie } from '../../test/treinos';
import { SABADO, SEGUNDA, renderizar } from '../../test/ui';
import { ProvedorDados } from '../../ui';
import { inicioDaSemana, situacaoDoBackup } from './dados';
import { TelaInicio } from './TelaInicio';

const UPPER_A = idTreinoSemente(0);

async function bancoSemeado(agora: Date = SEGUNDA): Promise<IDBDatabase> {
  const db = await bancoDeTeste(agora);
  await semearTreinos(db, agora);
  return db;
}

describe('TelaInicio', () => {
  it('mostra a data, o treino de hoje e a lista Meus treinos', async () => {
    const banco = await bancoSemeado();
    await renderizar(<TelaInicio />, { banco });
    expect(await screen.findByRole('heading', { level: 2, name: 'Upper A' })).toBeInTheDocument();
    expect(screen.getByText('Treino de hoje')).toBeInTheDocument();
    expect(screen.getByText('Segunda-feira, 14 de dezembro')).toBeInTheDocument();
    const lista = within(screen.getByRole('region', { name: 'Meus treinos' }));
    expect(lista.getAllByRole('link')).toHaveLength(5); // 4 treinos + "+ Novo treino"
    expect(lista.getByRole('link', { name: /Lower B/ })).toHaveAttribute(
      'href',
      `#/treino/${encodeURIComponent(idTreinoSemente(3))}`,
    );
    expect(lista.getByText(/Seg/)).toBeInTheDocument();
  });

  it('treino de hoje sem exercícios oferece "Montar treino"', async () => {
    const banco = await bancoSemeado();
    await renderizar(<TelaInicio />, { banco });
    expect(await screen.findByRole('link', { name: 'Montar treino' })).toHaveAttribute('href', `#/treino/${UPPER_A}`);
    expect(screen.getByText('Este treino ainda não tem exercícios.')).toBeInTheDocument();
  });

  it('com exercícios, "Começar treino" abre a sessão direto e resume os músculos na lista', async () => {
    const banco = await bancoSemeado();
    await exercicioNoTreino(banco, UPPER_A, 'Supino máquina');
    await exercicioNoTreino(banco, UPPER_A, 'Crucifixo', { ordem: 1 });
    await renderizar(<TelaInicio />, { banco });
    const comecar = await screen.findByRole('button', { name: 'Começar treino' });
    expect(screen.getByText(/2 exercícios · você escolhe a ordem/)).toBeInTheDocument();
    expect(screen.getByText(/Seg · Peito/)).toBeInTheDocument();
    await userEvent.click(comecar);
    await waitFor(() => {
      expect(window.location.hash).toBe(`#/treino/${UPPER_A}`);
    });
    expect(await listarAtivos(banco, 'sessao')).toMatchObject([
      { treino_id: UPPER_A, energia: null, reduzir_5: false, pulou_checkin: true, fim: null },
    ]);
  });

  it('com sessão em andamento mostra "Continuar treino" e a marca "em andamento"', async () => {
    const banco = await bancoSemeado();
    await exercicioNoTreino(banco, UPPER_A, 'Supino máquina');
    await iniciarSessao(banco, { treinoId: UPPER_A, energia: 3, reduzir_5: false, pulou_checkin: false }, SEGUNDA);
    await renderizar(<TelaInicio />, { banco });
    expect(await screen.findByRole('link', { name: 'Continuar treino' })).toHaveAttribute('href', `#/treino/${UPPER_A}`);
    expect(screen.getByText('em andamento')).toBeInTheDocument();
  });

  it('marca "feito" o treino concluído na semana (texto, não só cor)', async () => {
    const banco = await bancoSemeado();
    const sessao = await iniciarSessao(
      banco,
      { treinoId: idTreinoSemente(1), energia: null, reduzir_5: false, pulou_checkin: true },
      SEGUNDA,
    );
    const { exercicio } = await exercicioNoTreino(banco, idTreinoSemente(1), 'Leg press');
    await registrarSerie(banco, sessao.id, exercicio.id);
    await finalizarSessao(banco, sessao.id, SEGUNDA);
    await renderizar(<TelaInicio />, { banco });
    const item = (await screen.findByRole('link', { name: /Lower A/ })).closest('li');
    expect(item).not.toBeNull();
    expect(within(item as HTMLElement).getByText('feito')).toBeInTheDocument();
  });

  it('depois de concluir o treino do dia mostra "concluído hoje" e só oferece "Começar de novo"', async () => {
    const banco = await bancoSemeado();
    const { exercicio } = await exercicioNoTreino(banco, UPPER_A, 'Supino máquina');
    const sessao = await iniciarSessao(banco, { treinoId: UPPER_A, energia: 3, reduzir_5: false, pulou_checkin: false }, SEGUNDA);
    await registrarSerie(banco, sessao.id, exercicio.id);
    await finalizarSessao(banco, sessao.id, SEGUNDA);
    await renderizar(<TelaInicio />, { banco });
    expect(await screen.findByRole('heading', { level: 2, name: 'Treino concluído hoje' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Começar treino' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Começar de novo' })).toBeEnabled();
  });

  it('série recente mantém "em andamento" mesmo com o treino começado há mais de 12 h', async () => {
    const banco = await bancoSemeado();
    const { exercicio } = await exercicioNoTreino(banco, UPPER_A, 'Supino máquina');
    const cedo = new Date(SEGUNDA.getTime() - 13 * 3_600_000);
    const sessao = await iniciarSessao(banco, { treinoId: UPPER_A, energia: null, reduzir_5: false, pulou_checkin: true }, cedo);
    await registrarSerie(banco, sessao.id, exercicio.id, 'valida', SEGUNDA);
    await renderizar(<TelaInicio />, { banco });
    expect(await screen.findByRole('link', { name: 'Continuar treino' })).toBeInTheDocument();
  });

  it('uma sessão de ontem não conta como concluído hoje', async () => {
    const banco = await bancoSemeado();
    await exercicioNoTreino(banco, UPPER_A, 'Supino máquina');
    const ontem = new Date(SEGUNDA.getTime() - 86_400_000);
    const sessao = await iniciarSessao(banco, { treinoId: UPPER_A, energia: 3, reduzir_5: false, pulou_checkin: false }, ontem);
    await finalizarSessao(banco, sessao.id, ontem);
    await renderizar(<TelaInicio />, { banco });
    expect(await screen.findByRole('button', { name: 'Começar treino' })).toBeInTheDocument();
  });

  it('em dia de descanso mostra o próximo treino', async () => {
    const banco = await bancoSemeado(SABADO);
    await renderizar(<TelaInicio />, { banco, agora: SABADO });
    expect(await screen.findByRole('heading', { level: 2, name: 'Hoje é descanso' })).toBeInTheDocument();
    expect(screen.getByText(/Próximo treino: Upper A · segunda-feira/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver Upper A' })).toBeInTheDocument();
  });

  it('sem nenhum treino explica que não há treino cadastrado', async () => {
    await renderizar(<TelaInicio />);
    expect(await screen.findByRole('heading', { level: 2, name: 'Nenhum treino cadastrado' })).toBeInTheDocument();
  });

  it('não mostra aviso de backup (ele fica nos Ajustes)', async () => {
    const banco = await bancoSemeado();
    await renderizar(<TelaInicio />, { banco });
    await screen.findByRole('heading', { level: 2, name: 'Meus treinos' });
    expect(screen.queryByRole('region', { name: 'Lembrete de backup' })).not.toBeInTheDocument();
  });

  it('oferece criar treino na lista', async () => {
    const banco = await bancoSemeado();
    await renderizar(<TelaInicio />, { banco });
    expect(await screen.findByRole('link', { name: '+ Novo treino' })).toHaveAttribute('href', '#/treino/novo');
  });

  it('sem nenhum treino o cartão leva a criar o primeiro', async () => {
    await renderizar(<TelaInicio />);
    expect(await screen.findByRole('link', { name: 'Criar treino' })).toHaveAttribute('href', '#/treino/novo');
  });

  it('mostra erro legível quando o banco falha', async () => {
    render(
      <ProvedorDados usar={() => Promise.reject(new Error('x'))}>
        <TelaInicio />
      </ProvedorDados>,
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível ler os dados');
  });

  it('no erro de leitura, "Tentar de novo" lê outra vez', async () => {
    const banco = await bancoSemeado();
    let falhar = true;
    render(
      <ProvedorDados
        usar={(acao) => (falhar ? Promise.reject(new Error('x')) : acao(banco))}
        agora={() => SEGUNDA}
      >
        <TelaInicio />
      </ProvedorDados>,
    );
    const usuario = userEvent.setup();
    await screen.findByRole('alert');
    falhar = false;
    await usuario.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByRole('heading', { level: 2, name: 'Upper A' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tentar de novo' })).not.toBeInTheDocument();
  });
});

describe('dados do início', () => {
  it('inicioDaSemana volta para a segunda-feira 00:00 local', () => {
    const quarta = new Date(2026, 11, 16, 15, 30);
    expect(inicioDaSemana(quarta)).toEqual(new Date(2026, 11, 14));
    const domingo = new Date(2026, 11, 20, 23, 0);
    expect(inicioDaSemana(domingo)).toEqual(new Date(2026, 11, 14));
  });

  it('situacaoDoBackup', () => {
    const agora = new Date('2026-12-14T12:00:00Z');
    expect(situacaoDoBackup(null, 10, agora)).toEqual({ atrasado: true, dias: null });
    expect(situacaoDoBackup('2026-12-10T12:00:00Z', 10, agora)).toEqual({ atrasado: false, dias: 4 });
    expect(situacaoDoBackup('2026-12-01T12:00:00Z', 10, agora)).toEqual({ atrasado: true, dias: 13 });
    // backup "no futuro" (relógio mudou) não vira dias negativos
    expect(situacaoDoBackup('2026-12-20T12:00:00Z', 10, agora)).toEqual({ atrasado: false, dias: 0 });
  });
});
