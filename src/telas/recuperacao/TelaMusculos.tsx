import { lerRecuperacao } from '../../recuperacao/leitura';
import { recuperacaoDeTodos, type Recuperacao } from '../../regras/fadiga';
import {
  BarraProgresso,
  CabecalhoTela,
  Carregando,
  Cartao,
  MensagemStatus,
  ROTULO_MUSCULO,
  useAgora,
  useLeitura,
} from '../../ui';
import { NavRecuperacao } from './NavRecuperacao';
import { ROTULO_ESTADO, textoEspera } from './textos';
import './recuperacao.css';

/** Mais cansado primeiro; null = data inválida no histórico. */
async function lerMusculos(db: IDBDatabase, agora: Date): Promise<Recuperacao[] | null> {
  const { historico, calibracao_musculo } = await lerRecuperacao(db);
  if (historico === null) return null;
  return recuperacaoDeTodos(historico, calibracao_musculo, agora.getTime()).sort((a, b) => b.fadiga - a.fadiga);
}

function Musculo({ musculo, fadiga, estado, horas_ate_pronto, ultima_ms }: Recuperacao) {
  const nome = ROTULO_MUSCULO[musculo];
  const cansaco = Math.round(fadiga * 100);
  return (
    <li className={`recuperacao__item recuperacao__item--${estado}`}>
      <div className="recuperacao__linha">
        <h2 className="recuperacao__subtitulo">{nome}</h2>
        <strong className="recuperacao__estado">{ROTULO_ESTADO[estado]}</strong>
      </div>
      <BarraProgresso valor={cansaco} maximo={100} rotulo={`Cansaço de ${nome}`} />
      <p className="recuperacao__texto">
        {ultima_ms === null
          ? 'Sem treino recente.'
          : `Cansaço ${String(cansaco)}%. ${
              estado === 'pronto' ? 'Pode treinar.' : `Pronto de novo em ${textoEspera(horas_ate_pronto)}.`
            }`}
      </p>
    </li>
  );
}

/** Recuperação de cada músculo, calculada das séries registradas. */
export function TelaMusculos() {
  const agora = useAgora();
  const leitura = useLeitura('musculos', (db) => lerMusculos(db, agora()));
  return (
    <>
      <CabecalhoTela titulo="Músculos" voltarPara="/" subtitulo="Quanto cada músculo já se recuperou." />
      <NavRecuperacao atual="/musculos" />
      {leitura.estado === 'carregando' && <Carregando />}
      {leitura.estado === 'erro' && <MensagemStatus erro mensagem={leitura.mensagem} />}
      {leitura.estado === 'pronto' &&
        (leitura.dados === null ? (
          <p className="texto-aviso">Há uma data inválida no histórico: não dá para calcular a recuperação.</p>
        ) : (
          <Cartao>
            <ul className="recuperacao__lista">
              {leitura.dados.map((r) => (
                <Musculo key={r.musculo} {...r} />
              ))}
            </ul>
          </Cartao>
        ))}
      <p className="texto-suave">É uma estimativa: o app ajusta o tempo de cada músculo conforme o seu desempenho.</p>
    </>
  );
}
