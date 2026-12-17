import { CabecalhoTela } from './CabecalhoTela';
import { Link } from './Link';

/** Tela de rota desconhecida (e de registro que não existe). */
export function NaoEncontrado({ mensagem = 'Esta tela não existe.' }: { readonly mensagem?: string }) {
  return (
    <>
      <CabecalhoTela titulo="Não encontrado" subtitulo={mensagem} />
      <Link para="/" className="botao botao--primario">
        Ir para o início
      </Link>
    </>
  );
}
