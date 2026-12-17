import { useId } from 'react';
import {
  Botao,
  CabecalhoTela,
  Carregando,
  Cartao,
  DIA_SEMANA_LONGO,
  Link,
  MensagemStatus,
  avisarMudanca,
  ROTULO_MUSCULO,
  iniciais,
  rotuloDias,
  segmento,
  useAgora,
  useLeitura,
} from '../../ui';
import { lerInicio, situacaoDoBackup, type DadosInicio, type ResumoTreino } from './dados';

const formatoDia = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });

function primeiraMaiuscula(texto: string): string {
  return texto.charAt(0).toLocaleUpperCase('pt-BR') + texto.slice(1);
}

function textoExercicios(n: number): string {
  return n === 1 ? '1 exercício' : `${String(n)} exercícios`;
}

function textoMusculos(resumo: ResumoTreino): string {
  return resumo.musculos.length === 0
    ? 'Sem exercícios ainda'
    : resumo.musculos.map((m) => ROTULO_MUSCULO[m]).join(', ');
}

/** "feito", "em andamento" ou "hoje": sempre em texto, nunca só cor. */
function situacao(resumo: ResumoTreino, ehHoje: boolean): string | null {
  if (resumo.emAndamento) return 'em andamento';
  if (resumo.feitoNaSemana) return 'feito';
  return ehHoje ? 'hoje' : null;
}

function CartaoDeHoje({ dados }: { readonly dados: DadosInicio }) {
  const idTitulo = useId();
  const { hoje, proximo } = dados;

  if (hoje === undefined) {
    return (
      <Cartao como="section" aria-labelledby={idTitulo}>
        <h2 id={idTitulo} className="cartao__titulo">
          {proximo === undefined ? 'Nenhum treino cadastrado' : 'Hoje é descanso'}
        </h2>
        {proximo !== undefined && (
          <>
            <p className="cartao__texto">
              Próximo treino: {proximo.resumo.treino.nome} ·{' '}
              {proximo.emDias === 1 ? 'amanhã' : (DIA_SEMANA_LONGO[proximo.diaSemana] ?? '')}
            </p>
            <Link para={`/treino/${segmento(proximo.resumo.treino.id)}`} className="botao botao--secundario botao--bloco">
              Ver {proximo.resumo.treino.nome}
            </Link>
          </>
        )}
      </Cartao>
    );
  }

  const id = segmento(hoje.treino.id);
  const vazio = hoje.exercicios === 0;
  const concluido = hoje.concluidoHoje && !hoje.emAndamento && !vazio;

  if (concluido) {
    // Treino do dia já feito: estado concluído, e refazer é uma ação secundária.
    return (
      <Cartao como="section" aria-labelledby={idTitulo}>
        <p className="cartao__etiqueta">{hoje.treino.nome}</p>
        <h2 id={idTitulo} className="cartao__titulo">
          Treino concluído hoje
        </h2>
        <p className="cartao__texto">Bom trabalho. Se quiser treinar de novo, é só começar outra sessão.</p>
        <Link para={`/treino/${id}/checkin`} className="botao botao--secundario botao--bloco">
          Começar de novo
        </Link>
      </Cartao>
    );
  }

  const acao = hoje.emAndamento
    ? { rotulo: 'Continuar treino', para: `/treino/${id}` }
    : vazio
      ? { rotulo: 'Montar treino', para: `/treino/${id}` }
      : { rotulo: 'Começar treino', para: `/treino/${id}/checkin` };

  return (
    <Cartao variante="destaque" como="section" aria-labelledby={idTitulo}>
      <p className="cartao__etiqueta">Treino de hoje</p>
      <h2 id={idTitulo} className="cartao__titulo">
        {hoje.treino.nome}
      </h2>
      <p className="cartao__texto">
        {hoje.emAndamento
          ? 'Treino em andamento'
          : vazio
            ? 'Este treino ainda não tem exercícios.'
            : `${textoExercicios(hoje.exercicios)} · você escolhe a ordem`}
      </p>
      <Link para={acao.para} className="botao botao--claro botao--bloco">
        {acao.rotulo}
      </Link>
    </Cartao>
  );
}

function AvisoBackup({ dados }: { readonly dados: DadosInicio }) {
  const backup = situacaoDoBackup(dados.ultimoBackupEm, dados.lembreteDias, dados.agora);
  if (!backup.atrasado) return null;
  const texto =
    backup.dias === null
      ? 'Você ainda não fez backup. Se o celular for perdido, os treinos se perdem junto.'
      : `Faz ${String(backup.dias)} ${backup.dias === 1 ? 'dia' : 'dias'} sem backup. Se o celular for perdido, os treinos desde então se perdem junto.`;
  return (
    <Cartao variante="aviso" como="section" aria-label="Lembrete de backup">
      <p className="cartao__texto">{texto}</p>
      <Link para="/ajustes" className="botao botao--secundario">
        Fazer backup
      </Link>
    </Cartao>
  );
}

function ListaDeTreinos({ dados }: { readonly dados: DadosInicio }) {
  const idTitulo = useId();
  return (
    <section aria-labelledby={idTitulo} className="secao">
      <h2 id={idTitulo} className="secao__titulo">
        Meus treinos
      </h2>
      <ul className="lista-cartoes">
        {dados.resumos.map((resumo) => {
          const ehHoje = dados.hoje?.treino.id === resumo.treino.id;
          const estado = situacao(resumo, ehHoje);
          return (
            <li key={resumo.treino.id}>
              <Link
                para={`/treino/${segmento(resumo.treino.id)}`}
                className={`item-treino${ehHoje ? ' item-treino--hoje' : ''}`}
              >
                <span className="item-treino__selo" aria-hidden="true">
                  {iniciais(resumo.treino.nome)}
                </span>
                <span className="item-treino__texto">
                  <span className="item-treino__nome">{resumo.treino.nome}</span>
                  <span className="item-treino__detalhe">
                    {[rotuloDias(resumo.treino.dias_semana), textoMusculos(resumo)].filter(Boolean).join(' · ')}
                  </span>
                </span>
                {estado !== null && <span className="item-treino__estado">{estado}</span>}
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Início: treino de hoje, aviso de backup e a lista Meus treinos. */
export function TelaInicio() {
  const agora = useAgora();
  const leitura = useLeitura('inicio', (db) => lerInicio(db, agora()));
  const dia = primeiraMaiuscula(formatoDia.format(agora()));

  return (
    <>
      <CabecalhoTela sobretitulo={dia} titulo="Bora treinar" />
      {leitura.estado === 'carregando' && <Carregando />}
      {leitura.estado === 'erro' && (
        <div className="pilha">
          <MensagemStatus erro mensagem={leitura.mensagem} />
          <Botao variante="primario" onClick={avisarMudanca}>
            Tentar de novo
          </Botao>
        </div>
      )}
      {leitura.estado === 'pronto' && (
        <div className="pilha">
          <CartaoDeHoje dados={leitura.dados} />
          <AvisoBackup dados={leitura.dados} />
          <ListaDeTreinos dados={leitura.dados} />
        </div>
      )}
    </>
  );
}
