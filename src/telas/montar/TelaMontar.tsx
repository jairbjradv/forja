/**
 * "Montar meu treino" (`#/montar`): boas-vindas com o perfil e, na sequência, o
 * treino sugerido para conferir antes de criar. "Quero montar o meu" só guarda o
 * perfil e volta ao Início.
 */
import { useState } from 'react';
import { carregarCatalogo } from '../../catalogo/carregar';
import { MAX_ENFASES, MIN_DIAS_PERFIL } from '../../dados/esquema';
import {
  GRUPOS_MUSCULARES,
  type DiaSemana,
  type GrupoMuscular,
  type NivelExperiencia,
  type PreferenciaEquipamento,
} from '../../dados/tipos';
import { MAX_GRUPOS_EM_FOCO, avisarFocoDemais, type DadosPrioridade } from '../../regras/fadiga';
import { TETO_SESSAO_PADRAO } from '../../regras/fadiga/parametros';
import {
  TETO_SERIES_SESSAO,
  abaixoDaMeta,
  montarPlano,
  nivelDaExperiencia,
  temTreinoCurto,
  type TreinoPlano,
} from '../../regras/plano/montar';
import { aplicarEnfases, prioridadePadrao } from '../../regras/plano/prioridades';
import {
  Botao,
  CabecalhoTela,
  Carregando,
  Cartao,
  DIA_SEMANA_ABREV,
  DIA_SEMANA_LONGO,
  Link,
  MensagemStatus,
  OpcoesRadio,
  ROTULO_MUSCULO,
  mensagemDoErro,
  navegar,
  useAgora,
  useGravar,
  useLeitura,
  type Opcao,
} from '../../ui';
import { DIAS_NA_ORDEM } from '../treino/gerenciar';
import { DIAS_PADRAO, lerMontagem, salvarMontagem, type DadosMontagem, type Escolhas } from './dados';
import '../treino/treino-form.css';
import './montar.css';

const NIVEIS: readonly Opcao<NivelExperiencia>[] = [
  { valor: 'iniciante', rotulo: 'Iniciante' },
  { valor: 'intermediario', rotulo: 'Intermediário' },
  { valor: 'avancado', rotulo: 'Avançado' },
];

const EQUIPAMENTOS_PREFERIDOS: readonly Opcao<PreferenciaEquipamento>[] = [
  { valor: 'tanto_faz', rotulo: 'Tanto faz' },
  { valor: 'maquina', rotulo: 'Máquinas' },
  { valor: 'livre', rotulo: 'Pesos livres' },
  { valor: 'barra', rotulo: 'Barra' },
];

function alternar<T>(conjunto: ReadonlySet<T>, item: T): Set<T> {
  const novo = new Set(conjunto);
  if (!novo.delete(item)) novo.add(item);
  return novo;
}

const numero = new Intl.NumberFormat('pt-BR');

interface PropsSugestao {
  readonly plano: readonly TreinoPlano[];
  readonly enfases: readonly GrupoMuscular[];
  readonly prioridades: readonly DadosPrioridade[];
  readonly jaTemTreino: boolean;
}

/** O que vem da tela de prioridade e vale mesmo sem marcar aqui. */
function PrioridadesGravadas({
  prioridades,
  enfases,
}: {
  readonly prioridades: readonly DadosPrioridade[];
  readonly enfases: ReadonlySet<GrupoMuscular>;
}) {
  const fora = prioridades.filter((p) => !enfases.has(p.musculo) && p.nivel !== prioridadePadrao(p.musculo).nivel);
  const grupos = (
    [
      ['foco', 'Foco'],
      ['desenvolvimento', 'Desenvolvimento'],
      ['manutencao', 'Manutenção'],
    ] as const
  ).flatMap(([nivel, rotulo]) => {
    const nomes = fora.filter((p) => p.nivel === nivel).map((p) => ROTULO_MUSCULO[p.musculo]);
    return nomes.length === 0 ? [] : [`${rotulo}: ${nomes.join(', ')}`];
  });
  if (grupos.length === 0) return null;
  return (
    <>
      <p className="treino-form__ajuda">Já valem, pela tela de prioridade. {grupos.join('. ')}.</p>
      <Link para="/prioridade" className="botao botao--texto">
        Mudar na tela de prioridade
      </Link>
    </>
  );
}

function Sugestao({ plano, enfases, prioridades, jaTemTreino }: PropsSugestao) {
  const faltas = abaixoDaMeta(plano, enfases, prioridades);
  const curto = temTreinoCurto(plano);
  return (
    <>
      <p className="texto-suave">
        Faça cada série válida perto da falha, sobrando no máximo 2 repetições. Aquecimento não entra na conta. Depois de
        criar, você pode mudar o que quiser.
      </p>
      {jaTemTreino && (
        <Cartao variante="aviso">
          <p className="cartao__texto">
            Seus treinos atuais não são apagados nem alterados: estes entram como treinos novos. Se dois caírem no mesmo
            dia, tire o dia do antigo em “Editar nome e dias”.
          </p>
        </Cartao>
      )}
      {curto && (
        <Cartao variante="aviso">
          <p className="cartao__texto">
            Algum treino ficou com poucos exercícios. Com menos dias (4, por exemplo) cada ida rende mais: toque em
            “Voltar e ajustar”.
          </p>
        </Cartao>
      )}
      {faltas.length > 0 && (
        <Cartao variante="aviso" como="section">
          <h2 className="cartao__titulo">Abaixo da meta</h2>
          <p className="cartao__texto">
            Não coube tudo: cada treino tem no máximo {TETO_SERIES_SESSAO} séries, e {TETO_SESSAO_PADRAO} por músculo.{' '}
            {curto ? 'Menos prioridades ajudam.' : 'Mais dias ou menos prioridades ajudam.'}
          </p>
          <ul className="montar__exercicios">
            {faltas.map(({ musculo, series, meta }) => (
              <li key={musculo}>
                <span>{ROTULO_MUSCULO[musculo]}</span>
                <span className="montar__series">
                  {numero.format(series)} de {meta} séries na semana
                </span>
              </li>
            ))}
          </ul>
        </Cartao>
      )}
      {plano.map((treino) => (
        <Cartao key={treino.nome} como="section">
          <p className="cartao__etiqueta">{DIA_SEMANA_LONGO[treino.dia]}</p>
          <h2 className="cartao__titulo">{treino.nome}</h2>
          <ul className="montar__exercicios">
            {treino.linhas.map((linha) => (
              <li key={linha.entrada.i}>
                <span>{linha.entrada.p}</span>
                <span className="montar__series">{linha.series} séries</span>
              </li>
            ))}
          </ul>
        </Cartao>
      ))}
    </>
  );
}

function Montagem({ dados }: { readonly dados: DadosMontagem }) {
  const agora = useAgora();
  const gravar = useGravar();
  const { perfil, temTreinoMontado } = dados;
  // A ênfase que a pessoa depois tirou do Foco na tela de prioridade volta desmarcada.
  const [enfasesIniciais] = useState<readonly GrupoMuscular[]>(() =>
    (perfil?.enfases ?? []).filter((m) =>
      dados.prioridades.every((p) => p.musculo !== m || p.nivel === 'foco'),
    ),
  );
  const [nivel, setNivel] = useState<NivelExperiencia>(perfil?.nivel ?? 'iniciante');
  const [enfases, setEnfases] = useState<ReadonlySet<GrupoMuscular>>(new Set(enfasesIniciais));
  const [dias, setDias] = useState<ReadonlySet<DiaSemana>>(new Set(perfil?.dias_semana ?? DIAS_PADRAO));
  const [equipamento, setEquipamento] = useState<PreferenciaEquipamento>(perfil?.equipamento ?? 'tanto_faz');
  const [plano, setPlano] = useState<readonly TreinoPlano[] | null>(null);
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);

  const poucosDias = dias.size < MIN_DIAS_PERFIL;
  const iguais = (a: ReadonlySet<unknown>, b: readonly unknown[]): boolean => a.size === b.length && b.every((x) => a.has(x));
  const alterado =
    nivel !== (perfil?.nivel ?? 'iniciante') ||
    equipamento !== (perfil?.equipamento ?? 'tanto_faz') ||
    !iguais(enfases, enfasesIniciais) ||
    !iguais(dias, perfil?.dias_semana ?? DIAS_PADRAO);
  // Como as prioridades ficam ao gravar estas ênfases: a sugestão usa o mesmo.
  const { efetivas } = aplicarEnfases([...enfases], dados.prioridades, perfil?.antes_das_enfases ?? []);
  const escolhas = (): Escolhas => ({
    nivel,
    enfases: GRUPOS_MUSCULARES.filter((m) => enfases.has(m)),
    dias_semana: DIAS_NA_ORDEM.filter((d) => dias.has(d)),
    equipamento,
  });

  async function executar(acao: () => Promise<void>, oQue: string): Promise<void> {
    setErro('');
    setOcupado(true);
    try {
      await acao();
    } catch (falha) {
      setErro(mensagemDoErro(falha, oQue));
    }
    setOcupado(false);
  }

  async function sugerir(): Promise<void> {
    if (poucosDias) {
      setErro(`Marque pelo menos ${String(MIN_DIAS_PERFIL)} dias da semana.`);
      return;
    }
    await executar(async () => {
      const catalogo = await carregarCatalogo();
      const { dias_semana, ...resto } = escolhas();
      // Refazer com a mesma experiência mantém o nível de treino já alcançado.
      const nivel_plano = perfil?.nivel === nivel ? perfil.nivel_plano : nivelDaExperiencia(nivel);
      setPlano(montarPlano({ ...resto, dias_semana, nivel_plano, prioridades: efetivas }, catalogo));
    }, 'montar o treino');
  }

  async function concluir(sugerido: readonly TreinoPlano[] | null): Promise<void> {
    await executar(async () => {
      // Montar o próprio não exige nada: sem resposta alterada (ou sem os dias), não grava perfil.
      if (sugerido !== null || (alterado && !poucosDias)) {
        await gravar((db) => salvarMontagem(db, escolhas(), sugerido, agora()));
      }
      navegar('/', { substituir: true });
    }, 'salvar o treino');
  }

  if (plano !== null) {
    return (
      <>
        <CabecalhoTela key="sugestao" titulo="Treino sugerido" />
        <Sugestao plano={plano} enfases={escolhas().enfases} prioridades={efetivas} jaTemTreino={temTreinoMontado} />
        <MensagemStatus erro mensagem={erro} />
        <Botao
          variante="primario"
          bloco
          disabled={ocupado}
          onClick={() => {
            void concluir(plano);
          }}
        >
          Criar estes treinos
        </Botao>
        <Botao
          variante="texto"
          bloco
          disabled={ocupado}
          onClick={() => {
            setPlano(null);
          }}
        >
          Voltar e ajustar
        </Botao>
      </>
    );
  }

  const cheio = enfases.size >= MAX_ENFASES;
  return (
    <div className="montar">
      <CabecalhoTela
        key="perfil"
        titulo="Montar meu treino"
        subtitulo="Responda quatro perguntas e receba uma sugestão, ou monte o seu."
        voltarPara="/"
      />
      <Cartao>
        <OpcoesRadio legenda="Seu nível" opcoes={NIVEIS} valor={nivel} onChange={setNivel} />
      </Cartao>
      <Cartao>
        <fieldset className="treino-form__grupo">
          <legend className="treino-form__rotulo">O que quer priorizar (opcional)</legend>
          <p className="treino-form__ajuda">Até {MAX_ENFASES} músculos. Eles ganham mais séries.</p>
          <div className="montar__musculos">
            {GRUPOS_MUSCULARES.map((musculo) => (
              <label key={musculo} className="treino-form__dia">
                <input
                  type="checkbox"
                  checked={enfases.has(musculo)}
                  disabled={cheio && !enfases.has(musculo)}
                  onChange={() => {
                    setEnfases((atual) => alternar(atual, musculo));
                  }}
                />
                <span>{ROTULO_MUSCULO[musculo]}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <PrioridadesGravadas prioridades={efetivas} enfases={enfases} />
        {avisarFocoDemais(efetivas.map((p) => ({ nivel: p.nivel, excluido: false }))) && (
          <p className="texto-aviso">
            Há mais de {MAX_GRUPOS_EM_FOCO} músculos em Foco: não vai caber tudo. Escolha poucos.
          </p>
        )}
      </Cartao>
      <Cartao>
        <fieldset className="treino-form__grupo">
          <legend className="treino-form__rotulo">Em quais dias vai treinar</legend>
          <p className="treino-form__ajuda">De 2 a 7 dias.</p>
          <div className="treino-form__dias">
            {DIAS_NA_ORDEM.map((dia) => (
              <label key={dia} className="treino-form__dia">
                <input
                  type="checkbox"
                  checked={dias.has(dia)}
                  aria-label={DIA_SEMANA_LONGO[dia] ?? ''}
                  onChange={() => {
                    setDias((atual) => alternar(atual, dia));
                    setErro('');
                  }}
                />
                <span aria-hidden="true">{DIA_SEMANA_ABREV[dia]}</span>
              </label>
            ))}
          </div>
        </fieldset>
      </Cartao>
      <Cartao>
        <OpcoesRadio
          legenda="Equipamento preferido"
          dica="Quando não houver opção desse tipo, entra a melhor que existir."
          opcoes={EQUIPAMENTOS_PREFERIDOS}
          valor={equipamento}
          onChange={setEquipamento}
        />
      </Cartao>
      <MensagemStatus erro mensagem={erro} />
      <Botao
        variante="primario"
        bloco
        disabled={ocupado}
        onClick={() => {
          void sugerir();
        }}
      >
        Montar para mim
      </Botao>
      <Botao
        variante="secundario"
        bloco
        disabled={ocupado}
        onClick={() => {
          void concluir(null);
        }}
      >
        Quero montar o meu
      </Botao>
      {!temTreinoMontado && (
        <Link para="/ajustes" className="botao botao--texto">
          Já tenho um backup
        </Link>
      )}
    </div>
  );
}

export function TelaMontar() {
  const leitura = useLeitura('montar', lerMontagem);
  // Guarda a primeira leitura: depois de salvar o formulário não pisca.
  const [dados, setDados] = useState<DadosMontagem | null>(null);
  if (dados === null && leitura.estado === 'pronto') setDados(leitura.dados);

  if (dados !== null) return <Montagem dados={dados} />;
  return leitura.estado === 'erro' ? <MensagemStatus erro mensagem={leitura.mensagem} /> : <Carregando />;
}
