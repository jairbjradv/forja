import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { AvisoAtualizacao } from './AvisoAtualizacao';

vi.mock('virtual:pwa-register/react', () => ({ useRegisterSW: vi.fn() }));

function simular(precisaAtualizar: boolean) {
  const setPrecisaAtualizar = vi.fn();
  const updateServiceWorker = vi.fn(() => Promise.resolve());
  vi.mocked(useRegisterSW).mockReturnValue({
    needRefresh: [precisaAtualizar, setPrecisaAtualizar],
    offlineReady: [false, vi.fn()],
    updateServiceWorker,
  });
  return { setPrecisaAtualizar, updateServiceWorker };
}

describe('AvisoAtualizacao', () => {
  it('fica vazio, mas presente como região de status, sem nova versão', () => {
    simular(false);
    render(<AvisoAtualizacao />);
    const status = screen.getByRole('status');
    expect(status).toBeEmptyDOMElement();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('anuncia só o texto na região de status, com os botões fora dela', () => {
    simular(true);
    render(<AvisoAtualizacao />);
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent(/^Nova versão disponível$/);
    expect(status).not.toHaveAttribute('aria-live');
    for (const botao of screen.getAllByRole('button')) {
      expect(status).not.toContainElement(botao);
    }
  });

  it('só atualiza quando a pessoa toca em "Atualizar"', async () => {
    const { updateServiceWorker } = simular(true);
    render(<AvisoAtualizacao />);
    expect(updateServiceWorker).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Atualizar' }));
    expect(updateServiceWorker).toHaveBeenCalledExactlyOnceWith(true);
  });

  it('"Agora não" esconde o aviso sem atualizar', async () => {
    const { setPrecisaAtualizar, updateServiceWorker } = simular(true);
    render(<AvisoAtualizacao />);

    await userEvent.click(screen.getByRole('button', { name: 'Agora não' }));
    expect(setPrecisaAtualizar).toHaveBeenCalledExactlyOnceWith(false);
    expect(updateServiceWorker).not.toHaveBeenCalled();
  });
});
