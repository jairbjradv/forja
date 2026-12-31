import type { Ref } from 'react';
import type { Serie } from '../../dados/tipos';
import { Botao } from '../../ui';
import { NOME_TIPO, ROTULO_TIPO, descreverSerie, textoRir } from './dados';

interface Props {
  readonly series: readonly Serie[];
  readonly titulo: string;
  readonly idTitulo: string;
  readonly tituloRef: Ref<HTMLHeadingElement>;
  readonly onCorrigir: (serie: Serie) => void;
  readonly onExcluir: (serie: Serie) => void;
  /** Séries a destacar como principal do músculo. */
  readonly principais: ReadonlySet<string>;
}

/** As séries de hoje deste exercício, com o selo do tipo e o RIR das válidas. */
export function ListaSeries({ series, titulo, idTitulo, tituloRef, onCorrigir, onExcluir, principais }: Props) {
  return (
    <section aria-labelledby={idTitulo}>
      <h2 id={idTitulo} ref={tituloRef} tabIndex={-1} className="secao__titulo">
        {titulo}
      </h2>
      {series.length === 0 ? (
        <p className="texto-suave">Nenhuma série hoje ainda.</p>
      ) : (
        <ol className="series">
          {series.map((serie, indice) => {
            const nome = `série ${String(indice + 1)}, ${NOME_TIPO[serie.tipo]}, ${descreverSerie(serie)}`;
            return (
              <li key={serie.id} className="series__item">
                <span className={`selo selo--${serie.tipo}`}>{ROTULO_TIPO[serie.tipo]}</span>
                <span className="series__carga">{descreverSerie(serie)}</span>
                <span className="series__detalhe">
                  {serie.tipo === 'valida' ? (serie.rir === null ? 'sem RIR' : textoRir(serie.rir)) : 'não conta'}
                  {principais.has(serie.id) && <strong> · série principal</strong>}
                </span>
                <span className="series__acoes">
                  <Botao
                    variante="secundario"
                    aria-label={`Corrigir ${nome}`}
                    onClick={() => {
                      onCorrigir(serie);
                    }}
                  >
                    Corrigir
                  </Botao>
                  <Botao
                    variante="texto-perigo"
                    aria-label={`Excluir ${nome}`}
                    onClick={() => {
                      onExcluir(serie);
                    }}
                  >
                    Excluir
                  </Botao>
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
