import { CabecalhoTela, Carregando, Cartao, MensagemStatus, ROTULO_MUSCULO, useLeitura } from '../../ui';
import { NavRecuperacao } from '../recuperacao/NavRecuperacao';
import { Painel } from '../recuperacao/Painel';
import { lerVolume } from './dados';
import './volume.css';

const numero = (n: number): string => n.toLocaleString('pt-BR');

/** Painel da semana (feito) e séries planejadas por semana, por grupo muscular. */
export function TelaVolume() {
  const leitura = useLeitura('volume', lerVolume);
  return (
    <>
      <CabecalhoTela
        titulo="Volume semanal"
        voltarPara="/"
        voltarRotulo="Início"
        subtitulo="O que você fez e o que está planejado."
      />
      <NavRecuperacao atual="/volume" />
      <Painel />
      <h2 className="secao__titulo">Planejado nos treinos</h2>
      <p className="texto-suave">Séries válidas planejadas por semana, somando os seus treinos.</p>
      {leitura.estado === 'carregando' && <Carregando />}
      {leitura.estado === 'erro' && <MensagemStatus erro mensagem={leitura.mensagem} />}
      {leitura.estado === 'pronto' &&
        (leitura.dados.musculos.length === 0 ? (
          <p className="texto-suave">Adicione exercícios aos treinos para ver o volume.</p>
        ) : (
          <>
            <Cartao>
              <table className="volume">
                <caption className="visualmente-oculto">Séries por semana em cada grupo muscular</caption>
                <thead>
                  <tr>
                    <th scope="col">Músculo</th>
                    <th scope="col">Diretas</th>
                    <th scope="col">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {leitura.dados.musculos.map((v) => (
                    <tr key={v.musculo}>
                      <th scope="row">{ROTULO_MUSCULO[v.musculo]}</th>
                      <td>{numero(v.diretas)}</td>
                      <td>{numero(v.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Cartao>
            <p className="texto-suave">
              Diretas: o músculo é o principal do exercício. Total: soma metade das séries em que ele é secundário.
              {leitura.dados.semDia && ' Treino sem dia marcado conta uma vez por semana.'}
            </p>
          </>
        ))}
    </>
  );
}
