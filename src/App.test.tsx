import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { App } from './App';
import { listarAtivos } from './dados/repositorio';
import { idTreinoSemente, semearTreinos } from './semente/treinos';
import { bancoDeTeste } from './test/dados';
import { SEGUNDA } from './test/ui';

vi.mock('virtual:pwa-register/react', () => ({ useRegisterSW: vi.fn() }));

const UPPER_A = idTreinoSemente(0);

/** Aparelho que já abriu o app antes (só a primeira abertura leva às boas-vindas). */
async function bancoJaUsado(): Promise<IDBDatabase> {
  const banco = await bancoDeTeste(SEGUNDA);
  await semearTreinos(banco, SEGUNDA);
  return banco;
}

async function abrir(caminho = '', preparar = bancoJaUsado) {
  const banco = await preparar();
  window.location.hash = caminho === '' ? '' : `#${caminho}`;
  render(<App usar={(acao) => acao(banco)} agora={() => SEGUNDA} />);
  return { banco, usuario: userEvent.setup() };
}

describe('App', () => {
  beforeEach(() => {
    vi.mocked(useRegisterSW).mockReturnValue({
      needRefresh: [false, vi.fn()],
      offlineReady: [false, vi.fn()],
      updateServiceWorker: vi.fn(() => Promise.resolve()),
    });
  });

  it('na primeira abertura cria os 4 treinos e começa pelas boas-vindas', async () => {
    const { banco, usuario } = await abrir('', () => bancoDeTeste(SEGUNDA));
    expect(await screen.findByRole('heading', { level: 1, name: 'Montar meu treino' })).toBeInTheDocument();
    expect(window.location.hash).toBe('#/montar');
    expect(await listarAtivos(banco, 'treino')).toHaveLength(4);
    await usuario.click(screen.getByRole('button', { name: 'Quero montar o meu' }));
    expect(await screen.findByRole('heading', { level: 2, name: 'Upper A' })).toBeInTheDocument();
    expect(await listarAtivos(banco, 'treino')).toHaveLength(4);
  });

  it('quem já usa o app abre direto no Início', async () => {
    const { banco } = await abrir();
    expect(await screen.findByRole('heading', { level: 2, name: 'Upper A' })).toBeInTheDocument();
    expect(screen.getByRole('main')).toBeInTheDocument();
    expect(await listarAtivos(banco, 'treino')).toHaveLength(4);
    expect(within(screen.getByRole('region', { name: 'Meus treinos' })).getAllByRole('link')).toHaveLength(5); // 4 treinos + "+ Novo treino"
  });

  it('abrir de novo não duplica os treinos', async () => {
    const { banco } = await abrir();
    await screen.findByRole('heading', { level: 2, name: 'Upper A' });
    render(<App usar={(acao) => acao(banco)} agora={() => SEGUNDA} />);
    await waitFor(async () => {
      expect(await listarAtivos(banco, 'treino')).toHaveLength(4);
    });
  });

  it('a barra de abas tem Início, Treino e Ajustes e marca a tela atual', async () => {
    const { usuario } = await abrir();
    const abas = within(await screen.findByRole('navigation', { name: 'Principal' }));
    expect(abas.getAllByRole('link').map((a) => a.textContent)).toEqual(['Início', 'Treino', 'Ajustes']);
    expect(abas.getByRole('link', { name: 'Início' })).toHaveAttribute('aria-current', 'page');
    await usuario.click(abas.getByRole('link', { name: 'Ajustes' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Ajustes' })).toBeInTheDocument();
    expect(abas.getByRole('link', { name: 'Ajustes' })).toHaveAttribute('aria-current', 'page');
    expect(abas.getByRole('link', { name: 'Início' })).not.toHaveAttribute('aria-current');
  });

  it('a aba Treino leva ao treino de hoje', async () => {
    const { usuario } = await abrir();
    const abas = within(await screen.findByRole('navigation', { name: 'Principal' }));
    await waitFor(() => {
      expect(abas.getByRole('link', { name: 'Treino' })).toHaveAttribute('href', `#/treino/${UPPER_A}`);
    });
    await usuario.click(abas.getByRole('link', { name: 'Treino' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Upper A' })).toBeInTheDocument();
    expect(abas.getByRole('link', { name: 'Treino' })).toHaveAttribute('aria-current', 'page');
  });

  it('Ajustes traz o código-fonte (AGPL) com link seguro', async () => {
    await abrir('/ajustes');
    const link = await screen.findByRole('link', { name: 'Código aberto (AGPL)' });
    expect(link).toHaveAttribute('href', 'https://github.com/jairbjradv/forja');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('o nome openGym só aparece nos créditos de Sobre', async () => {
    await abrir();
    await screen.findByRole('heading', { level: 2, name: 'Upper A' });
    expect(document.body).not.toHaveTextContent(/openGym/i);
  });

  it('caminho desconhecido mostra "não encontrado", sem barra de abas', async () => {
    await abrir('/nada/por/aqui');
    expect(await screen.findByRole('heading', { level: 1, name: 'Não encontrado' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Principal' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir para o início' })).toBeInTheDocument();
  });

  it.each([
    [`/treino/${UPPER_A}/finalizar`],
    [`/treino/${UPPER_A}/exercicio/qualquer`],
    [`/treino/${UPPER_A}/exercicio/qualquer/editar`],
    [`/treino/${UPPER_A}/adicionar`],
    [`/treino/${UPPER_A}/novo`],
    ['/exercicio/qualquer/editar'],
  ])('a rota %s carrega sob demanda e mostra uma tela', async (caminho) => {
    await abrir(caminho);
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Principal' })).not.toBeInTheDocument();
  });

  it.each([
    ['#/volume', 'Volume semanal'],
    ['#/musculos', 'Músculos'],
    ['#/prioridade', 'Prioridade'],
  ])('a rota %s abre com as abas e sem estilo inline', async (caminho, titulo) => {
    await abrir(caminho.slice(1));
    expect(await screen.findByRole('heading', { level: 1, name: titulo })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Principal' })).toBeInTheDocument();
    expect(document.querySelectorAll('[style]')).toHaveLength(0);
  });

  it('não usa estilo inline em nenhuma das telas principais (CSP)', async () => {
    const { usuario } = await abrir();
    await screen.findByRole('heading', { level: 2, name: 'Upper A' });
    expect(document.querySelectorAll('[style]')).toHaveLength(0);
    await usuario.click(screen.getByRole('link', { name: 'Ajustes' }));
    await screen.findByRole('heading', { level: 1, name: 'Ajustes' });
    expect(document.querySelectorAll('[style]')).toHaveLength(0);
  });

  it('se o banco não abre, explica e deixa tentar de novo', async () => {
    const banco = await bancoJaUsado();
    let falhar = true;
    window.location.hash = '';
    render(
      <App
        usar={(acao) => (falhar ? Promise.reject(new Error('sem banco')) : acao(banco))}
        agora={() => SEGUNDA}
      />,
    );
    const usuario = userEvent.setup();
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível abrir os dados do app');
    expect(screen.queryByRole('navigation', { name: 'Principal' })).not.toBeInTheDocument();
    falhar = false;
    await usuario.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByRole('heading', { level: 2, name: 'Upper A' })).toBeInTheDocument();
  });

  it('não mostra aviso de atualização sem nova versão', async () => {
    await abrir();
    await screen.findByRole('heading', { level: 2, name: 'Upper A' });
    expect(screen.queryByRole('button', { name: 'Atualizar' })).not.toBeInTheDocument();
  });
});
