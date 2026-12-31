// Arquivo separado: aqui o arquivo da tela de fim de treino "não carrega" (como um chunk lazy sem rede).
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { App } from './App';
import { idTreinoSemente } from './semente/treinos';
import { bancoDeTeste } from './test/dados';
import { SEGUNDA } from './test/ui';

vi.mock('virtual:pwa-register/react', () => ({ useRegisterSW: vi.fn() }));
vi.mock('./telas/finalizar/TelaFinalizar', () => {
  throw new Error('Failed to fetch dynamically imported module');
});

describe('App com uma tela que não carrega', () => {
  beforeEach(() => {
    vi.mocked(useRegisterSW).mockReturnValue({
      needRefresh: [false, vi.fn()],
      offlineReady: [false, vi.fn()],
      updateServiceWorker: vi.fn(() => Promise.resolve()),
    });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  it('mostra o erro, e as abas e o link para o início tiram o app da tela de erro', async () => {
    const banco = await bancoDeTeste(SEGUNDA);
    window.location.hash = `#/treino/${idTreinoSemente(0)}/finalizar`;
    render(<App usar={(acao) => acao(banco)} agora={() => SEGUNDA} />);
    const usuario = userEvent.setup();

    expect(await screen.findByRole('alert')).toHaveTextContent('Algo deu errado');
    await usuario.click(screen.getByRole('link', { name: 'Ir para o início' }));
    expect(await screen.findByRole('heading', { level: 2, name: 'Upper A' })).toBeInTheDocument();
    expect(screen.queryByText('Algo deu errado')).not.toBeInTheDocument();
    // E a barra de abas voltou junto com a tela principal.
    await usuario.click(screen.getByRole('link', { name: 'Ajustes' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Ajustes' })).toBeInTheDocument();
  });
});
