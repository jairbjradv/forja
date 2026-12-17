import type { ButtonHTMLAttributes } from 'react';

export type VarianteBotao = 'primario' | 'secundario' | 'claro' | 'escuro' | 'perigo' | 'texto' | 'texto-perigo';

interface Props extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className'> {
  readonly variante?: VarianteBotao;
  /** Ocupa a largura toda. */
  readonly bloco?: boolean;
}

/**
 * Botão (alvo de toque de 44 px). Para um LINK com a aparência de botão use
 * `<Link para="..." className="botao botao--primario">`.
 */
export function Botao({ variante = 'secundario', bloco = false, type = 'button', ...resto }: Props) {
  const classes = `botao botao--${variante}${bloco ? ' botao--bloco' : ''}`;
  return <button type={type} className={classes} {...resto} />;
}
