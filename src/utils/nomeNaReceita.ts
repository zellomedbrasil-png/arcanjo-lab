import type { MedicamentoReceita } from '../store/useReceitaStore';

type ComNome = Pick<MedicamentoReceita, 'principioAtivo' | 'nomeDigitado'> & { nomeComercial?: string };

/**
 * Nome que aparece na tela e no impresso. Prescrito pela marca, sai a marca:
 * o sistema não troca o nome comercial pelo genérico.
 */
export const nomeNaReceita = (m: ComNome) =>
  (m.nomeComercial || '').trim() || m.principioAtivo || m.nomeDigitado;

/** "Losartana Potássica 50mg" → "50mg"; combinações saem "200mcg + 6mcg". */
export function concentracaoDe(principioAtivo: string): string {
  const achados = principioAtivo.match(/\d+(?:[.,]\d+)?\s*(?:mg|mcg|µg|g|ml|UI|%)(?:\s*\/\s*(?:ml|g|dose|gota|jato))?/gi);
  return achados ? achados.map((a) => a.replace(/\s+/g, '')).join(' + ') : '';
}

/** Marca do catálogo + concentração da dose escolhida ("Cozaar 50mg"). */
export const nomeComercialDaDose = (marca: string, principioAtivo: string) =>
  `${marca} ${concentracaoDe(principioAtivo)}`.trim();
