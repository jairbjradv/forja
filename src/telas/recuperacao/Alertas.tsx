import type { Alertas as DadosAlertas } from '../../regras/fadiga';
import { Cartao, ROTULO_MUSCULO } from '../../ui';
import { TEXTO_SEMANA_LEVE } from './textos';
import './recuperacao.css';

/** Sinais de atenção e a semana leve em andamento, em texto simples. */
export function Alertas({ alertas }: { readonly alertas: DadosAlertas }) {
  const { sem_progresso, so_cansaco, recuperacao, deload_em_andamento } = alertas;
  return (
    <>
      {deload_em_andamento && (
        <Cartao variante="aviso">
          <p className="recuperacao__texto">Semana leve em andamento: {TEXTO_SEMANA_LEVE}.</p>
        </Cartao>
      )}
      {(sem_progresso.length > 0 || so_cansaco || recuperacao) && (
        <Cartao variante="aviso">
          <h3 className="recuperacao__subtitulo">Sinais de atenção</h3>
          <ul className="recuperacao__sinais">
            {sem_progresso.length > 0 && (
              <li>Desempenho parado ou caindo: {sem_progresso.map((m) => ROTULO_MUSCULO[m]).join(', ')}.</li>
            )}
            {so_cansaco && <li>Você marcou o último treino como só cansaço.</li>}
            {recuperacao && <li>Dor nas articulações ou energia baixa se repetindo.</li>}
          </ul>
        </Cartao>
      )}
    </>
  );
}
