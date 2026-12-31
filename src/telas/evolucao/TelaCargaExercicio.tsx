import { useEffect, useRef, useState } from 'react';
import { CabecalhoTela, Carregando, Cartao, MensagemStatus, OpcoesRadio, useLeitura, type Opcao } from '../../ui';
import { formatarData, formatarNumero, textoRepeticoes, type EvolucaoDoExercicio } from './contas';
import { lerEvolucao } from './dados';
import { Grafico } from './Grafico';
import './evolucao.css';

type Medicao = 'carga' | 'volume';

const OPCOES: readonly Opcao<Medicao>[] = [
  { valor: 'carga', rotulo: 'Carga máxima' },
  { valor: 'volume', rotulo: 'Volume' },
];

/** Quantos treinos a tabela mostra antes de "Mostrar todos". */
const TREINOS_VISIVEIS = 20;

function Conteudo({ evolucao }: { readonly evolucao: EvolucaoDoExercicio }) {
  const [medicao, setMedicao] = useState<Medicao>('carga');
  const [todos, setTodos] = useState(false);
  const { treinos, semCarga, recordeCarga, recordeVolume } = evolucao;
  const primeiraRevelada = useRef<HTMLTableCellElement>(null);
  // O botão "Mostrar todos" some ao ser usado: o foco vai para a primeira linha que apareceu.
  useEffect(() => {
    if (todos) primeiraRevelada.current?.focus();
  }, [todos]);
  const recentes = [...treinos].reverse();
  const visiveis = todos ? recentes : recentes.slice(0, TREINOS_VISIVEIS);

  return (
    <>
      <Cartao>
        <dl className="dados-lista evo-recordes">
          {semCarga ? (
            <div className="dados-lista__linha">
              <dt>Recorde de repetições</dt>
              <dd>
                {textoRepeticoes(recordeCarga.repsNaCargaMaxima)} ({formatarData(recordeCarga.data)})
              </dd>
            </div>
          ) : (
            <>
              <div className="dados-lista__linha">
                <dt>Recorde de carga</dt>
                <dd>
                  {formatarNumero(recordeCarga.cargaMaxima)} kg × {recordeCarga.repsNaCargaMaxima} (
                  {formatarData(recordeCarga.data)})
                </dd>
              </div>
              <div className="dados-lista__linha">
                <dt>Recorde de volume</dt>
                <dd>
                  {formatarNumero(recordeVolume.volume)} kg ({formatarData(recordeVolume.data)})
                </dd>
              </div>
            </>
          )}
        </dl>
      </Cartao>
      <Cartao>
        {!semCarga && <OpcoesRadio legenda="Mostrar no gráfico" opcoes={OPCOES} valor={medicao} onChange={setMedicao} />}
        <Grafico
          titulo={
            semCarga ? 'Repetições máximas por treino' : medicao === 'carga' ? 'Carga máxima por treino' : 'Volume por treino'
          }
          unidade={semCarga ? 'reps' : 'kg'}
          inteiro={semCarga}
          pontos={treinos.map((t) => ({
            chave: t.sessaoId,
            data: t.data,
            instante: Date.parse(t.inicio),
            valor: semCarga ? t.repsNaCargaMaxima : medicao === 'carga' ? t.cargaMaxima : t.volume,
          }))}
        />
      </Cartao>
      <Cartao>
        <table className="evo-tabela">
          <caption>Treinos, do mais recente ao mais antigo (só séries válidas)</caption>
          <thead>
            <tr>
              <th scope="col">Data</th>
              {semCarga ? (
                <th scope="col">Repetições máximas</th>
              ) : (
                <>
                  <th scope="col">Carga máxima</th>
                  <th scope="col">Volume</th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {visiveis.map((t, i) => (
              <tr key={t.sessaoId}>
                <th scope="row" {...(i === TREINOS_VISIVEIS ? { ref: primeiraRevelada, tabIndex: -1 } : {})}>
                  {formatarData(t.data)}
                </th>
                {semCarga ? (
                  <td>{t.repsNaCargaMaxima}</td>
                ) : (
                  <>
                    <td>
                      {formatarNumero(t.cargaMaxima)} kg × {t.repsNaCargaMaxima}
                    </td>
                    <td>{formatarNumero(t.volume)} kg</td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        {visiveis.length < recentes.length && (
          <button
            type="button"
            className="botao botao--texto botao--bloco"
            onClick={() => {
              setTodos(true);
            }}
          >
            Mostrar todos os {recentes.length} treinos
          </button>
        )}
        {!semCarga && <p className="texto-suave">Volume: soma de carga × repetições das séries válidas do treino.</p>}
      </Cartao>
    </>
  );
}

/** Carga máxima e volume de um exercício ao longo do tempo. */
export function TelaCargaExercicio({ exercicioId }: { readonly exercicioId: string }) {
  const leitura = useLeitura('evolucao', lerEvolucao);
  const evolucao = leitura.estado === 'pronto' ? leitura.dados.find((e) => e.exercicio.id === exercicioId) : undefined;
  return (
    <>
      {/* key: o foco vai para o título só quando o nome do exercício já está na tela. */}
      <CabecalhoTela
        key={evolucao?.exercicio.id ?? ''}
        titulo={evolucao?.exercicio.nome ?? 'Exercício'}
        sobretitulo="Evolução"
        voltarPara="/evolucao"
        voltarRotulo="Cargas"
      />
      {leitura.estado === 'carregando' && <Carregando />}
      {leitura.estado === 'erro' && <MensagemStatus erro mensagem={leitura.mensagem} />}
      {leitura.estado === 'pronto' &&
        (evolucao === undefined ? (
          <p className="texto-suave">Ainda não há séries válidas deste exercício.</p>
        ) : (
          <Conteudo evolucao={evolucao} />
        ))}
    </>
  );
}
