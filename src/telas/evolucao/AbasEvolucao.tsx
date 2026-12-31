import { Link, useCaminho } from '../../ui';
import './evolucao.css';

const ABAS = [
  { rotulo: 'Cargas', para: '/evolucao' },
  { rotulo: 'Peso corporal', para: '/evolucao/peso' },
  { rotulo: 'Medidas', para: '/evolucao/medidas' },
] as const;

/** As três partes da Evolução. */
export function AbasEvolucao() {
  const caminho = useCaminho();
  return (
    <nav className="evo-abas" aria-label="Evolução">
      {ABAS.map((aba) => (
        <Link key={aba.para} para={aba.para} className="evo-abas__item" {...(caminho === aba.para ? { 'aria-current': 'page' as const } : {})}>
          {aba.rotulo}
        </Link>
      ))}
    </nav>
  );
}
