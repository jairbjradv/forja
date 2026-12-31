import { useId } from 'react';
import { GRUPOS_MUSCULARES, type NivelPrioridade } from '../../dados/tipos';
import { lerRecuperacao } from '../../recuperacao/leitura';
import {
  METAS,
  avaliarAlertas,
  painelSemanal,
  prioridadeDe,
  type Alertas as DadosAlertas,
  type PainelSemanal,
} from '../../regras/fadiga';
import { Carregando, Cartao, MensagemStatus, ROTULO_MUSCULO, useAgora, useLeitura } from '../../ui';
import { Alertas } from './Alertas';
import { ROTULO_NIVEL, ROTULO_SITUACAO, faixaDoNivel, seriesUteis } from './textos';
import './recuperacao.css';

interface Linha extends PainelSemanal {
  readonly nivel: NivelPrioridade;
  readonly meta_semanal: number;
}

interface DadosPainel {
  readonly linhas: readonly Linha[];
  readonly alertas: DadosAlertas;
}

/** null = data inválida no histórico. Só músculos já treinados ou com prioridade escolhida. */
async function lerPainel(db: IDBDatabase, agora: Date): Promise<DadosPainel | null> {
  const { historico, musculo_prioridade } = await lerRecuperacao(db);
  if (historico === null) return null;
  const linhas = GRUPOS_MUSCULARES.flatMap((musculo): Linha[] => {
    const prioridade = prioridadeDe(musculo, musculo_prioridade);
    const painel = painelSemanal(historico, prioridade, agora.getTime());
    const escolhido = musculo_prioridade.some((p) => p.musculo === musculo && !p.excluido);
    if (!escolhido && painel.dias_sem_estimulo === null) return [];
    return [{ ...painel, nivel: prioridade.nivel, meta_semanal: prioridade.meta_semanal }];
  });
  return { linhas, alertas: avaliarAlertas(historico, agora.getTime()) };
}

function Musculo(linha: Linha) {
  const { nivel, dias_sem_estimulo, dias_sem_estimulo_agora } = linha;
  return (
    <li className="recuperacao__item">
      <div className="recuperacao__linha">
        <h3 className="recuperacao__subtitulo">{ROTULO_MUSCULO[linha.musculo]}</h3>
        <strong className="recuperacao__estado">{ROTULO_SITUACAO[linha.situacao]}</strong>
      </div>
      <p className="recuperacao__texto">
        {ROTULO_NIVEL[nivel]}: {seriesUteis(linha.series_uteis)} (meta {linha.meta_semanal}, faixa{' '}
        {faixaDoNivel(nivel)}).
      </p>
      <p className="recuperacao__texto">
        Treinado {linha.frequencia}× (meta {METAS[nivel].frequencia}×).{' '}
        {dias_sem_estimulo === null ? 'Nunca treinado.' : `Dias sem estímulo na semana: ${String(dias_sem_estimulo)}.`}
      </p>
      {linha.avisar_sem_estimulo && (
        <p className="texto-aviso recuperacao__texto">
          {dias_sem_estimulo_agora === 1 ? '1 dia' : `${String(dias_sem_estimulo_agora)} dias`} sem estímulo: já dá para
          treinar de novo.
        </p>
      )}
    </li>
  );
}

/** O que foi feito nos últimos 7 dias, por músculo, e os sinais de atenção. */
export function Painel() {
  const agora = useAgora();
  const idTitulo = useId();
  const leitura = useLeitura('painel', (db) => lerPainel(db, agora()));
  return (
    <section aria-labelledby={idTitulo} className="pilha">
      <h2 id={idTitulo} className="secao__titulo">
        Feito nos últimos 7 dias
      </h2>
      {leitura.estado === 'carregando' && <Carregando />}
      {leitura.estado === 'erro' && <MensagemStatus erro mensagem={leitura.mensagem} />}
      {leitura.estado === 'pronto' &&
        (leitura.dados === null ? (
          <p className="texto-aviso">Há uma data inválida no histórico: não dá para calcular o painel.</p>
        ) : (
          <>
            <Alertas alertas={leitura.dados.alertas} />
            {leitura.dados.linhas.length === 0 ? (
              <p className="texto-suave">Registre séries para ver o que já foi feito.</p>
            ) : (
              <Cartao>
                <ul className="recuperacao__lista">
                  {leitura.dados.linhas.map((linha) => (
                    <Musculo key={linha.musculo} {...linha} />
                  ))}
                </ul>
              </Cartao>
            )}
            <p className="texto-suave">
              Série útil: série válida feita perto da falha (sobrando até 2 repetições). Com 3 sobrando, vale meia.
            </p>
          </>
        ))}
    </section>
  );
}
