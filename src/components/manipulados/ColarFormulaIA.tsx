import { useState } from 'react';
import { Sparkles, Loader2, AlertTriangle, Check } from 'lucide-react';
import { useManipuladosStore } from '../../store/useManipuladosStore';
import { interpretarFormulas, type ResultadoManipuladoIA } from '../../services/groqManipulado';
import { getAtivo } from '../../data/ativosManipulados';
import { FORMA_INFO, formatarDose } from '../../data/formulasManipuladas';
import { getErrorMessage } from '../../lib/errors';

const EXEMPLO =
  'Cole aqui uma ou várias fórmulas, do jeito que estiverem. Exemplo:\n\n' +
  '1. GOTAS ESSENCIAIS — solução oral, frasco 30 mL\n' +
  'Vitamina D3 ........ 2.000 UI\n' +
  'Metilcobalamina .... 1.000 mcg\n' +
  'Posologia: 5 gotas sublingual 1x/dia\n\n' +
  'Também serve texto solto: "magnésio 300 mg + melatonina 0,21 mg, 60 cápsulas, 2 à noite".';

/**
 * Cola texto livre → IA estrutura → médico confere → entra no montador.
 * Nada vai para a receita antes de "Adicionar".
 */
export default function ColarFormulaIA({ onAdicionado }: { onAdicionado: () => void }) {
  const addFormulaPronta = useManipuladosStore((s) => s.addFormulaPronta);
  const [texto, setTexto] = useState('');
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState('');
  const [resultado, setResultado] = useState<ResultadoManipuladoIA | null>(null);
  const [marcadas, setMarcadas] = useState<Set<number>>(new Set());

  const montar = async () => {
    if (!texto.trim()) return;
    setCarregando(true);
    setErro('');
    setResultado(null);
    try {
      const r = await interpretarFormulas(texto);
      setResultado(r);
      setMarcadas(new Set(r.formulas.map((_, i) => i)));
    } catch (e) {
      setErro(getErrorMessage(e, 'Não foi possível montar com a IA. Tente de novo ou use o Texto Livre.'));
    } finally {
      setCarregando(false);
    }
  };

  const adicionar = () => {
    if (!resultado) return;
    resultado.formulas.forEach((f, i) => {
      if (!marcadas.has(i)) return;
      addFormulaPronta({
        nome: f.nome,
        forma: f.forma,
        componentes: f.componentes,
        quantidade: f.quantidade,
        posologia: f.posologia,
      });
    });
    setResultado(null);
    setTexto('');
    onAdicionado();
  };

  const alternar = (i: number) =>
    setMarcadas((prev) => {
      const n = new Set(prev);
      if (n.has(i)) n.delete(i);
      else n.add(i);
      return n;
    });

  const inputCls =
    'w-full border border-gray-200 rounded-xl px-4 py-2.5 text-xs font-mono leading-relaxed focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:border-transparent transition-all shadow-sm placeholder-gray-300 bg-white';

  return (
    <div>
      <p className="text-[10px] text-gray-500 mb-2">
        A IA organiza o texto em fórmulas editáveis. Você confere antes de entrar na receita; o tipo de
        receita (1 ou 2 vias) continua vindo do acervo.
      </p>
      <textarea
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        rows={10}
        placeholder={EXEMPLO}
        className={inputCls}
      />
      <button
        type="button"
        onClick={montar}
        disabled={carregando || !texto.trim()}
        className="mt-2 w-full flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs font-bold border border-indigo-200 text-indigo-700 bg-indigo-50 hover:bg-indigo-100 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
      >
        {carregando ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
        {carregando ? 'Montando…' : 'Montar fórmulas'}
      </button>

      {erro && (
        <p className="mt-2 flex items-center gap-1.5 text-[11px] text-red-700">
          <AlertTriangle size={13} className="shrink-0" /> {erro}
        </p>
      )}

      {resultado && (
        <div className="mt-4 space-y-2">
          {resultado.alertas.length > 0 && (
            <ul className="bg-amber-50 border border-amber-200 rounded-xl p-3 list-disc pl-7 space-y-0.5">
              {resultado.alertas.map((a) => (
                <li key={a} className="text-[10.5px] text-amber-900 leading-snug">{a}</li>
              ))}
            </ul>
          )}

          {resultado.formulas.map((f, i) => (
            <label
              key={i}
              className={`block border rounded-xl p-3 cursor-pointer transition-colors ${
                marcadas.has(i) ? 'border-indigo-300 bg-indigo-50/30' : 'border-gray-200 bg-white opacity-60'
              }`}
            >
              <div className="flex items-start gap-2">
                <input
                  type="checkbox"
                  checked={marcadas.has(i)}
                  onChange={() => alternar(i)}
                  className="mt-0.5 accent-indigo-600"
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-baseline gap-2 flex-wrap">
                    <span className="text-xs font-bold text-gray-800">{f.nome || `Fórmula ${i + 1}`}</span>
                    <span className="text-[9px] font-bold uppercase text-gray-400">{FORMA_INFO[f.forma].rotulo}</span>
                    {f.quantidade && <span className="text-[9px] text-gray-500">· {f.quantidade}</span>}
                  </div>
                  <div className="mt-1.5">
                    {f.componentes.map((c, j) => {
                      const fora = !getAtivo(c.ativoId);
                      return (
                        <div key={j} className="flex items-baseline gap-1 text-[10px]">
                          <span className={fora ? 'text-amber-700' : 'text-gray-700'}>
                            {getAtivo(c.ativoId)?.nome ?? c.ativoId}
                          </span>
                          {fora && <span className="text-[8px] font-bold uppercase text-amber-600">fora do acervo</span>}
                          <span className="flex-1 border-b border-dotted border-gray-200 mx-0.5" />
                          <span className="font-semibold text-gray-600 whitespace-nowrap">
                            {formatarDose(c.dose, c.unidade)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                  {f.posologia && <p className="text-[10px] text-gray-500 italic mt-1.5">{f.posologia}</p>}
                </div>
              </div>
            </label>
          ))}

          <button
            type="button"
            onClick={adicionar}
            disabled={marcadas.size === 0}
            className="w-full flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs font-bold bg-indigo-600 text-white hover:bg-indigo-700 transition-colors disabled:opacity-40"
          >
            <Check size={14} />
            Adicionar {marcadas.size} à receita
          </button>
        </div>
      )}
    </div>
  );
}
