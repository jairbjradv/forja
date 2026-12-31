import { CabecalhoTela, Carregando, Link, MensagemStatus, segmento, useLeitura } from '../../ui';
import { AbasEvolucao } from './AbasEvolucao';
import { formatarData, formatarNumero, textoRepeticoes } from './contas';
import { lerEvolucao } from './dados';

/** Evolução · Cargas: os exercícios já feitos, o mais recente primeiro. */
export function TelaCargas() {
  const leitura = useLeitura('evolucao', lerEvolucao);
  return (
    <>
      <CabecalhoTela titulo="Cargas" sobretitulo="Evolução" voltarPara="/" voltarRotulo="Início" />
      <AbasEvolucao />
      {leitura.estado === 'carregando' && <Carregando />}
      {leitura.estado === 'erro' && <MensagemStatus erro mensagem={leitura.mensagem} />}
      {leitura.estado === 'pronto' &&
        (leitura.dados.length === 0 ? (
          <p className="texto-suave">Registre séries válidas nos treinos para ver a evolução de cada exercício.</p>
        ) : (
          <ul className="lista-cartoes">
            {leitura.dados.map(({ exercicio, treinos, semCarga, recordeCarga }) => (
              <li key={exercicio.id}>
                <Link para={`/evolucao/exercicio/${segmento(exercicio.id)}`} className="item-treino">
                  <span className="item-treino__texto">
                    <span className="item-treino__nome">
                      {exercicio.nome}
                      {exercicio.excluido && ' (excluído)'}
                    </span>
                    <span className="item-treino__detalhe">
                      Recorde{' '}
                      {semCarga
                        ? textoRepeticoes(recordeCarga.repsNaCargaMaxima)
                        : `${formatarNumero(recordeCarga.cargaMaxima)} kg`}{' '}
                      · último em {formatarData(treinos.at(-1)?.data ?? '')}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ))}
    </>
  );
}
