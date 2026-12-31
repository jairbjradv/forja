import { useId, useRef, useState, type SyntheticEvent } from 'react';
import { ESQUEMAS, ErroValidacao, MAX_NOME, criarContexto } from '../../dados/esquema';
import { MUSCULOS_EXERCICIO, type Equipamento, type Estabilidade, type MusculoExercicio } from '../../dados/tipos';
import {
  Botao,
  Carregando,
  Cartao,
  DialogoConfirmacao,
  MensagemStatus,
  ROTULO_EQUIPAMENTO,
  ROTULO_MUSCULO,
  Stepper,
  mensagemDoErro,
  useAgora,
  useGravar,
  useLeitura,
} from '../../ui';
import {
  EQUIPAMENTOS_CADASTRO,
  estabilidadeSugerida,
  INCREMENTO_PADRAO_KG,
  lerIncremento,
  type ValoresExercicio,
} from './conversao';
import {
  JaNoTreino,
  NomeEmUso,
  excluirExercicio,
  lerFormulario,
  salvarExercicio,
  type DadosFormulario,
} from './dados';
import './catalogo.css';

const ESTABILIDADES: readonly { readonly valor: Estabilidade; readonly rotulo: string }[] = [
  { valor: 'alta', rotulo: 'Alta' },
  { valor: 'media', rotulo: 'Média' },
  { valor: 'baixa', rotulo: 'Baixa' },
];

const SERIES_PADRAO = 3;
const semAcao = (): void => undefined;
const SERIES_MAXIMO = 10;

/** Valor do campo de incremento: "2,5". */
function textoDoIncremento(valor: number): string {
  return String(valor).replace('.', ',');
}

interface Erros {
  readonly nome?: string;
  readonly musculos?: string;
  readonly incremento?: string;
}

/** Confere o nome; devolve o nome pronto (NFC) ou o texto do erro. */
function conferirNome(bruto: string, agora: Date): { readonly nome: string } | { readonly erro: string } {
  const nome = bruto.trim();
  if (nome === '') return { erro: 'Digite o nome do exercício.' };
  if (nome.length > MAX_NOME) {
    return { erro: `O nome pode ter até ${String(MAX_NOME)} caracteres (este tem ${String(nome.length)}).` };
  }
  try {
    return { nome: ESQUEMAS.exercicio.nome(nome, 'nome', criarContexto(agora)) };
  } catch (erro) {
    if (erro instanceof ErroValidacao) {
      return { erro: 'O nome tem caracteres que não podem ser usados. Use letras, números e pontuação comuns.' };
    }
    throw erro;
  }
}

function alternar<T>(conjunto: ReadonlySet<T>, item: T): Set<T> {
  const novo = new Set(conjunto);
  if (!novo.delete(item)) novo.add(item);
  return novo;
}

const VALORES_EM_BRANCO: ValoresExercicio = {
  catalogoId: null,
  nome: '',
  equipamento: 'maquina',
  estabilidade: 'alta',
  incremento: INCREMENTO_PADRAO_KG,
  principais: [],
  secundarios: [],
};

interface CamposProps {
  readonly dados: DadosFormulario;
  readonly inicial: ValoresExercicio | null;
  readonly treinoId: string | undefined;
  readonly seriesIniciais: number;
  readonly aoSalvar: (exercicioId: string) => void;
  readonly aoExcluir: () => void;
  readonly aoCancelar: (() => void) | undefined;
}

function Campos({ dados, inicial, treinoId, seriesIniciais, aoSalvar, aoExcluir, aoCancelar }: CamposProps) {
  const agora = useAgora();
  const gravar = useGravar();
  const idBase = useId();
  const editando = dados.exercicio !== undefined && dados.exercicio !== null;
  const base: ValoresExercicio =
    dados.exercicio === undefined || dados.exercicio === null
      ? (inicial ?? VALORES_EM_BRANCO)
      : {
          catalogoId: dados.exercicio.catalogo_id,
          nome: dados.exercicio.nome,
          equipamento: dados.exercicio.equipamento,
          estabilidade: dados.exercicio.estabilidade,
          incremento: dados.exercicio.incremento_kg,
          principais: dados.exercicio.musculos_principais,
          secundarios: dados.exercicio.musculos_secundarios,
        };

  const [nome, setNome] = useState(base.nome);
  const [equipamento, setEquipamento] = useState<Equipamento>(base.equipamento);
  const [estabilidade, setEstabilidade] = useState<Estabilidade>(base.estabilidade);
  const [incremento, setIncremento] = useState(textoDoIncremento(base.incremento));
  const [principais, setPrincipais] = useState<ReadonlySet<MusculoExercicio>>(new Set(base.principais));
  const [secundarios, setSecundarios] = useState<ReadonlySet<MusculoExercicio>>(new Set(base.secundarios));
  const [series, setSeries] = useState<ReadonlyMap<string, number>>(() => {
    if (editando) return new Map(dados.planejadas);
    const existe = treinoId !== undefined && dados.treinos.some((t) => t.id === treinoId);
    return new Map(existe ? [[treinoId, seriesIniciais]] : []);
  });
  const [erros, setErros] = useState<Erros>({});
  const [mensagem, setMensagem] = useState({ texto: '', erro: false });
  const [ocupado, setOcupado] = useState(false);
  const [excluindo, setExcluindo] = useState(false);

  // Ao trocar o equipamento, a estabilidade acompanha a sugestão, até a pessoa mexer nela.
  const estabilidadeEscolhida = useRef(editando);
  // Id do exercício novo, gerado uma vez: repetir o salvar (toque de novo, conexão refeita) atualiza o mesmo registro.
  const [idNovo] = useState(() => crypto.randomUUID());

  const nomeRef = useRef<HTMLInputElement>(null);
  const musculoRef = useRef<HTMLInputElement>(null);
  const incrementoRef = useRef<HTMLInputElement>(null);

  const idNome = `${idBase}-nome`;
  const idMusculos = `${idBase}-musculos`;
  const idIncremento = `${idBase}-incremento`;

  function escolherEquipamento(novo: Equipamento): void {
    setEquipamento(novo);
    if (!estabilidadeEscolhida.current) setEstabilidade(estabilidadeSugerida(novo));
  }

  function marcarPrincipal(musculo: MusculoExercicio): void {
    setPrincipais((atual) => alternar(atual, musculo));
    setSecundarios((atual) => {
      if (!atual.has(musculo)) return atual;
      const novo = new Set(atual);
      novo.delete(musculo);
      return novo;
    });
  }

  function marcarTreino(treino: string, marcado: boolean): void {
    setSeries((atual) => {
      const novo = new Map(atual);
      if (marcado) novo.set(treino, SERIES_PADRAO);
      else novo.delete(treino);
      return novo;
    });
  }

  async function aoEnviar(evento: SyntheticEvent<HTMLFormElement>): Promise<void> {
    evento.preventDefault();
    const conferido = conferirNome(nome, agora());
    const incrementoKg = lerIncremento(incremento);
    const encontrados: { -readonly [K in keyof Erros]: string } = {};
    if ('erro' in conferido) encontrados.nome = conferido.erro;
    if (principais.size === 0) encontrados.musculos = 'Escolha pelo menos um músculo principal.';
    if (incrementoKg === null) encontrados.incremento = 'Informe um número entre 0,25 e 50 (por exemplo 2).';

    if ('erro' in conferido || incrementoKg === null || principais.size === 0) {
      setErros(encontrados);
      const campos = [
        encontrados.nome === undefined ? null : 'Nome',
        encontrados.musculos === undefined ? null : 'Músculo principal',
        encontrados.incremento === undefined ? null : 'Incremento de carga',
      ].filter((c) => c !== null);
      setMensagem({
        texto: `${campos.length === 1 ? 'Há 1 campo' : `Há ${String(campos.length)} campos`} para corrigir: ${campos.join(', ')}.`,
        erro: true,
      });
      (encontrados.nome === undefined
        ? encontrados.musculos === undefined
          ? incrementoRef
          : musculoRef
        : nomeRef
      ).current?.focus();
      return;
    }

    setErros({});
    setMensagem({ texto: '', erro: false });
    setOcupado(true);
    const valores: ValoresExercicio = {
      catalogoId: base.catalogoId,
      nome: conferido.nome,
      equipamento,
      estabilidade,
      incremento: incrementoKg,
      principais: MUSCULOS_EXERCICIO.filter((m) => principais.has(m)),
      secundarios: MUSCULOS_EXERCICIO.filter((m) => secundarios.has(m) && !principais.has(m)),
    };
    try {
      const salvo = await gravar((db) =>
        salvarExercicio(
          db,
          {
            exercicioId: dados.exercicio?.id ?? idNovo,
            novo: !editando,
            valores,
            treinos: series,
            treinosOferecidos: dados.treinos.map((t) => t.id),
          },
          agora(),
        ),
      );
      aoSalvar(salvo.id);
    } catch (erro) {
      setOcupado(false);
      if (erro instanceof JaNoTreino) {
        setMensagem({
          texto:
            'Este exercício já é alternativa em um dos treinos marcados. Desmarque o treino, ou tire a alternativa em Ajustar.',
          erro: true,
        });
      } else if (erro instanceof NomeEmUso) {
        setErros({ nome: 'Já existe um exercício com este nome. Escolha outro nome.' });
        setMensagem({ texto: 'Há 1 campo para corrigir: Nome.', erro: true });
        nomeRef.current?.focus();
      } else {
        setMensagem({ texto: mensagemDoErro(erro, 'salvar o exercício'), erro: true });
      }
    }
  }

  async function confirmarExclusao(id: string): Promise<void> {
    setOcupado(true);
    try {
      await gravar((db) => excluirExercicio(db, id, agora()));
      aoExcluir();
    } catch (erro) {
      setOcupado(false);
      setExcluindo(false);
      setMensagem({ texto: mensagemDoErro(erro, 'excluir o exercício'), erro: true });
    }
  }

  const equipamentos: readonly Equipamento[] = EQUIPAMENTOS_CADASTRO.includes(equipamento)
    ? EQUIPAMENTOS_CADASTRO
    : [...EQUIPAMENTOS_CADASTRO, equipamento];

  return (
    <form
      className="catalogo-formulario"
      noValidate
      onSubmit={(evento) => {
        void aoEnviar(evento);
      }}
    >
      <Cartao>
        <div className="catalogo-campo">
          <label htmlFor={idNome} className="catalogo-campo__rotulo">
            Nome
          </label>
          <input
            ref={nomeRef}
            id={idNome}
            className="catalogo-campo__entrada"
            type="text"
            autoComplete="off"
            maxLength={MAX_NOME * 2}
            value={nome}
            required
            aria-required="true"
            aria-invalid={erros.nome !== undefined}
            aria-describedby={`${idNome}-ajuda${erros.nome === undefined ? '' : ` ${idNome}-erro`}`}
            onChange={(evento) => {
              setNome(evento.currentTarget.value);
            }}
          />
          <p id={`${idNome}-ajuda`} className="catalogo-campo__ajuda">
            {editando
              ? 'O histórico continua ligado a este exercício ao mudar o nome.'
              : 'Escreva como você chama o exercício. Dá para renomear depois.'}
          </p>
          {erros.nome !== undefined && (
            <p id={`${idNome}-erro`} className="catalogo-campo__erro">
              {erros.nome}
            </p>
          )}
        </div>
      </Cartao>

      <Cartao>
        <fieldset
          className="catalogo-grupo"
          aria-describedby={`${idMusculos}-ajuda${erros.musculos === undefined ? '' : ` ${idMusculos}-erro`}`}
        >
          <legend className="catalogo-campo__rotulo">Músculo principal</legend>
          <p id={`${idMusculos}-ajuda`} className="catalogo-campo__ajuda">
            Conta 1 série. É o que a fadiga e a pergunta de dor usam. Escolha pelo menos um.
          </p>
          <div className="catalogo-opcoes">
            {MUSCULOS_EXERCICIO.map((musculo, indice) => (
              <label key={musculo} className="catalogo-opcao">
                <input
                  ref={indice === 0 ? musculoRef : undefined}
                  type="checkbox"
                  checked={principais.has(musculo)}
                  aria-invalid={erros.musculos !== undefined}
                  onChange={() => {
                    marcarPrincipal(musculo);
                  }}
                />
                <span>{musculo === 'outros' ? 'Outros (não conta série)' : ROTULO_MUSCULO[musculo]}</span>
              </label>
            ))}
          </div>
          {erros.musculos !== undefined && (
            <p id={`${idMusculos}-erro`} className="catalogo-campo__erro">
              {erros.musculos}
            </p>
          )}
        </fieldset>

        <fieldset className="catalogo-grupo">
          <legend className="catalogo-campo__rotulo">Músculo secundário (opcional)</legend>
          <p className="catalogo-campo__ajuda">Conta meia série. Um músculo principal não pode ser secundário.</p>
          <div className="catalogo-opcoes">
            {MUSCULOS_EXERCICIO.map((musculo) => (
              <label key={musculo} className="catalogo-opcao">
                <input
                  type="checkbox"
                  checked={secundarios.has(musculo)}
                  disabled={principais.has(musculo)}
                  onChange={() => {
                    setSecundarios((atual) => alternar(atual, musculo));
                  }}
                />
                <span>{musculo === 'outros' ? 'Outros (não conta série)' : ROTULO_MUSCULO[musculo]}</span>
              </label>
            ))}
          </div>
        </fieldset>
      </Cartao>

      <Cartao>
        <fieldset className="catalogo-grupo">
          <legend className="catalogo-campo__rotulo">Equipamento</legend>
          <div className="catalogo-opcoes">
            {equipamentos.map((valor) => (
              <label key={valor} className="catalogo-opcao">
                <input
                  type="radio"
                  name={`${idBase}-equipamento`}
                  checked={equipamento === valor}
                  onChange={() => {
                    escolherEquipamento(valor);
                  }}
                />
                <span>{ROTULO_EQUIPAMENTO[valor]}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="catalogo-grupo">
          <legend className="catalogo-campo__rotulo">Estabilidade</legend>
          <p className="catalogo-campo__ajuda">Sugerida pelo equipamento; troque se quiser.</p>
          <div className="catalogo-opcoes">
            {ESTABILIDADES.map(({ valor, rotulo }) => (
              <label key={valor} className="catalogo-opcao">
                <input
                  type="radio"
                  name={`${idBase}-estabilidade`}
                  checked={estabilidade === valor}
                  onChange={() => {
                    estabilidadeEscolhida.current = true;
                    setEstabilidade(valor);
                  }}
                />
                <span>{rotulo}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="catalogo-campo">
          <label htmlFor={idIncremento} className="catalogo-campo__rotulo">
            Incremento de carga (kg)
          </label>
          <input
            ref={incrementoRef}
            id={idIncremento}
            className="catalogo-campo__entrada catalogo-campo__entrada--curta"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={incremento}
            required
            aria-required="true"
            aria-invalid={erros.incremento !== undefined}
            aria-describedby={`${idIncremento}-ajuda${erros.incremento === undefined ? '' : ` ${idIncremento}-erro`}`}
            onChange={(evento) => {
              setIncremento(evento.currentTarget.value);
            }}
          />
          <p id={`${idIncremento}-ajuda`} className="catalogo-campo__ajuda">
            Passo dos botões + e − e do arredondamento do Reduzir 5%. Padrão 2 kg.
          </p>
          {erros.incremento !== undefined && (
            <p id={`${idIncremento}-erro`} className="catalogo-campo__erro">
              {erros.incremento}
            </p>
          )}
        </div>
      </Cartao>

      <Cartao>
        <fieldset className="catalogo-grupo">
          <legend className="catalogo-campo__rotulo">Entra nos treinos</legend>
          {dados.treinos.length === 0 ? (
            <p className="catalogo-campo__ajuda">Não há treinos cadastrados.</p>
          ) : (
            <ul className="catalogo-treinos-lista">
              {dados.treinos.map((treino) => {
                const planejadas = series.get(treino.id);
                return (
                  <li key={treino.id} className="catalogo-treinos-lista__item">
                    <label className="catalogo-opcao">
                      <input
                        type="checkbox"
                        checked={planejadas !== undefined}
                        onChange={(evento) => {
                          marcarTreino(treino.id, evento.currentTarget.checked);
                        }}
                      />
                      <span className="catalogo-opcao__nome">{treino.nome}</span>
                    </label>
                    {planejadas !== undefined && (
                      <Stepper
                        rotulo={`Séries válidas em ${treino.nome}`}
                        valor={planejadas}
                        passo={1}
                        minimo={planejadas >= 1 ? 1 : 0}
                        maximo={Math.max(SERIES_MAXIMO, planejadas)}
                        onChange={(novo) => {
                          setSeries((atual) => new Map(atual).set(treino.id, novo));
                        }}
                      />
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </fieldset>
      </Cartao>

      <MensagemStatus mensagem={mensagem.texto} erro={mensagem.erro} />

      <div className="catalogo-formulario__acoes">
        <Botao type="submit" variante="primario" bloco disabled={ocupado}>
          {editando ? 'Salvar alterações' : 'Salvar exercício'}
        </Botao>
        {aoCancelar !== undefined && (
          <Botao bloco disabled={ocupado} onClick={aoCancelar}>
            Voltar
          </Botao>
        )}
        {dados.exercicio !== undefined && dados.exercicio !== null && (
          <Botao
            variante="texto-perigo"
            bloco
            disabled={ocupado}
            onClick={() => {
              setExcluindo(true);
            }}
          >
            Excluir exercício
          </Botao>
        )}
      </div>

      {excluindo && dados.exercicio !== undefined && dados.exercicio !== null && (
        <DialogoConfirmacao
          titulo="Excluir este exercício?"
          rotuloConfirmar="Excluir"
          perigo
          ocupado={ocupado}
          onConfirmar={() => {
            void confirmarExclusao(dados.exercicio?.id ?? '');
          }}
          onCancelar={() => {
            setExcluindo(false);
          }}
        >
          <p>
            {dados.exercicio.nome} some dos treinos e das listas. As séries já registradas continuam guardadas no
            histórico.
          </p>
        </DialogoConfirmacao>
      )}
    </form>
  );
}

interface Props {
  /** Presente = editar este exercício; ausente = cadastrar. */
  readonly exercicioId?: string | undefined;
  /** Treino já marcado ao cadastrar. */
  readonly treinoId?: string | undefined;
  /** Valores de partida (o exercício do catálogo ao tocar em Ajustar). */
  readonly inicial?: ValoresExercicio | undefined;
  /** Séries planejadas já marcadas no treino de origem (padrão 3; o "Ajustar" do catálogo leva a escolha). */
  readonly seriesIniciais?: number | undefined;
  /** Depois de salvar (recebe o id do exercício). */
  readonly aoSalvar: (exercicioId: string) => void;
  /** Depois de excluir (só em edição). */
  readonly aoExcluir?: (() => void) | undefined;
  /** Mostra o botão "Voltar" (desfaz o Ajustar). */
  readonly aoCancelar?: (() => void) | undefined;
}

/** Formulário de exercício: cadastro fora da lista, ajuste do que veio do catálogo e edição. */
export function FormularioExercicio({
  exercicioId,
  treinoId,
  inicial,
  seriesIniciais = SERIES_PADRAO,
  aoSalvar,
  aoExcluir,
  aoCancelar,
}: Props) {
  const leitura = useLeitura(`formulario:${exercicioId ?? 'novo'}`, (db) => lerFormulario(db, exercicioId));
  // Guarda a primeira leitura: depois de salvar ou excluir o formulário não pisca nem some.
  const [dados, setDados] = useState<DadosFormulario | null>(null);
  if (dados === null && leitura.estado === 'pronto') setDados(leitura.dados);

  if (dados === null) {
    return leitura.estado === 'erro' ? <MensagemStatus erro mensagem={leitura.mensagem} /> : <Carregando />;
  }
  if (dados.exercicio === null) {
    return <p className="texto-suave">Este exercício não existe mais. Volte e escolha outro.</p>;
  }
  return (
    <Campos
      dados={dados}
      inicial={inicial ?? null}
      treinoId={treinoId}
      seriesIniciais={seriesIniciais}
      aoSalvar={aoSalvar}
      aoExcluir={aoExcluir ?? semAcao}
      aoCancelar={aoCancelar}
    />
  );
}
