import { Component, type ErrorInfo, type ReactNode } from "react";
import { Link } from "./Link";

interface Props {
  readonly children: ReactNode;
  /** Recarrega o app (injetável nos testes; padrão: `window.location.reload()`). */
  readonly recarregar?: () => void;
}

interface Estado {
  readonly falhou: boolean;
}

/**
 * Pega erros ao carregar ou desenhar uma tela (ex.: arquivo da tela indisponível
 * sem internet) e mostra uma mensagem em vez de uma tela em branco.
 */
export class LimiteErro extends Component<Props, Estado> {
  override state: Estado = { falhou: false };

  static getDerivedStateFromError(): Estado {
    return { falhou: true };
  }

  override componentDidCatch(erro: Error, info: ErrorInfo): void {
    console.error("Erro na tela", erro, info.componentStack);
  }

  override render(): ReactNode {
    if (!this.state.falhou) return this.props.children;
    return (
      <div className="tela-erro" role="alert">
        <h1 className="cabecalho__titulo">Algo deu errado</h1>
        <p>
          Não foi possível abrir esta tela. Recarregue o app ou volte ao início;
          seus dados continuam salvos.
        </p>
        <button
          type="button"
          className="botao botao--primario"
          onClick={() => {
            (
              this.props.recarregar ??
              (() => {
                window.location.reload();
              })
            )();
          }}
        >
          Recarregar
        </button>
        <Link para="/" className="botao botao--secundario">
          Ir para o início
        </Link>
      </div>
    );
  }
}
