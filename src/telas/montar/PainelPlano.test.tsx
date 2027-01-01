import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import json from '../../catalogo/catalogo.json';
import type { EntradaCatalogo } from '../../catalogo/converter';
import { ID_PERFIL } from '../../dados/esquema';
import { criar, listarAtivos, obter } from '../../dados/repositorio';
import { montarPlano } from '../../regras/plano/montar';
import { idTreinoSemente, semearTreinos } from '../../semente/treinos';
import { bancoDeTeste } from '../../test/dados';
import { exercicioNoTreino } from '../../test/treinos';
import { SEGUNDA, renderizar } from '../../test/ui';
import { PainelPlano } from './PainelPlano';
import { salvarMontagem, type Escolhas } from './dados';

const catalogo = json as readonly EntradaCatalogo[];
const ha = (dias: number) => new Date(SEGUNDA.getTime() - dias * 24 * 60 * 60 * 1000);
const ESCOLHAS: Escolhas = { nivel: 'iniciante', enfases: [], dias_semana: [1, 3], equipamento: 'tanto_faz' };

async function semeado(): Promise<IDBDatabase> {
  const banco = await bancoDeTeste(SEGUNDA);
  await semearTreinos(banco, SEGUNDA);
  return banco;
}

/** Plano criado há 100 dias, com um treino feito há 99. */
async function hora(): Promise<IDBDatabase> {
  const banco = await semeado();
  await salvarMontagem(banco, ESCOLHAS, montarPlano({ ...ESCOLHAS, nivel_plano: 1 }, catalogo), ha(100));
  const [treino] = await listarAtivos(banco, 'treino');
  const em = ha(99).toISOString();
  await criar(
    banco,
    'sessao',
    {
      treino_id: treino?.id ?? '',
      inicio: em,
      fim: em,
      sono: null,
      energia: null,
      estresse: null,
      dor_articular: null,
      reduzir_5: false,
      pulou_checkin: true,
      so_cansaco: null,
    },
    ha(99),
  );
  return banco;
}

describe('PainelPlano', () => {
  it('sem perfil e sem exercícios, convida a montar o treino', async () => {
    await renderizar(<PainelPlano />, { banco: await semeado() });
    expect(await screen.findByRole('link', { name: 'Montar para mim' })).toHaveAttribute('href', '#/montar');
  });

  it('não aparece para quem já tem treino montado à mão', async () => {
    const banco = await semeado();
    await exercicioNoTreino(banco, idTreinoSemente(0), 'Meu supino');
    const { container } = await renderizar(<PainelPlano />, { banco });
    await new Promise((resolver) => setTimeout(resolver, 50));
    expect(container).toBeEmptyDOMElement();
  });

  it('depois de 3 meses pergunta pelo nível 2; aceitar troca os exercícios', async () => {
    const banco = await hora();
    const antes = await listarAtivos(banco, 'treino_exercicio');
    await renderizar(<PainelPlano />, { banco });
    expect(await screen.findByRole('heading', { name: 'Quer ir para o nível 2?' })).toBeInTheDocument();
    expect(screen.getByText(/cerca de 3 meses/)).toBeInTheDocument();
    expect(screen.getByText(/Ver as \d+ trocas/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Ir para o nível 2' }));
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: 'Quer ir para o nível 2?' })).not.toBeInTheDocument();
    });
    expect(await obter(banco, 'perfil', ID_PERFIL)).toMatchObject({ nivel_plano: 2 });
    expect(await listarAtivos(banco, 'treino_exercicio')).not.toEqual(antes);
  });

  it('"Agora não" fecha a pergunta sem mexer em nada', async () => {
    const banco = await hora();
    const antes = await listarAtivos(banco, 'treino_exercicio');
    await renderizar(<PainelPlano />, { banco });
    await userEvent.click(await screen.findByRole('button', { name: 'Agora não' }));
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Agora não' })).not.toBeInTheDocument();
    });
    expect(await obter(banco, 'perfil', ID_PERFIL)).toMatchObject({ nivel_plano: 1, adiado_em: SEGUNDA.toISOString() });
    expect(await listarAtivos(banco, 'treino_exercicio')).toEqual(antes);
  });
});
