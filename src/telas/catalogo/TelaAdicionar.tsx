import { useDeferredValue, useEffect, useId, useMemo, useRef, useState, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { carregarCatalogo } from '../../catalogo/carregar';
import type { EntradaCatalogo } from '../../catalogo/converter';
import {
  Botao,
  CabecalhoTela,
  Carregando,
  Cartao,
  Desenho,
  Link,
  MensagemStatus,
  ROTULO_EQUIPAMENTO,
  ROTULO_MUSCULO,
  Stepper,
  mensagemDoErro,
  navegar,
  segmento,
  useAgora,
  useGravar,
  useLeitura,
} from '../../ui';
import { RESULTADOS_POR_VEZ, buscar, criarIndice, type ItemIndice } from './busca';
import { valoresDoCatalogo } from './conversao';
import {
  JaNoTreino,
  adicionarDoCatalogo,
  cadastradoPara,
  definirAlternativaDoCatalogo,
  lerAdicionar,
  type DadosAdicionar,
} from './dados';
import { FormularioExercicio } from './FormularioExercicio';
import { REGIOES, ROTULO_REGIAO, type Regiao } from './regioes';
import './catalogo.css';

const SERIES_PADRAO = 3;

const ROTULO_ESTABILIDADE = { alta: 'alta', media: 'média', baixa: 'baixa' } as const;

/** O exercício do catálogo já está cadastrado e já faz parte deste treino. */
function jaEstaNoTreino(dados: DadosAdicionar, entrada: EntradaCatalogo): boolean {
  const existente = cadastradoPara(dados.cadastrados, entrada);
  return existente !== undefined && dados.noTreino.has(existente.id);
}

const formatar = (n: number): string => n.toLocaleString('pt-BR');

type EstadoCatalogo =
  | { readonly estado: 'carregando' }
  | { readonly estado: 'erro' }
  | { readonly estado: 'pronto'; readonly indice: readonly ItemIndice[] };

function detalhe(entrada: EntradaCatalogo): string {
  return `${ROTULO_EQUIPAMENTO[entrada.q]} · ${ROTULO_MUSCULO[entrada.m]}`;
}

interface BuscaProps {
  readonly indice: readonly ItemIndice[];
  readonly treinoId: string;
  readonly noTreino: ReadonlySet<string>;
  readonly cadastrados: DadosAdicionar['cadastrados'];
  readonly campoRef: RefObject<HTMLInputElement | null>;
  readonly onEscolher: (entrada: EntradaCatalogo) => void;
  /** Falso ao escolher alternativa: criar exercício novo poria uma linha a mais no treino. */
  readonly podeCriar: boolean;
}

function BuscaCatalogo({ indice, treinoId, noTreino, cadastrados, campoRef, onEscolher, podeCriar }: BuscaProps) {
  const idCampo = useId();
  const [termo, setTermo] = useState('');
  const [regiao, setRegiao] = useState<Regiao | null>(null);
  // A lista acompanha o texto com um passo de atraso: digitar nunca espera a filtragem.
  const termoAdiado = useDeferredValue(termo);
  const chave = `${termoAdiado}|${regiao ?? ''}`;
  const [mostrando, setMostrando] = useState({ chave, quantos: RESULTADOS_POR_VEZ });
  const quantos = mostrando.chave === chave ? mostrando.quantos : RESULTADOS_POR_VEZ;

  const resultados = useMemo(() => buscar(indice, termoAdiado, regiao), [indice, termoAdiado, regiao]);
  const visiveis = resultados.slice(0, quantos);
  const contador =
    resultados.length === 0
      ? 'Nenhum exercício encontrado.'
      : `${formatar(resultados.length)} de ${formatar(indice.length)} exercícios` +
        (visiveis.length < resultados.length ? `, mostrando ${formatar(visiveis.length)}` : '');

  return (
    <div className="catalogo-busca">
      <div className="catalogo-campo">
        <label htmlFor={idCampo} className="catalogo-campo__rotulo">
          Buscar exercício
        </label>
        <input
          ref={campoRef}
          id={idCampo}
          className="catalogo-campo__entrada"
          type="search"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          enterKeyHint="search"
          placeholder="Nome em português ou inglês"
          value={termo}
          onChange={(evento) => {
            setTermo(evento.currentTarget.value);
          }}
        />
      </div>

      <div role="group" aria-label="Filtrar por região" className="catalogo-filtros">
        <button
          type="button"
          className="catalogo-filtro"
          aria-pressed={regiao === null}
          onClick={() => {
            setRegiao(null);
          }}
        >
          Todos
        </button>
        {REGIOES.map((r) => (
          <button
            key={r}
            type="button"
            className="catalogo-filtro"
            aria-pressed={regiao === r}
            onClick={() => {
              setRegiao(regiao === r ? null : r);
            }}
          >
            {ROTULO_REGIAO[r]}
          </button>
        ))}
      </div>

      <MensagemStatus mensagem={contador} />

      <ul className="lista-cartoes catalogo-resultados">
        {visiveis.map((entrada) => {
          const existente = cadastradoPara(cadastrados, entrada);
          const jaNoTreino = existente !== undefined && noTreino.has(existente.id);
          return (
            <li key={entrada.i}>
              <button
                type="button"
                className="catalogo-resultado"
                onClick={() => {
                  onEscolher(entrada);
                }}
              >
                {/* A moldura existe mesmo sem desenho: os nomes ficam alinhados. */}
                <span className="catalogo-resultado__moldura">
                  <Desenho catalogoId={entrada.i} miniatura="catalogo-resultado__desenho" />
                </span>
                <span className="catalogo-resultado__texto">
                  <span className="catalogo-resultado__nome">{entrada.p}</span>
                  <span className="catalogo-resultado__detalhe">
                    {detalhe(entrada)}
                    {jaNoTreino && ' · já está neste treino'}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      {visiveis.length < resultados.length && (
        <Botao
          bloco
          onClick={() => {
            setMostrando({ chave, quantos: quantos + RESULTADOS_POR_VEZ });
          }}
        >
          Mostrar mais
        </Botao>
      )}

      {podeCriar && (
        <Link para={`/treino/${segmento(treinoId)}/novo`} className="catalogo-criar-novo">
          <span className="catalogo-criar-novo__titulo">Não achou? Criar exercício novo</span>
          <span className="catalogo-criar-novo__detalhe">Você preenche nome e músculos</span>
        </Link>
      )}
    </div>
  );
}

interface PainelProps {
  readonly entrada: EntradaCatalogo;
  readonly nomeDoTreino: string;
  readonly treinoId: string;
  readonly jaCadastrado: boolean;
  readonly jaNoTreino: boolean;
  /** Séries escolhidas (o estado fica na tela para o "Ajustar" levá-las e o "Voltar" não perdê-las). */
  readonly series: number;
  readonly onSeries: (series: number) => void;
  readonly onAjustar: () => void;
  readonly onCancelar: () => void;
}

function PainelEscolha({
  entrada,
  nomeDoTreino,
  treinoId,
  jaCadastrado,
  jaNoTreino,
  series,
  onSeries,
  onAjustar,
  onCancelar,
}: PainelProps) {
  const agora = useAgora();
  const gravar = useGravar();
  const idTitulo = useId();
  const titulo = useRef<HTMLHeadingElement>(null);
  const [ocupado, setOcupado] = useState(false);
  const [mensagem, setMensagem] = useState({ texto: '', erro: false });

  useEffect(() => {
    titulo.current?.focus({ preventScroll: true });
  }, []);

  const valores = valoresDoCatalogo(entrada);
  const secundarios = valores.secundarios.map((m) => ROTULO_MUSCULO[m]).join(', ');

  async function adicionar(): Promise<void> {
    setOcupado(true);
    try {
      await gravar((db) => adicionarDoCatalogo(db, entrada, treinoId, series, agora()));
      navegar(`/treino/${segmento(treinoId)}`, { substituir: true });
    } catch (erro) {
      setOcupado(false);
      setMensagem({
        texto:
          erro instanceof JaNoTreino
            ? `${entrada.p} já está neste treino.`
            : mensagemDoErro(erro, 'adicionar o exercício'),
        erro: true,
      });
    }
  }

  return (
    <Cartao como="section" aria-labelledby={idTitulo}>
      <div className="catalogo-painel">
        <h2 id={idTitulo} ref={titulo} tabIndex={-1} className="catalogo-painel__titulo">
          {entrada.p}
        </h2>
        <Desenho catalogoId={entrada.i} />
        <p className="catalogo-painel__detalhe">
          {detalhe(entrada)}
          {` · estabilidade ${ROTULO_ESTABILIDADE[valores.estabilidade]}`}
        </p>
        <p className="catalogo-painel__detalhe">
          Principal: {ROTULO_MUSCULO[entrada.m]}
          {secundarios !== '' && `. Secundários (conta ½): ${secundarios}`}.
        </p>
        <Stepper
          rotulo={`Séries válidas planejadas em ${nomeDoTreino}`}
          valor={series}
          passo={1}
          minimo={1}
          maximo={10}
          onChange={onSeries}
        />
        {jaNoTreino && <p className="texto-aviso">Este exercício já está em {nomeDoTreino}.</p>}
        <MensagemStatus mensagem={mensagem.texto} erro={mensagem.erro} />
        <div className="catalogo-painel__acoes">
          <Botao
            variante="primario"
            bloco
            disabled={ocupado || jaNoTreino}
            onClick={() => {
              void adicionar();
            }}
          >
            Adicionar ao {nomeDoTreino}
          </Botao>
          {!jaCadastrado && (
            <Botao bloco disabled={ocupado} onClick={onAjustar}>
              Ajustar
            </Botao>
          )}
          <Botao variante="texto" bloco disabled={ocupado} onClick={onCancelar}>
            Escolher outro
          </Botao>
        </div>
      </div>
    </Cartao>
  );
}

interface PainelAlternativaProps {
  readonly entrada: EntradaCatalogo;
  readonly treinoId: string;
  readonly principalId: string;
  readonly jaNoTreino: boolean;
  readonly onCancelar: () => void;
}

function PainelAlternativa({ entrada, treinoId, principalId, jaNoTreino, onCancelar }: PainelAlternativaProps) {
  const agora = useAgora();
  const gravar = useGravar();
  const idTitulo = useId();
  const titulo = useRef<HTMLHeadingElement>(null);
  const [ocupado, setOcupado] = useState(false);
  const [mensagem, setMensagem] = useState({ texto: '', erro: false });

  useEffect(() => {
    titulo.current?.focus({ preventScroll: true });
  }, []);

  async function usar(): Promise<void> {
    setOcupado(true);
    try {
      await gravar((db) => definirAlternativaDoCatalogo(db, entrada, treinoId, principalId, agora()));
      navegar(`/treino/${segmento(treinoId)}`, { substituir: true });
    } catch (erro) {
      setOcupado(false);
      setMensagem({
        texto:
          erro instanceof JaNoTreino
            ? `${entrada.p} já está neste treino.`
            : mensagemDoErro(erro, 'escolher a alternativa'),
        erro: true,
      });
    }
  }

  return (
    <Cartao como="section" aria-labelledby={idTitulo}>
      <div className="catalogo-painel">
        <h2 id={idTitulo} ref={titulo} tabIndex={-1} className="catalogo-painel__titulo">
          {entrada.p}
        </h2>
        <Desenho catalogoId={entrada.i} />
        <p className="catalogo-painel__detalhe">{detalhe(entrada)}</p>
        {jaNoTreino && <p className="texto-aviso">Este exercício já está no treino.</p>}
        <MensagemStatus mensagem={mensagem.texto} erro={mensagem.erro} />
        <div className="catalogo-painel__acoes">
          <Botao
            variante="primario"
            bloco
            disabled={ocupado || jaNoTreino}
            onClick={() => {
              void usar();
            }}
          >
            Usar como alternativa
          </Botao>
          <Botao variante="texto" bloco disabled={ocupado} onClick={onCancelar}>
            Escolher outro
          </Botao>
        </div>
      </div>
    </Cartao>
  );
}

interface TelaAdicionarProps {
  readonly treinoId: string;
  /** Presente = escolher a alternativa do exercício principal com este id (e não adicionar). */
  readonly alternativaDe?: string;
}

/** Busca no catálogo, escolha das séries e "Ajustar" (cadastro com os dados do catálogo). */
export function TelaAdicionar({ treinoId, alternativaDe }: TelaAdicionarProps) {
  const leitura = useLeitura(`adicionar:${treinoId}`, (db) => lerAdicionar(db, treinoId));
  const [catalogo, setCatalogo] = useState<EstadoCatalogo>({ estado: 'carregando' });
  const [tentativa, setTentativa] = useState(0);
  const [escolhida, setEscolhida] = useState<EntradaCatalogo | null>(null);
  const [ajustando, setAjustando] = useState(false);
  const [series, setSeries] = useState(SERIES_PADRAO);
  const campoBusca = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let ativo = true;
    carregarCatalogo().then(
      (itens) => {
        if (ativo) setCatalogo({ estado: 'pronto', indice: criarIndice(itens) });
      },
      () => {
        if (ativo) setCatalogo({ estado: 'erro' });
      },
    );
    return () => {
      ativo = false;
    };
  }, [tentativa]);

  const dados = leitura.estado === 'pronto' ? leitura.dados : null;
  const treino = dados?.treino ?? null;
  const caminhoTreino = `/treino/${segmento(treinoId)}`;

  function voltarParaBusca(): void {
    flushSync(() => {
      setEscolhida(null);
      setAjustando(false);
      setSeries(SERIES_PADRAO);
    });
    campoBusca.current?.focus();
  }

  return (
    <>
      <CabecalhoTela
        titulo={
          alternativaDe !== undefined ? 'Escolher alternativa' : ajustando ? 'Ajustar exercício' : 'Adicionar exercício'
        }
        voltarPara={caminhoTreino}
        voltarRotulo={treino?.nome ?? 'Treino'}
        {...(treino === null ? {} : { subtitulo: `Para ${treino.nome}` })}
      />
      {leitura.estado === 'carregando' && <Carregando />}
      {leitura.estado === 'erro' && <MensagemStatus erro mensagem={leitura.mensagem} />}
      {dados !== null && treino === null && (
        <p className="texto-suave">Este treino não existe mais. Volte ao início e escolha outro.</p>
      )}
      {dados !== null && treino !== null && (
        <>
          {catalogo.estado === 'carregando' && <Carregando texto="Carregando a lista de exercícios…" />}
          {catalogo.estado === 'erro' && (
            <div className="tela-erro">
              <MensagemStatus
                erro
                mensagem="Não foi possível carregar a lista de exercícios. Confira a conexão e tente de novo."
              />
              <Botao
                variante="primario"
                onClick={() => {
                  setCatalogo({ estado: 'carregando' });
                  setTentativa((t) => t + 1);
                }}
              >
                Tentar de novo
              </Botao>
              {alternativaDe === undefined && (
                <Link para={`${caminhoTreino}/novo`} className="botao">
                  Criar exercício novo
                </Link>
              )}
            </div>
          )}
          {catalogo.estado === 'pronto' && (
            <div hidden={escolhida !== null}>
              <BuscaCatalogo
                indice={catalogo.indice}
                treinoId={treinoId}
                noTreino={dados.noTreino}
                cadastrados={dados.cadastrados}
                campoRef={campoBusca}
                onEscolher={setEscolhida}
                podeCriar={alternativaDe === undefined}
              />
            </div>
          )}
          {escolhida !== null && alternativaDe !== undefined && (
            <PainelAlternativa
              key={escolhida.i}
              entrada={escolhida}
              treinoId={treinoId}
              principalId={alternativaDe}
              jaNoTreino={jaEstaNoTreino(dados, escolhida)}
              onCancelar={voltarParaBusca}
            />
          )}
          {escolhida !== null && alternativaDe === undefined && !ajustando && (
            <PainelEscolha
              key={escolhida.i}
              entrada={escolhida}
              nomeDoTreino={treino.nome}
              treinoId={treinoId}
              jaCadastrado={cadastradoPara(dados.cadastrados, escolhida) !== undefined}
              jaNoTreino={jaEstaNoTreino(dados, escolhida)}
              series={series}
              onSeries={setSeries}
              onAjustar={() => {
                setAjustando(true);
              }}
              onCancelar={voltarParaBusca}
            />
          )}
          {escolhida !== null && ajustando && (
            <FormularioExercicio
              treinoId={treinoId}
              inicial={{ ...valoresDoCatalogo(escolhida) }}
              seriesIniciais={series}
              aoSalvar={() => {
                navegar(caminhoTreino, { substituir: true });
              }}
              aoCancelar={() => {
                setAjustando(false);
              }}
            />
          )}
        </>
      )}
    </>
  );
}
