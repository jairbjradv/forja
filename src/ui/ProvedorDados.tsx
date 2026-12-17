import { useMemo, type ReactNode } from 'react';
import { comBanco, type UsarBanco } from '../dados/banco';
import { ContextoDados } from './contexto';

const RELOGIO_REAL = (): Date => new Date();

interface Props {
  readonly usar?: UsarBanco;
  readonly agora?: () => Date;
  readonly children: ReactNode;
}

/** Entrega `usar` (padrão `comBanco`) e `agora` (padrão relógio real) a toda a interface. */
export function ProvedorDados({ usar = comBanco, agora = RELOGIO_REAL, children }: Props) {
  const valor = useMemo(() => ({ usar, agora }), [usar, agora]);
  return <ContextoDados value={valor}>{children}</ContextoDados>;
}
