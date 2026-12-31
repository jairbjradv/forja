import { useState } from 'react';
import { limparTimer } from '../../dados/estadoLocal';
import type { GrupoMuscular, Nota, Sessao } from '../../dados/tipos';
import { finalizarSessao, type RespostasFinais } from '../../sessao/sessao';
import {
  Botao,
  CabecalhoTela,
  Carregando,
  Cartao,
  MensagemStatus,
  OpcoesRadio,
  ROTULO_MUSCULO,
  mensagemDoErro,
  navegar,
  segmento,
  useAgora,
  useGravar,
  useLeitura,
  type Opcao,
} from '../../ui';
import { lerFinalizar, type DadosFinalizar } from './dados';
import './finalizar.css';

const NOTAS: readonly Opcao<Nota>[] = ([1, 2, 3, 4, 5] as const).map((n) => ({ valor: n, rotulo: String(n) }));

const SENSACOES: readonly Opcao<'tensao' | 'cansaco'>[] = [
  { valor: 'tensao', rotulo: 'Tensão no músculo' },
  { valor: 'cansaco', rotulo: 'Só cansaço' },
];

const MOTIVO_SUGESTAO: Readonly<Record<Nota, string>> = {
  1: 'você caiu na maioria dos exercícios',
  2: 'você caiu em alguns exercícios',
  3: 'você manteve o da última vez',
  4: 'você subiu em alguns exercícios sem cair em nenhum',
  5: 'você subiu na maioria dos exercícios',
};

interface PerguntaProps<V extends string | number> {
  readonly legenda: string;
  readonly dica?: string;
  readonly opcoes: readonly Opcao<V>[];
  readonly valor: V | null;
  readonly onChange: (valor: V | null) => void;
}

/** Pergunta opcional: dá para apagar a resposta. */
function Pergunta<V extends string | number>({ legenda, dica, opcoes, valor, onChange }: PerguntaProps<V>) {
  return (
    <Cartao>
      <OpcoesRadio
        legenda={legenda}
        opcoes={opcoes}
        valor={valor}
        onChange={onChange}
        {...(dica === undefined ? {} : { dica })}
      />
      {valor !== null && (
        <Botao
          variante="texto"
          aria-label={`Apagar resposta: ${legenda}`}
          onClick={() => {
            onChange(null);
          }}
        >
          Apagar resposta
        </Botao>
      )}
    </Cartao>
  );
}

function Formulario({ dados, sessao }: { readonly dados: DadosFinalizar; readonly sessao: Sessao }) {
  const agora = useAgora();
  const gravar = useGravar();
  // undefined = a pessoa não mexeu: vale o que já estava gravado, senão a sugestão.
  const [escolhida, setEnergia] = useState<Nota | null | undefined>(undefined);
  const [sono, setSono] = useState(sessao.sono);
  const [dorArticular, setDorArticular] = useState(sessao.dor_articular);
  const [soCansaco, setSoCansaco] = useState(sessao.so_cansaco);
  const [dores, setDores] = useState<Partial<Record<GrupoMuscular, Nota | null>>>({});
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');

  const energia = escolhida === undefined ? (sessao.energia ?? dados.energiaSugerida) : escolhida;
  const { energiaSugerida, planejadas, feitas } = dados;

  async function finalizar(respostas?: RespostasFinais): Promise<void> {
    setOcupado(true);
    setErro('');
    try {
      await gravar(async (db) => {
        await finalizarSessao(db, sessao.id, agora(), respostas);
        // O descanso de uma sessão encerrada não deve reaparecer na próxima.
        await limparTimer(db);
      });
      navegar('/', { substituir: true });
    } catch (falha) {
      // As respostas continuam na tela: a pessoa só toca de novo.
      setErro(mensagemDoErro(falha, 'finalizar o treino'));
      setOcupado(false);
    }
  }

  return (
    <>
      <p className="texto-suave">
        {planejadas > 0
          ? `Você fez ${String(feitas)} de ${String(planejadas)} séries válidas planejadas.`
          : `Você fez ${String(feitas)} séries válidas.`}
      </p>

      <Pergunta legenda="Energia" dica="1 = muito baixa, 5 = muito alta" opcoes={NOTAS} valor={energia} onChange={setEnergia} />
      {energiaSugerida !== null && sessao.energia === null && (
        <p className="finalizar__sugestao">
          Sugerimos {energiaSugerida}: {MOTIVO_SUGESTAO[energiaSugerida]}. Confirme ou mude.
        </p>
      )}
      <Pergunta legenda="Sono da última noite" dica="1 = muito ruim, 5 = muito bom" opcoes={NOTAS} valor={sono} onChange={setSono} />
      {dados.musculos.map((musculo) => (
        <Pergunta
          key={musculo}
          legenda={`Dor muscular: ${ROTULO_MUSCULO[musculo]}`}
          dica="1 = nenhuma, 5 = muito forte"
          opcoes={NOTAS}
          valor={dores[musculo] ?? null}
          onChange={(nota) => {
            setDores((atuais) => ({ ...atuais, [musculo]: nota }));
          }}
        />
      ))}
      <Pergunta
        legenda="Dor nas articulações"
        dica="1 = nenhuma, 5 = muito forte"
        opcoes={NOTAS}
        valor={dorArticular}
        onChange={setDorArticular}
      />
      <Pergunta
        legenda="Hoje foi tensão no músculo ou só cansaço?"
        opcoes={SENSACOES}
        valor={soCansaco === null ? null : soCansaco ? 'cansaco' : 'tensao'}
        onChange={(valor) => {
          setSoCansaco(valor === null ? null : valor === 'cansaco');
        }}
      />

      <MensagemStatus erro mensagem={erro} />

      <Botao
        variante="primario"
        bloco
        disabled={ocupado}
        onClick={() => {
          void finalizar({
            energia,
            sono,
            dor_articular: dorArticular,
            so_cansaco: soCansaco,
            dores: dados.musculos.flatMap((musculo) => {
              const nota = dores[musculo] ?? null;
              return nota === null ? [] : [{ musculo, nota }];
            }),
          });
        }}
      >
        Finalizar treino
      </Botao>
      <Botao
        variante="texto"
        bloco
        disabled={ocupado}
        onClick={() => {
          void finalizar();
        }}
      >
        Finalizar sem responder
      </Botao>
    </>
  );
}

/** Fim do treino: perguntas opcionais e encerramento da sessão. */
export function TelaFinalizar({ treinoId }: { readonly treinoId: string }) {
  const agora = useAgora();
  const leitura = useLeitura(`finalizar:${treinoId}`, (db) => lerFinalizar(db, treinoId, agora()));
  const dados = leitura.estado === 'pronto' ? leitura.dados : null;
  const treino = dados?.treino ?? null;

  return (
    <>
      <CabecalhoTela
        titulo="Como foi o treino?"
        voltarPara={`/treino/${segmento(treinoId)}`}
        voltarRotulo="Treino"
        subtitulo="Tudo é opcional."
        {...(treino === null ? {} : { sobretitulo: treino.nome })}
      />
      {leitura.estado === 'carregando' && <Carregando />}
      {leitura.estado === 'erro' && <MensagemStatus erro mensagem={leitura.mensagem} />}
      {dados !== null && dados.sessao === null && <p className="texto-suave">Não há treino em andamento.</p>}
      {dados?.sessao && <Formulario key={dados.sessao.id} dados={dados} sessao={dados.sessao} />}
    </>
  );
}
