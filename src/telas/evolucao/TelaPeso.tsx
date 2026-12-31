import { CabecalhoTela, Carregando, MensagemStatus, useLeitura } from '../../ui';
import { AbasEvolucao } from './AbasEvolucao';
import { PESO } from './contas';
import { lerPeso } from './dados';
import { Historico, NovoRegistro } from './Registros';

/** Evolução · Peso corporal. */
export function TelaPeso() {
  const leitura = useLeitura('evolucao-peso', lerPeso);
  return (
    <>
      <CabecalhoTela titulo="Peso corporal" sobretitulo="Evolução" voltarPara="/" voltarRotulo="Início" />
      <AbasEvolucao />
      <NovoRegistro grandeza={PESO} />
      {leitura.estado === 'carregando' && <Carregando />}
      {leitura.estado === 'erro' && <MensagemStatus erro mensagem={leitura.mensagem} />}
      {leitura.estado === 'pronto' && (
        <Historico
          grandeza={PESO}
          titulo="Histórico do peso"
          registros={leitura.dados.map((r) => ({ id: r.id, data: r.data, valor: r.kg, tipo: null }))}
        />
      )}
    </>
  );
}
