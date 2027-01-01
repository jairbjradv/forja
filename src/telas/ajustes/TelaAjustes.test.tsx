import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { version } from '../../../package.json';
import { lerDescansoS } from '../../dados/estadoLocal';
import { atualizarConfig, lerConfig } from '../../dados/repositorio';
import { iniciarSessao } from '../../sessao/sessao';
import { idTreinoSemente, semearTreinos } from '../../semente/treinos';
import { bancoDeTeste } from '../../test/dados';
import { SEGUNDA, renderizar } from '../../test/ui';
import { ProvedorDados, avisarMudanca } from '../../ui';
import { AvisoLicencas } from './AvisoLicencas';
import { Sobre, URL_CODIGO_FONTE } from './Sobre';
import { versaoCurta } from './versao';
import { TelaAjustes } from './TelaAjustes';

describe('TelaAjustes', () => {
  it('mostra o título, os dados do aparelho e a seção de backup', async () => {
    const banco = await bancoDeTeste(SEGUNDA);
    await semearTreinos(banco, SEGUNDA);
    await iniciarSessao(
      banco,
      { treinoId: idTreinoSemente(0), energia: null, reduzir_5: false, pulou_checkin: true },
      SEGUNDA,
    );
    await renderizar(<TelaAjustes />, { banco });
    expect(screen.getByRole('heading', { level: 1, name: 'Ajustes' })).toHaveFocus();
    const dados = within(await screen.findByRole('region', { name: 'Dados salvos neste celular' }));
    expect(dados.getByText('Sessões').nextSibling).toHaveTextContent('1');
    expect(dados.getByText('Séries registradas').nextSibling).toHaveTextContent('0');
    expect(dados.getByText('Último backup').nextSibling).toHaveTextContent('nunca · atrasado');
    expect(screen.getByRole('region', { name: /Backup/ })).toBeInTheDocument();
  });

  it('avisa no topo que nunca houve backup', async () => {
    const banco = await bancoDeTeste(SEGUNDA);
    await renderizar(<TelaAjustes />, { banco });
    const aviso = await screen.findByRole('region', { name: 'Lembrete de backup' });
    expect(within(aviso).getByText(/ainda não fez backup/)).toBeInTheDocument();
  });

  it('avisa quando o backup passou do prazo e o aviso some depois de um backup recente', async () => {
    const banco = await bancoDeTeste(SEGUNDA);
    const velho = new Date(SEGUNDA.getTime() - 15 * 86_400_000).toISOString();
    await atualizarConfig(banco, { ultimo_backup_em: velho }, SEGUNDA);
    await renderizar(<TelaAjustes />, { banco });
    expect(await screen.findByText(/Faz 15 dias sem backup/)).toBeInTheDocument();
    await atualizarConfig(banco, { ultimo_backup_em: SEGUNDA.toISOString() }, SEGUNDA);
    act(() => {
      avisarMudanca();
    });
    await waitFor(() => {
      expect(screen.queryByRole('region', { name: 'Lembrete de backup' })).not.toBeInTheDocument();
    });
  });

  it('mostra a data e a idade do último backup', async () => {
    const banco = await bancoDeTeste(SEGUNDA);
    const ontem = new Date(SEGUNDA.getTime() - 86_400_000).toISOString();
    await atualizarConfig(banco, { ultimo_backup_em: ontem }, SEGUNDA);
    await renderizar(<TelaAjustes />, { banco });
    const dados = within(await screen.findByRole('region', { name: 'Dados salvos neste celular' }));
    expect(dados.getByText('Último backup').nextSibling).toHaveTextContent('13/12/2026 (há 1 dia)');
    expect(dados.getByText('Último backup').nextSibling).not.toHaveTextContent('atrasado');
  });

  it('salva lembrete e tempo de descanso de uma vez, só depois de mudar algo', async () => {
    const usuario = userEvent.setup();
    const banco = await bancoDeTeste(SEGUNDA);
    await renderizar(<TelaAjustes />, { banco });
    const salvar = await screen.findByRole('button', { name: 'Salvar preferências' });
    expect(salvar).toBeDisabled();
    const descanso = screen.getByRole('textbox', { name: /Descanso entre séries/ });
    expect(descanso).toHaveValue('90');
    await usuario.click(screen.getByRole('button', { name: 'Aumentar Descanso entre séries' }));
    expect(descanso).toHaveValue('105');
    await usuario.click(screen.getByRole('button', { name: 'Diminuir Lembrar do backup a cada' }));
    expect(salvar).toBeEnabled();
    await usuario.click(salvar);
    expect(await screen.findByText('Preferências salvas.')).toBeInTheDocument();
    expect(await lerDescansoS(banco)).toBe(105);
    const { lembrete_dias } = await lerConfig(banco);
    expect(lembrete_dias).toBe(6);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Salvar preferências' })).toBeDisabled();
    });
  });

  it('os limites do descanso (15 a 600 s) são respeitados', async () => {
    const usuario = userEvent.setup();
    const banco = await bancoDeTeste(SEGUNDA);
    await renderizar(<TelaAjustes />, { banco });
    const descanso = await screen.findByRole('textbox', { name: /Descanso entre séries/ });
    await usuario.clear(descanso);
    await usuario.type(descanso, '10');
    // 10 s está abaixo do mínimo: o valor não muda e some ao sair do campo.
    await usuario.tab();
    expect(descanso).toHaveValue('90');
    await usuario.clear(descanso);
    await usuario.type(descanso, '15');
    expect(screen.getByRole('button', { name: 'Diminuir Descanso entre séries' })).toHaveAttribute('aria-disabled', 'true');
    await usuario.clear(descanso);
    await usuario.type(descanso, '600');
    expect(screen.getByRole('button', { name: 'Aumentar Descanso entre séries' })).toHaveAttribute('aria-disabled', 'true');
  });

  it('mostra o erro quando salvar falha', async () => {
    const usuario = userEvent.setup();
    const banco = await bancoDeTeste(SEGUNDA);
    await renderizar(<TelaAjustes />, { banco });
    await usuario.click(await screen.findByRole('button', { name: 'Aumentar Descanso entre séries' }));
    banco.close();
    await usuario.click(screen.getByRole('button', { name: 'Salvar preferências' }));
    expect(await screen.findByRole('alert', {}, { timeout: 3000 })).toHaveTextContent(/Não foi possível/);
  });

  it('erro de leitura aparece como alerta', async () => {
    render(
      <ProvedorDados usar={() => Promise.reject(new Error('x'))}>
        <TelaAjustes />
      </ProvedorDados>,
    );
    const alertas = await screen.findAllByRole('alert');
    expect(alertas.some((a) => a.textContent.includes('Não foi possível ler'))).toBe(true);
  });
});

describe('Sobre', () => {
  it('traz autoria, ano e versão curta, e o link AGPL do código-fonte seguro', () => {
    render(<Sobre />);
    expect(screen.getByText(`Desenvolvido por Jairbjr · © 2026 · ${versaoCurta(version)}`)).toBeInTheDocument();
    const link = screen.getByRole('link', { name: 'Código aberto (AGPL)' });
    expect(link).toHaveAttribute('href', URL_CODIGO_FONTE);
    expect(URL_CODIGO_FONTE).toBe('https://github.com/jairbjradv/forja');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(link).toHaveAttribute('target', '_blank');
  });

  it('versaoCurta mostra só maior.menor', () => {
    expect(versaoCurta('1.0.0')).toBe('v1.0');
    expect(versaoCurta('2.13.7')).toBe('v2.13');
  });

  it('credita as ilustrações à vista, com a fonte, a licença e a modificação', () => {
    render(<Sobre />);
    const fonte = screen.getByRole('link', { name: 'Everkinetic' });
    expect(fonte).toHaveAttribute('href', 'https://github.com/everkinetic/data');
    expect(fonte).toHaveAttribute('rel', 'noopener noreferrer');
    expect(screen.getByRole('link', { name: 'CC BY-SA 4.0' })).toHaveAttribute(
      'href',
      'https://creativecommons.org/licenses/by-sa/4.0/',
    );
    expect(fonte.closest('p')).toHaveTextContent(
      'Ilustrações: Everkinetic, de Greg Priday, CC BY-SA 4.0 (imagens modificadas).',
    );
  });

  it('os créditos AGPL e MIT vêm do NOTICE.md e abrem pelo botão Créditos', async () => {
    const usuario = userEvent.setup();
    render(<Sobre />);
    const botao = screen.getByRole('button', { name: 'Créditos' });
    expect(botao).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('heading', { level: 3, name: 'openGym' })).toBeNull();
    await usuario.click(botao);
    expect(botao).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('heading', { level: 3, name: 'openGym' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Catálogo de exercícios e desenhos' })).toBeInTheDocument();
    expect(screen.getByText(/Duarte Santos/)).toBeInTheDocument();
    expect(screen.getByText(/MIT License/)).toBeInTheDocument();
    expect(screen.queryByText(/ExerciseDB|MuscleMap/)).toBeNull();
    const externo = screen.getByRole('link', { name: 'free-exercise-db' });
    expect(externo).toHaveAttribute('href', 'https://github.com/yuhonas/free-exercise-db');
    expect(externo).toHaveAttribute('rel', 'noopener noreferrer');
  });
});

describe('AvisoLicencas', () => {
  it('só vira link o que começa com https://; o resto fica como texto', () => {
    render(
      <AvisoLicencas
        texto={[
          'Veja [seguro](https://exemplo.org/a), [ruim](javascript:alert(1)), [arquivo](LICENSE),',
          '<https://exemplo.org/b>, **negrito** e `código`.',
        ].join('\n')}
      />,
    );
    expect(screen.getByRole('link', { name: 'seguro' })).toHaveAttribute('href', 'https://exemplo.org/a');
    expect(screen.getByRole('link', { name: 'https://exemplo.org/b' })).toBeInTheDocument();
    expect(screen.getAllByRole('link')).toHaveLength(2);
    expect(screen.getByText(/ruim/)).toBeInTheDocument();
    expect(screen.getByText('negrito').tagName).toBe('STRONG');
    expect(screen.getByText(/código/)).toBeInTheDocument();
    expect(document.querySelector('script')).toBeNull();
  });

  it('texto com marcas HTML aparece como texto, sem virar elemento', () => {
    render(<AvisoLicencas texto={'Olá <img src=x onerror=alert(1)> mundo'} />);
    expect(document.querySelector('img')).toBeNull();
    expect(screen.getByText(/<img src=x/)).toBeInTheDocument();
  });
});

