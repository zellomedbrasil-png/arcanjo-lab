// src/services/groqManipulado.ts
// IA para manipulados: (1) converte texto colado em fórmulas editáveis;
// (2) ajusta uma fórmula existente a partir de um pedido em português.
//
// A IA só estrutura e sugere. O tipo de receita (1 ou 2 vias) continua vindo
// do acervo em src/data/ativosManipulados.ts — nunca da resposta da IA.

import { callAI } from '../config/gemini';
import { extractJson } from '../lib/formatters';
import { acharAtivo, getAtivo, type UnidadeDose } from '../data/ativosManipulados';
import type { ComponenteFormula, FormaFarmaceutica } from '../data/formulasManipuladas';

const FORMAS: FormaFarmaceutica[] = ['CAPSULA', 'SACHE', 'SOLUCAO_ORAL', 'CREME', 'GEL'];
const UNIDADES: UnidadeDose[] = ['mg', 'mcg', 'g', 'UI', 'mL', 'UFC', '%'];

const FORMATO_JSON = `{
  "formulas": [
    {
      "nome": "Nome da fórmula, exatamente como o médico escreveu (se não houver, crie um nome curto pela indicação)",
      "forma": "CAPSULA | SACHE | SOLUCAO_ORAL | CREME | GEL (gotas, xarope e solução = SOLUCAO_ORAL; pó, doses diluídas em água e sachê = SACHE)",
      "componentes": [
        { "nome": "Nome do ativo em português, sem dose (ex: Vitamina D3, Lactobacillus plantarum)", "dose": 2000, "unidade": "mg | mcg | g | UI | mL | UFC | %" }
      ],
      "quantidade": "Quantidade a aviar (ex: 30 sachês, 60 cápsulas, 1 frasco de 30 mL)",
      "posologia": "Instrução ao paciente em frase completa (ex: Tomar 2 cápsulas por via oral 30 minutos antes de dormir.)",
      "indicacao": "Para que serve, em uma frase curta"
    }
  ],
  "alertas": ["Problemas de dose, interação ou viabilidade farmacotécnica que o médico deve ver. Vazio se nada relevante."]
}`;

const REGRAS = `REGRAS:
- "dose" é SEMPRE número puro, por tomada. Bilhões de UFC viram número inteiro (5 bi UFC = 5000000000, unidade "UFC").
- "µg" vira "mcg". Não invente ativos, doses ou quantidades que não estejam no texto, exceto quando o pedido mandar.
- Se a quantidade não estiver no texto, deduza de 30 dias de uso pela posologia.
- Responda APENAS o JSON, sem markdown.`;

const SYSTEM_INTERPRETAR = `Você é farmacêutico de manipulação e organiza prescrições de fórmulas manipuladas para um médico brasileiro.
Recebe um texto colado (pode ter várias fórmulas, numeração, pontilhados, marcadores) e devolve cada fórmula estruturada.

FORMATO:
${FORMATO_JSON}

${REGRAS}`;

const SYSTEM_AJUSTAR = `Você é farmacêutico de manipulação e ajusta uma fórmula manipulada a pedido do médico.
Recebe a fórmula atual em JSON e um pedido. Aplique SOMENTE o que foi pedido; mantenha o resto idêntico.
Se o pedido for clinicamente arriscado, aplique e explique o risco em "alertas".
Devolva exatamente 1 fórmula no array "formulas".

FORMATO:
${FORMATO_JSON}

${REGRAS}`;

interface ComponenteIA {
  nome?: string;
  dose?: number | string;
  unidade?: string;
}
interface FormulaIA {
  nome?: string;
  forma?: string;
  componentes?: ComponenteIA[];
  quantidade?: string;
  posologia?: string;
  indicacao?: string;
}
interface RespostaIA {
  formulas?: FormulaIA[];
  alertas?: string[];
}

export interface FormulaInterpretada {
  nome: string;
  forma: FormaFarmaceutica;
  componentes: ComponenteFormula[];
  quantidade: string;
  posologia: string;
  indicacao: string;
  /** Ativos que não casaram com o acervo — saem impressos como escritos. */
  foraDoAcervo: string[];
}

export interface ResultadoManipuladoIA {
  formulas: FormulaInterpretada[];
  alertas: string[];
}

/** Converte "5 bi", "2.000", "0,21" etc. em número. */
function paraNumero(v: number | string | undefined): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (!v) return 0;
  let t = String(v).toLowerCase().trim();
  const bi = /bi|bilh/.test(t);
  const mi = /mi(?!c)|milh/.test(t);
  t = t.replace(/[^\d.,]/g, '');
  // pt-BR: ponto = milhar, vírgula = decimal
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  const n = parseFloat(t);
  if (!Number.isFinite(n)) return 0;
  return bi ? n * 1e9 : mi ? n * 1e6 : n;
}

function normalizarUnidade(u: string | undefined, avisos: string[], nome: string): UnidadeDose {
  const t = (u ?? '').trim().toLowerCase().replace('µg', 'mcg').replace('ug', 'mcg');
  const achada = UNIDADES.find((x) => x.toLowerCase() === t);
  if (achada) return achada;
  if (t.includes('ufc')) return 'UFC';
  avisos.push(`${nome}: unidade "${u ?? ''}" não reconhecida — conferir.`);
  return 'mg';
}

function normalizar(r: RespostaIA): ResultadoManipuladoIA {
  const alertas = Array.isArray(r.alertas) ? r.alertas.filter((a) => typeof a === 'string' && a.trim()) : [];
  const formulas = (r.formulas ?? []).map((f): FormulaInterpretada => {
    const forma = FORMAS.includes(f.forma as FormaFarmaceutica) ? (f.forma as FormaFarmaceutica) : 'CAPSULA';
    if (!FORMAS.includes(f.forma as FormaFarmaceutica)) {
      alertas.push(`${f.nome || 'Fórmula'}: forma "${f.forma ?? ''}" ajustada para Cápsulas — conferir.`);
    }
    const foraDoAcervo: string[] = [];
    const componentes = (f.componentes ?? [])
      .filter((c) => c.nome && c.nome.trim())
      .map((c): ComponenteFormula => {
        const nome = c.nome!.trim();
        const ativo = acharAtivo(nome);
        if (!ativo) foraDoAcervo.push(nome);
        return {
          // Fora do acervo: guarda o nome como id; montador e impressão exibem o texto cru.
          ativoId: ativo?.id ?? nome,
          dose: paraNumero(c.dose),
          unidade: normalizarUnidade(c.unidade, alertas, nome),
        };
      });
    return {
      nome: (f.nome ?? '').trim(),
      forma,
      componentes,
      quantidade: (f.quantidade ?? '').trim(),
      posologia: (f.posologia ?? '').trim(),
      indicacao: (f.indicacao ?? '').trim(),
      foraDoAcervo,
    };
  });
  if (formulas.length === 0) throw new Error('A IA não encontrou nenhuma fórmula no texto.');
  return { formulas, alertas };
}

async function chamar(prompt: string, systemInstruction: string): Promise<ResultadoManipuladoIA> {
  const raw = await callAI({ prompt, systemInstruction, jsonMode: true, temperature: 0.1 });
  let parsed: RespostaIA;
  try {
    parsed = JSON.parse(extractJson(raw));
  } catch {
    throw new Error('Resposta da IA não é um JSON válido. Tente novamente.');
  }
  return normalizar(parsed);
}

/** Texto colado (1 ou várias fórmulas) → fórmulas estruturadas. */
export function interpretarFormulas(texto: string): Promise<ResultadoManipuladoIA> {
  return chamar(`TEXTO COLADO:\n"""\n${texto.trim()}\n"""`, SYSTEM_INTERPRETAR);
}

/** Fórmula atual + pedido do médico → fórmula ajustada. */
export function ajustarFormula(
  atual: { nome: string; forma: FormaFarmaceutica; componentes: ComponenteFormula[]; quantidade: string; posologia: string },
  pedido: string
): Promise<ResultadoManipuladoIA> {
  const formulaJson = {
    nome: atual.nome,
    forma: atual.forma,
    componentes: atual.componentes.map((c) => ({
      nome: getAtivo(c.ativoId)?.nome ?? c.ativoId,
      dose: c.dose,
      unidade: c.unidade,
    })),
    quantidade: atual.quantidade,
    posologia: atual.posologia,
  };
  return chamar(
    `FÓRMULA ATUAL:\n${JSON.stringify(formulaJson, null, 2)}\n\nPEDIDO DO MÉDICO:\n"""\n${pedido.trim()}\n"""`,
    SYSTEM_AJUSTAR
  );
}
