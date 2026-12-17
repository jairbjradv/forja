import { useId, type ReactNode } from 'react';
import './OpcoesRadio.css';

export interface Opcao<V extends string | number> {
  readonly valor: V;
  readonly rotulo: string;
}

interface Props<V extends string | number> {
  /** Texto do grupo (a pergunta). */
  readonly legenda: ReactNode;
  readonly opcoes: readonly Opcao<V>[];
  /** null = nada escolhido. */
  readonly valor: V | null;
  readonly onChange: (valor: V) => void;
  /** Linha de ajuda sob a legenda (ex.: "1 = muito baixa"). */
  readonly dica?: string;
}

/**
 * Grupo de opções lado a lado (botões de rádio estilizados): a seleção não depende
 * só de cor (o escolhido ganha borda grossa e o texto em negrito), e o teclado
 * e os leitores de tela veem um grupo de rádio de verdade.
 */
export function OpcoesRadio<V extends string | number>({ legenda, opcoes, valor, onChange, dica }: Props<V>) {
  const nome = useId();
  return (
    <fieldset className="grupo-radio">
      <legend className="grupo-radio__legenda">{legenda}</legend>
      {dica !== undefined && <p className="grupo-radio__dica">{dica}</p>}
      <div className="grupo-radio__lista">
        {opcoes.map((opcao) => (
          <label key={String(opcao.valor)} className="grupo-radio__opcao">
            <input
              type="radio"
              name={nome}
              className="grupo-radio__entrada"
              checked={valor === opcao.valor}
              onChange={() => {
                onChange(opcao.valor);
              }}
            />
            <span className="grupo-radio__texto">{opcao.rotulo}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
