import { useId, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { gravarTimer } from '../../dados/estadoLocal';
import { excluir } from '../../dados/repositorio';
import type { Serie, TipoSerie } from '../../dados/tipos';
import { iniciarTimer } from '../../regras';
import { SessaoEncerrada, gravarSerie } from '../../sessao/sessao';
import {
  Botao,
  CabecalhoTela,
  Carregando,
  Cartao,
  Desenho,
  DialogoConfirmacao,
  Link,
  MensagemStatus,
  OpcoesRadio,
  ROTULO_EQUIPAMENTO,
  ROTULO_MUSCULO,
  Stepper,
  mensagemDoErro,
  segmento,
  useAgora,
  useGravar,
  useLeitura,
} from '../../ui';
import { TEXTO_SEMANA_LEVE, numero } from '../recuperacao/textos';
import { BotaoComecar } from '../treino/BotaoComecar';
import { textoDescanso, textoPlano } from '../treino/plano';
import { Descanso } from './Descanso';
import {
  MAX_NAO_VALIDAS,
  NOME_TIPO,
  descreverTipoSerie,
  OPCOES_RIR,
  descreverSerie,
  formatarKg,
  lerExercicio,
  valoresIniciais,
  type DadosExercicio,
} from './dados';
import { DialogoCorrigir } from './DialogoCorrigir';
import { ListaSeries } from './ListaSeries';
import './exercicio.css';

type DadosProntos = Extract<DadosExercicio, { estado: 'ok' }>;

const TIPOS: readonly { tipo: TipoSerie; botao: string }[] = [
  { tipo: 'aquecimento', botao: '+ Aquec.' },
  { tipo: 'preparo', botao: '+ Preparo' },
  { tipo: 'valida', botao: '+ Válida' },
];

const AVISO_CARGA_MANTIDA = '5% é menos que um passo, carga mantida';
const AVISO_SEM_SUGESTAO =
  'Não consegui calcular a sugestão de carga (há uma data inválida no histórico). Informe o peso à mão: o registro funciona normalmente.';

function ConteudoExercicio({
  dados,
  avisar,
}: {
  readonly dados: DadosProntos;
  readonly avisar: (texto: string) => void;
}) {
  const agora = useAgora();
  const gravar = useGravar();
  const idLista = useId();
  const tituloLista = useRef<HTMLHeadingElement>(null);
  const { exercicio, sessao, hoje, sugestao, planejadas, noPar, observacao, descansoS, avisos } = dados;

  const [tipo, setTipo] = useState<TipoSerie>('valida');
  // O que a pessoa digitou. Sem digitar, vale o pré-preenchimento (sempre só sugestão).
  // `n` = quantas séries havia quando digitou: se o número muda (série nova ou excluída),
  // o que foi digitado deixa de valer e volta a sugestão do momento.
  const [digitado, setDigitado] = useState<{ peso?: number; reps?: number; n: number }>({ n: -1 });
  const [rir, setRir] = useState<number | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [mensagem, setMensagem] = useState({ texto: '', erro: false });
  const [excluindo, setExcluindo] = useState<Serie | null>(null);
  const [corrigindo, setCorrigindo] = useState<Serie | null>(null);

  const inicial = valoresIniciais(tipo, hoje, sugestao.carga);
  const vivo = digitado.n === hoje.length ? digitado : { n: hoje.length };
  const peso = vivo.peso ?? inicial.peso_kg;
  const reps = vivo.reps ?? inicial.reps;

  const validasFeitas = hoje.filter((s) => s.tipo === 'valida').length;
  const cheio = (t: TipoSerie): boolean => t !== 'valida' && hoje.filter((s) => s.tipo === t).length >= MAX_NAO_VALIDAS;

  const referencia = sugestao.referencia;
  const reduzindo = sessao.reduzir_5 && referencia !== null && sugestao.carga !== null;
  const cargaMantida = reduzindo && sugestao.carga.peso_kg === referencia.peso_kg;

  function escolherTipo(novo: TipoSerie): void {
    setTipo(novo);
    setDigitado({ n: -1 });
    setRir(null);
    setMensagem({ texto: '', erro: false });
  }

  async function concluir(): Promise<void> {
    if (tipo === 'valida' && rir === null) {
      setMensagem({ texto: 'Escolha o esforço (RIR) para registrar a série válida.', erro: true });
      return;
    }
    setOcupado(true);
    setMensagem({ texto: '', erro: false });
    const instante = agora();
    try {
      await gravar((db) =>
        gravarSerie(
          db,
          {
            sessao_id: sessao.id,
            exercicio_id: exercicio.id,
            tipo,
            peso_kg: peso,
            reps,
            rir: tipo === 'valida' ? rir : null,
            feita_em: instante.toISOString(),
          },
          instante,
        ),
      );
    } catch (falha) {
      // Sessão encerrada: a tela relê e este formulário sai; o aviso fica com quem continua.
      // Outras falhas: peso, repetições e RIR continuam na tela, é só tocar de novo.
      const texto = mensagemDoErro(falha, 'registrar a série');
      if (falha instanceof SessaoEncerrada) avisar(texto);
      else setMensagem({ texto, erro: true });
      setOcupado(false);
      return;
    }
    avisar('');
    setRir(null);
    // O número da série muda a frase: duas séries iguais seguidas são anunciadas de novo.
    const resumo = `${descreverTipoSerie(tipo)} registrada: ${descreverSerie({ peso_kg: peso, reps })} (série ${String(hoje.length + 1)} de hoje).`;
    setMensagem({ texto: resumo, erro: false });
    try {
      // Duração deste exercício no treino, ou a dos Ajustes (padrão 90 s); o timer vai para o aparelho.
      await gravar((db) => gravarTimer(db, iniciarTimer(instante.getTime(), descansoS)));
    } catch (falha) {
      setMensagem({ texto: `${resumo} ${mensagemDoErro(falha, 'começar o descanso')}`, erro: true });
    }
    setOcupado(false);
  }

  async function confirmarExclusao(serie: Serie): Promise<void> {
    setOcupado(true);
    try {
      await gravar((db) => excluir(db, 'serie', serie.id, agora()));
      // Fecha o diálogo já aqui (ele devolve o foco ao botão antigo) e só depois move o foco.
      flushSync(() => {
        setExcluindo(null);
      });
      setMensagem({ texto: 'Série excluída.', erro: false });
      tituloLista.current?.focus();
    } catch (falha) {
      setExcluindo(null);
      setMensagem({ texto: mensagemDoErro(falha, 'excluir a série'), erro: true });
    } finally {
      setOcupado(false);
    }
  }

  return (
    <>
      <Desenho catalogoId={dados.desenhoId} nome={exercicio.nome} />
      {referencia === null ? (
        !sugestao.falhou && <p className="referencia">Sem referência: primeira vez neste exercício.</p>
      ) : (
        <p className="referencia">
          Ref.: {formatarKg(referencia.peso_kg)} kg × {String(referencia.reps)}
          {reduzindo && ` · hoje −5% = ${formatarKg(sugestao.carga.peso_kg)} kg`}
        </p>
      )}
      {cargaMantida && <p className="exercicio__aviso">{AVISO_CARGA_MANTIDA}</p>}
      {dados.subirCarga && validasFeitas === 0 && (
        <p className="exercicio__aviso">
          No último treino todas as séries chegaram a {String(dados.repsMax)} repetições: suba a carga (+
          {formatarKg(exercicio.incremento_kg)} kg).
        </p>
      )}
      {observacao !== null && <p className="observacao">{observacao}</p>}
      {sugestao.falhou && <p className="exercicio__aviso">{AVISO_SEM_SUGESTAO}</p>}
      {avisos.semanaLeve && <p className="exercicio__aviso">Semana leve: {TEXTO_SEMANA_LEVE}.</p>}
      {avisos.doloridos.map((musculo) => (
        <p key={musculo} className="exercicio__aviso">
          Dor forte em {ROTULO_MUSCULO[musculo]} no último treino: sugestão de 1 série a menos hoje. O plano não muda.
        </p>
      ))}

      <p className="exercicio__progresso">
        {planejadas > 0
          ? `${String(validasFeitas + noPar)} de ${String(planejadas)} séries válidas hoje`
          : `${String(validasFeitas)} ${validasFeitas === 1 ? 'série válida' : 'séries válidas'} hoje`}
        {noPar > 0 && planejadas > 0 && ` (${String(noPar)} na alternativa)`}
      </p>

      {avisos.musculos.map((m) => (
        <p key={m.musculo} className={m.no_teto ? 'exercicio__aviso' : 'exercicio__progresso'}>
          {ROTULO_MUSCULO[m.musculo]}: {numero(m.series_uteis)} de {m.teto} séries úteis hoje.
          {m.no_teto && ' Limite do dia: mais séries agora cansam mais do que ajudam.'}
        </p>
      ))}
      {avisos.queda?.encerrar === true && (
        <p className="exercicio__aviso">
          O rendimento caiu {Math.round(avisos.queda.queda * 100)}% desde a melhor série de hoje. Vale encerrar este
          exercício.
        </p>
      )}

      <ListaSeries
        principais={avisos.principais}
        series={hoje}
        titulo="Séries de hoje"
        idTitulo={idLista}
        tituloRef={tituloLista}
        onCorrigir={setCorrigindo}
        onExcluir={setExcluindo}
      />

      <div className="tipos" role="group" aria-label="Tipo da próxima série">
        {TIPOS.map(({ tipo: t, botao }) => (
          <button
            key={t}
            type="button"
            className="tipos__botao"
            aria-pressed={tipo === t}
            disabled={cheio(t)}
            {...(cheio(t) ? { 'aria-describedby': `${idLista}-max-${t}` } : {})}
            onClick={() => {
              escolherTipo(t);
            }}
          >
            {botao}
          </button>
        ))}
      </div>
      {TIPOS.filter(({ tipo: t }) => cheio(t)).map(({ tipo: t }) => (
        <p key={t} id={`${idLista}-max-${t}`} className="texto-suave tipos__apoio">
          Máximo de {String(MAX_NAO_VALIDAS)} séries de {NOME_TIPO[t]} por exercício nesta sessão.
        </p>
      ))}

      <Cartao como="section" aria-labelledby={`${idLista}-nova`}>
        <h2 id={`${idLista}-nova`} className="cartao__etiqueta">
          Nova série · {NOME_TIPO[tipo]}
        </h2>
        <div className="nova-serie">
          <Stepper
            rotulo="Peso"
            unidade="kg"
            decimal
            passo={exercicio.incremento_kg}
            maximo={1000}
            valor={peso}
            onChange={(valor) => {
              setDigitado({ ...vivo, peso: valor, n: hoje.length });
            }}
          />
          <Stepper
            rotulo="Repetições"
            passo={1}
            minimo={1}
            maximo={500}
            valor={reps}
            onChange={(valor) => {
              setDigitado({ ...vivo, reps: valor, n: hoje.length });
            }}
          />
          {tipo === 'valida' && (
            <OpcoesRadio legenda="Esforço · quão longe da falha (RIR)" opcoes={OPCOES_RIR} valor={rir} onChange={setRir} />
          )}
        </div>
      </Cartao>

      <Descanso />

      {/* As séries já ficam guardadas a cada "Concluir série": terminar é só voltar à lista do treino. */}
      <Link para={`/treino/${segmento(dados.treino.id)}`} className="botao botao--secundario botao--bloco">
        Terminar exercício
      </Link>

      <Link
        para={`/treino/${segmento(dados.treino.id)}/exercicio/${segmento(exercicio.id)}/editar`}
        className="botao botao--texto"
      >
        Editar exercício
      </Link>

      <div className="exercicio__acao">
        {/* A confirmação fica junto do botão fixo: nada dela fica escondido atrás dele. */}
        <MensagemStatus mensagem={mensagem.texto} erro={mensagem.erro} />
        <Botao
          variante="primario"
          bloco
          disabled={ocupado}
          onClick={() => {
            void concluir();
          }}
        >
          Concluir série
        </Botao>
      </div>

      {excluindo !== null && (
        <DialogoConfirmacao
          titulo="Excluir esta série?"
          rotuloConfirmar="Excluir"
          perigo
          ocupado={ocupado}
          onConfirmar={() => {
            void confirmarExclusao(excluindo);
          }}
          onCancelar={() => {
            setExcluindo(null);
          }}
        >
          <p>
            {descreverTipoSerie(excluindo.tipo)}, {descreverSerie(excluindo)}. Ela sai das séries de hoje.
          </p>
        </DialogoConfirmacao>
      )}

      {corrigindo !== null && (
        <DialogoCorrigir
          serie={corrigindo}
          exercicio={exercicio}
          onFechar={() => {
            setCorrigindo(null);
          }}
          onCorrigida={(nova) => {
            flushSync(() => {
              setCorrigindo(null);
            });
            setMensagem({ texto: `Série corrigida: ${descreverSerie(nova)}.`, erro: false });
            tituloLista.current?.focus();
          }}
        />
      )}
    </>
  );
}

/** Tela do exercício: referência, séries de hoje, nova série (peso, repetições, RIR) e descanso. */
export function TelaExercicio({ treinoId, exercicioId }: { readonly treinoId: string; readonly exercicioId: string }) {
  const agora = useAgora();
  const leitura = useLeitura(`exercicio:${treinoId}:${exercicioId}`, (db) =>
    lerExercicio(db, treinoId, exercicioId, agora()),
  );
  const dados = leitura.estado === 'pronto' ? leitura.dados : null;
  const exercicio = dados !== null && dados.estado !== 'sem-treino' && dados.estado !== 'sem-exercicio' ? dados.exercicio : null;
  let titulo = 'Exercício';
  if (dados?.estado === 'sem-treino') titulo = 'Treino não encontrado';
  else if (dados?.estado === 'sem-exercicio') titulo = 'Exercício não encontrado';
  else if (exercicio !== null) titulo = exercicio.nome;

  let subtitulo: string | undefined;
  if (dados?.estado === 'ok') {
    const meta =
      dados.planejadas > 0
        ? `meta ${String(dados.planejadas)} ${dados.planejadas === 1 ? 'série válida' : 'séries válidas'}`
        : 'sem meta de séries';
    const faixa = textoPlano(dados.planejadas, dados.repsMin, dados.repsMax);
    subtitulo = [ROTULO_EQUIPAMENTO[dados.exercicio.equipamento], faixa, meta, `descanso ${textoDescanso(dados.descansoS)}`]
      .filter((parte) => parte !== '')
      .join(' · ');
  }

  // Aviso que precisa continuar na tela depois da releitura (o formulário pode sair).
  const [aviso, setAviso] = useState({ exercicio: '', texto: '' });
  const avisar = (texto: string) => {
    setAviso({ exercicio: exercicioId, texto });
  };

  return (
    <>
      <CabecalhoTela
        titulo={titulo}
        voltarPara={`/treino/${segmento(treinoId)}`}
        voltarRotulo="Treino"
        {...(subtitulo === undefined ? {} : { subtitulo })}
      />
      {leitura.estado === 'carregando' && <Carregando />}
      {leitura.estado === 'erro' && <MensagemStatus erro mensagem={leitura.mensagem} />}
      {dados?.estado === 'sem-treino' && (
        <p className="texto-suave">Este treino não existe mais. Volte ao início e escolha outro.</p>
      )}
      {dados?.estado === 'sem-exercicio' && (
        <>
          <p className="texto-suave">Este exercício não existe mais ou foi excluído.</p>
          <Link para={`/treino/${segmento(treinoId)}`} className="botao botao--primario">
            Voltar ao treino
          </Link>
        </>
      )}
      {dados?.estado === 'fora-do-treino' && (
        <>
          <p className="texto-suave">Este exercício não está neste treino.</p>
          <Link para={`/treino/${segmento(treinoId)}`} className="botao botao--primario">
            Voltar ao treino
          </Link>
        </>
      )}
      <MensagemStatus erro mensagem={aviso.exercicio === exercicioId ? aviso.texto : ''} />
      {/* As séries pertencem à sessão: sem treino em andamento, começa aqui mesmo. */}
      {dados?.estado === 'sem-sessao' && (
        <>
          <p className="texto-suave">Comece o treino para registrar as séries.</p>
          <BotaoComecar
            treinoId={treinoId}
            aoComecar={() => {
              avisar('');
            }}
          />
        </>
      )}
      {dados?.estado === 'ok' && <ConteudoExercicio key={dados.sessao.id} dados={dados} avisar={avisar} />}
    </>
  );
}
