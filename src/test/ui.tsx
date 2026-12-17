// Ajudantes dos testes de interface: banco em memória + provedor de dados.
import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import type { UsarBanco } from '../dados/banco';
import { ProvedorDados } from '../ui/ProvedorDados';
import { bancoDeTeste } from './dados';

/** Segunda-feira, 12:00 em São Paulo (15:00 UTC). */
export const SEGUNDA = new Date('2026-12-14T15:00:00.000Z');
/** Sábado, 09:00 em São Paulo: dia de descanso na semente. */
export const SABADO = new Date('2026-12-12T12:00:00.000Z');

interface Opcoes {
  readonly banco?: IDBDatabase;
  readonly agora?: Date;
  /** Caminho do hash antes de desenhar (ex.: "/ajustes"). */
  readonly caminho?: string;
}

/** Desenha `elemento` dentro do ProvedorDados com um banco novo (ou o dado). */
export async function renderizar(elemento: ReactNode, { banco, agora = SEGUNDA, caminho }: Opcoes = {}) {
  const db = banco ?? (await bancoDeTeste(agora));
  const usar: UsarBanco = (acao) => acao(db);
  window.location.hash = caminho === undefined ? '' : `#${caminho}`;
  const resultado = render(
    <ProvedorDados usar={usar} agora={() => agora}>
      {elemento}
    </ProvedorDados>,
  );
  return { ...resultado, banco: db, usar };
}
