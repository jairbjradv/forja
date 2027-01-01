import { arquivosDoDesenho } from '../catalogo/desenhos';

interface DesenhoProps {
  readonly catalogoId: string | null;
  /** Classe da miniatura: mostra só a posição final. Sem ela, aparecem todas. */
  readonly miniatura?: string;
  /** Nome para o leitor de tela; vazio (padrão) quando o nome do exercício já está ao lado. */
  readonly nome?: string;
}

function Posicao({ arquivo, classe, alt }: { readonly arquivo: string; readonly classe: string; readonly alt: string }) {
  return (
    <img
      className={classe}
      src={`${import.meta.env.BASE_URL}${arquivo}`}
      alt={alt}
      width={200}
      height={200}
      loading="lazy"
      decoding="async"
    />
  );
}

/** Desenho do exercício, do próprio app (no pré-cache: vale offline). Sem desenho, nada. */
export function Desenho({ catalogoId, miniatura, nome = '' }: DesenhoProps) {
  const arquivos = arquivosDoDesenho(catalogoId);
  if (arquivos === null) return null;
  if (miniatura !== undefined) {
    return arquivos.slice(-1).map((arquivo) => <Posicao key={arquivo} arquivo={arquivo} classe={miniatura} alt="" />);
  }
  const rotulos = arquivos.length === 1 ? ['posição mantida'] : ['posição inicial', 'posição final'];
  return (
    <span className="desenho">
      {arquivos.map((arquivo, i) => (
        <Posicao key={arquivo} arquivo={arquivo} classe="desenho__posicao" alt={nome && `${nome}: ${rotulos[i] ?? ''}`} />
      ))}
    </span>
  );
}
