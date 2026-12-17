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

// ─── Tolerância a erro de digitação ("Forxige" → Forxiga) ────────────────────

export const semAcento = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Distância de edição (Levenshtein) entre duas palavras. */
function distancia(a: string, b: string): number {
  const linha = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let anterior = linha[0];
    linha[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const guardado = linha[j];
      linha[j] = Math.min(linha[j] + 1, linha[j - 1] + 1, anterior + (a[i - 1] === b[j - 1] ? 0 : 1));
      anterior = guardado;
    }
  }
  return linha[b.length];
}

/**
 * Mesma palavra com erro de digitação? Igual sempre vale; com 5 a 6 letras
 * aceita 1 letra errada, com 7 ou mais aceita 2. Palavras curtas só se iguais.
 */
export function parecido(digitada: string, certa: string): boolean {
  const a = semAcento(digitada);
  const b = semAcento(certa);
  if (a === b) return true;
  const menor = Math.min(a.length, b.length);
  if (menor < 5) return false;
  return distancia(a, b) <= (menor >= 7 ? 2 : 1);
}
