interface Props {
  readonly mensagem: string;
  /** Erro: anunciado com urgência (role="alert"). Senão, status educado (role="status"). */
  readonly erro?: boolean;
}

/**
 * Regiões aria-live sempre presentes no DOM (é o que faz o leitor de tela
 * anunciar a mudança de texto). Troque `mensagem` para anunciar; '' limpa.
 */
export function MensagemStatus({ mensagem, erro = false }: Props) {
  return (
    <div className="mensagem">
      <p role="status" className="mensagem__texto">
        {erro ? '' : mensagem}
      </p>
      <p role="alert" className="mensagem__texto mensagem__texto--erro">
        {erro ? mensagem : ''}
      </p>
    </div>
  );
}
