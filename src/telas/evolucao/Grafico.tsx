import { formatarData, formatarNumero } from './contas';
import { AREA, montarGrafico } from './escala';

export interface PontoDoGrafico {
  readonly chave: string;
  /** AAAA-MM-DD, para os rótulos. */
  readonly data: string;
  /** Epoch em ms: posição no eixo do tempo. */
  readonly instante: number;
  readonly valor: number;
}

/** Acima disto os marcadores se atropelam: fica só a linha (e o último ponto). */
const MAX_MARCADORES = 60;

interface Props {
  /** O que o gráfico mostra, ex.: "Carga máxima". */
  readonly titulo: string;
  readonly unidade: string;
  /** Do mais antigo ao mais novo. */
  readonly pontos: readonly PontoDoGrafico[];
  /** Valores inteiros (repetições): eixo sem casa decimal. */
  readonly inteiro?: boolean;
}

/**
 * Gráfico de linha em SVG (só atributos e classes: a CSP não deixa `style`).
 * Para o leitor de tela é uma imagem com resumo; os números um a um estão na
 * tabela que acompanha o gráfico em cada tela.
 */
export function Grafico({ titulo, unidade, pontos, inteiro = false }: Props) {
  const grafico = montarGrafico(pontos, inteiro);
  const primeiro = pontos[0];
  const ultimo = pontos.at(-1);
  if (grafico === null || primeiro === undefined || ultimo === undefined) return null;

  const texto = (valor: number): string => `${formatarNumero(valor)} ${unidade}`;
  const resumo =
    pontos.length === 1
      ? `${titulo}: 1 registro, ${texto(ultimo.valor)} em ${formatarData(ultimo.data)}.`
      : `${titulo}: ${String(pontos.length)} registros, de ${texto(primeiro.valor)} em ${formatarData(primeiro.data)} a ${texto(ultimo.valor)} em ${formatarData(ultimo.data)}.`;
  const fim = grafico.pontos.at(-1);
  const umaData = primeiro.data === ultimo.data;

  return (
    <svg className="evo-grafico" viewBox={`0 0 ${String(AREA.largura)} ${String(AREA.altura)}`} role="img" aria-label={resumo}>
      {grafico.marcas.map((marca) => (
        <g key={marca.valor}>
          <line className="evo-grafico__grade" x1={AREA.esquerda} x2={AREA.direita} y1={marca.y} y2={marca.y} />
          <text className="evo-grafico__eixo" x={AREA.esquerda - 8} y={marca.y + 4} textAnchor="end">
            {formatarNumero(marca.valor)}
          </text>
        </g>
      ))}
      {umaData ? (
        <text className="evo-grafico__eixo" x={(AREA.esquerda + AREA.direita) / 2} y={AREA.altura - 8} textAnchor="middle">
          {formatarData(ultimo.data)}
        </text>
      ) : (
        <>
          <text className="evo-grafico__eixo" x={AREA.esquerda} y={AREA.altura - 8}>
            {formatarData(primeiro.data)}
          </text>
          <text className="evo-grafico__eixo" x={AREA.direita} y={AREA.altura - 8} textAnchor="end">
            {formatarData(ultimo.data)}
          </text>
        </>
      )}
      <polyline className="evo-grafico__linha" points={grafico.pontos.map((p) => `${String(p.x)},${String(p.y)}`).join(' ')} />
      {grafico.pontos.map((posicao, i) => {
        const ponto = pontos[i];
        if (ponto === undefined || (pontos.length > MAX_MARCADORES && i !== pontos.length - 1)) return null;
        return (
          <g key={ponto.chave}>
            <title>{`${formatarData(ponto.data)}: ${texto(ponto.valor)}`}</title>
            <circle className="evo-grafico__alvo" cx={posicao.x} cy={posicao.y} r={10} />
            <circle className="evo-grafico__ponto" cx={posicao.x} cy={posicao.y} r={4} />
          </g>
        );
      })}
      {fim !== undefined && (
        <text
          className="evo-grafico__valor"
          x={fim.x}
          y={Math.max(fim.y - 9, 10)}
          textAnchor={fim.x > AREA.direita - 20 ? 'end' : 'middle'}
        >
          {texto(ultimo.valor)}
        </text>
      )}
    </svg>
  );
}
