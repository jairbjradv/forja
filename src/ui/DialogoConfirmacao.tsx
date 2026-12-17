import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { Botao } from './Botao';

interface Props {
  readonly titulo: string;
  readonly children?: ReactNode;
  readonly rotuloConfirmar: string;
  readonly rotuloCancelar?: string;
  /** Ação destrutiva: o botão de confirmar fica vermelho. */
  readonly perigo?: boolean;
  readonly ocupado?: boolean;
  readonly onConfirmar: () => void;
  readonly onCancelar: () => void;
}

const FOCAVEIS = 'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled)';

/**
 * Diálogo de confirmação acessível (role="dialog", aria-modal). Renderize
 * quando for preciso: `{pedindo && <DialogoConfirmacao ... />}`.
 *
 * - ao abrir, o foco vai para "Cancelar" (o lado seguro) e fica preso no diálogo;
 * - Esc cancela; ao fechar, o foco volta a quem estava focado antes.
 */
export function DialogoConfirmacao({
  titulo,
  children,
  rotuloConfirmar,
  rotuloCancelar = 'Cancelar',
  perigo = false,
  ocupado = false,
  onConfirmar,
  onCancelar,
}: Props) {
  const idTitulo = useId();
  const idDescricao = useId();
  const caixa = useRef<HTMLDivElement>(null);
  const cancelar = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const anterior = document.activeElement;
    cancelar.current?.focus();
    return () => {
      if (anterior instanceof HTMLElement && anterior.isConnected) anterior.focus();
    };
  }, []);

  function aoTeclar(evento: KeyboardEvent<HTMLDivElement>): void {
    if (evento.key === 'Escape') {
      evento.stopPropagation();
      onCancelar();
      return;
    }
    if (evento.key !== 'Tab' || caixa.current === null) return;
    const itens = [...caixa.current.querySelectorAll<HTMLElement>(FOCAVEIS)];
    const primeiro = itens[0];
    const ultimo = itens[itens.length - 1];
    if (primeiro === undefined || ultimo === undefined) return;
    if (evento.shiftKey && document.activeElement === primeiro) {
      evento.preventDefault();
      ultimo.focus();
    } else if (!evento.shiftKey && document.activeElement === ultimo) {
      evento.preventDefault();
      primeiro.focus();
    }
  }

  return (
    <div className="dialogo__fundo">
      {/* A tecla Esc e o Tab são tratados no diálogo; o próprio diálogo não é um controle. */}
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- teclado do diálogo modal */}
      <div
        ref={caixa}
        role="dialog"
        aria-modal="true"
        aria-labelledby={idTitulo}
        aria-describedby={children === undefined ? undefined : idDescricao}
        className="dialogo"
        onKeyDown={aoTeclar}
      >
        <h2 id={idTitulo} className="dialogo__titulo">
          {titulo}
        </h2>
        {children !== undefined && (
          <div id={idDescricao} className="dialogo__texto">
            {children}
          </div>
        )}
        <div className="dialogo__acoes">
          <button ref={cancelar} type="button" className="botao botao--secundario" onClick={onCancelar} disabled={ocupado}>
            {rotuloCancelar}
          </button>
          <Botao variante={perigo ? 'perigo' : 'primario'} onClick={onConfirmar} disabled={ocupado}>
            {rotuloConfirmar}
          </Botao>
        </div>
      </div>
    </div>
  );
}
