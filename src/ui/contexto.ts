import { createContext } from 'react';
import { comBanco, type UsarBanco } from '../dados/banco';

export interface ValorContextoDados {
  /** Como usar o banco (os testes injetam um banco fake). */
  readonly usar: UsarBanco;
  /** Relógio injetável: sempre use isto em vez de `new Date()` nas telas. */
  readonly agora: () => Date;
}

export const ContextoDados = createContext<ValorContextoDados>({
  usar: comBanco,
  agora: () => new Date(),
});
