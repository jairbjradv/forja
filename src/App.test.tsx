import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { App } from './App';

vi.mock('virtual:pwa-register/react', () => ({ useRegisterSW: vi.fn() }));

describe('App (tela provisória)', () => {
  beforeEach(() => {
    vi.mocked(useRegisterSW).mockReturnValue({
      needRefresh: [false, vi.fn()],
      offlineReady: [false, vi.fn()],
      updateServiceWorker: vi.fn(() => Promise.resolve()),
    });
  });

  it('mostra o nome, o lema e o aviso de construção', () => {
    render(<App />);
    expect(screen.getByRole('heading', { level: 1, name: 'Forja' })).toBeInTheDocument();
    expect(screen.getByText('cada série conta')).toBeInTheDocument();
    expect(screen.getByText(/em construção/i)).toBeInTheDocument();
  });

  it('tem marcos acessíveis de conteúdo principal e rodapé', () => {
    render(<App />);
    expect(screen.getByRole('main')).toBeInTheDocument();
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();
  });

  it('linka o código-fonte (AGPL) de forma segura', () => {
    render(<App />);
    const link = screen.getByRole('link', { name: 'Código-fonte' });
    expect(link).toHaveAttribute('href', 'https://github.com/jairbjradv/forja');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('não mostra aviso de atualização sem nova versão', () => {
    render(<App />);
    expect(screen.queryByRole('button', { name: 'Atualizar' })).not.toBeInTheDocument();
  });
});
