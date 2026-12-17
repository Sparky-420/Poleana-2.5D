import { X } from 'lucide-react';
import React from 'react';
import { STRINGS } from '../game/i18n';
import type { Language } from '../game/types';

interface RulesModalProps {
  open: boolean;
  lang: Language;
  onClose: () => void;
}

export const RulesModal: React.FC<RulesModalProps> = ({ open, lang, onClose }) => {
  if (!open) return null;
  const s = STRINGS[lang];
  const isEs = lang === 'es';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div className="flex max-h-[88dvh] w-full max-w-xl flex-col rounded-xl border border-[#2C3440] bg-[#14181F] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#2C3440] px-5 py-4">
          <h2 className="font-display text-2xl font-bold tracking-wide text-[#F1EDE4]">
            {s.rulesTitle}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-[#9AA3B0] hover:bg-[#1F252E] hover:text-[#F1EDE4] cursor-pointer"
            aria-label={s.close}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5 text-sm leading-relaxed text-[#CBD5E1]">
          <section className="space-y-1.5">
            <h3 className="font-display text-lg font-bold text-[#38BDF8]">
              {isEs ? '1. Objetivo y Recorrido Antihorario' : '1. Objective & Counter-Clockwise Circuit'}
            </h3>
            <p>
              {isEs
                ? 'Saca tus 4 fichas de la Celda, recorre las 60 casillas de la Vía Ancha en sentido antihorario e introduce las 4 por tu acceso al Cantón hasta la escalera morada de Libertad antes que tus rivales.'
                : 'Break all 4 tokens out of your Cell, race counter-clockwise around the 60 perimeter tiles, and guide every token up your Cantón staircase to Freedom first.'}
            </p>
          </section>

          <section className="space-y-1.5">
            <h3 className="font-display text-lg font-bold text-[#38BDF8]">
              {isEs ? '2. Combinaciones Exactas de Liberación' : '2. Exact Release Combinations'}
            </h3>
            <p>
              {isEs
                ? 'No basta sacar un 6 aislado: solo liberan fichas estas combinaciones exactas: suma 6 (1+5, 2+4, 3+3) coloca 1 ficha en tu Salida (casilla 9); 6+3 coloca 1 ficha directamente en la casilla +3; y 6+6 saca 2 fichas formando torre en Salida o 1 ficha directa a tu casilla X (+6), además de repetir tiro.'
                : 'A single 6 alone does not release a token: valid breakouts require sum 6 (1+5, 2+4, 3+3) to your Exit (tile 9), 6+3 directly to +3, or 6+6 to place 2 tokens as a tower on your Exit or 1 token directly to colored X (+6) with a bonus roll.'}
            </p>
          </section>

          <section className="space-y-1.5">
            <h3 className="font-display text-lg font-bold text-[#38BDF8]">
              {isEs ? '3. Prioridad Obligatoria: Sacar → Pegar → Mover' : '3. Strict Priority: Release → Capture → Move'}
            </h3>
            <p>
              {isEs
                ? 'Si puedes liberar ficha (Sacar), es obligatorio hacerlo; si no, y puedes capturar (Pegar) en casilla vulnerable, debes capturar. Cada golpe devuelve la ficha rival a su Celda y te premia con un bono inmediato de +10 pasos. Las casillas de color (9, X, 3) y los puentes interiores 1–7 son seguros.'
                : 'You must Release if legal, otherwise Capture if legal, before ordinary Moves. Every capture sends the rival back to their Cell and grants an immediate +10 bonus move. Colored tiles (9, X, 3) and inner bridges 1–7 are safe.'}
            </p>
          </section>

          <section className="space-y-1.5">
            <h3 className="font-display text-lg font-bold text-[#38BDF8]">
              {isEs ? '4. Torres, Ruta Segura 1–7 y Entrada Exacta' : '4. Towers, Inner Safe Bridges 1–7 & Exact Finish'}
            </h3>
            <p>
              {isEs
                ? 'Dos fichas propias en la misma casilla de Pista o Cantón forman una Torre inmune a capturas que bloquea el paso a todos; pueden avanzar juntas o separarse. Desde la casilla 14 previa a cada puente puedes desviarte por la Ruta Segura interior (1–7) con fichas sueltas. Sacar pares repite tiro, pero 3 pares seguidos te apaña; entrar a Libertad exige tiro exacto.'
                : 'Two friendly tokens on a track or Cantón square form an invincible Tower blocking all movement behind them; they may move together or split. Single tokens may take the inner 1–7 safe bridges at each 14-junction. Three consecutive doubles lock up a token; entering Freedom requires an exact roll.'}
            </p>
          </section>

          <section className="space-y-1.5">
            <h3 className="font-display text-lg font-bold text-[#F59E0B]">
              {isEs ? '5. Policías Corruptos (ACTIVADOS / DESACTIVADOS)' : '5. Corrupt Police (ENABLED / DISABLED)'}
            </h3>
            <p>
              {isEs
                ? 'Controlado por el botón «Policías corruptos: ACTIVADOS / DESACTIVADOS». Cuando está activado, cada equipo mantiene 1 policía en su casilla marcada 3. Tras tirar los dados y respetando Sacar → Pegar → Mover, si un solo dado permite arrestar legalmente a un reo rival en casilla vulnerable (sin torre ni casilla segura), el policía sale de la casilla 3, realiza el arresto devolviendo al reo a su celda y regresa a la casilla 3 consumiendo solo ese dado (sin bono +10 ni dados extra), dejando el otro dado libre para tus reos. Si no hay arresto legal, el policía nunca abandona su casilla 3.'
                : 'Controlled by the «Corrupt Police: ENABLED / DISABLED» setting. When enabled, each squad keeps 1 officer anchored on its colored 3 tile. After rolling dice and respecting Release → Capture → Move, if a single die allows legally arresting a rival inmate on a vulnerable square (not safe or tower), the officer leaves tile 3, sends the rival back to their Cell, and returns to tile 3 consuming only that 1 die (no +10 bonus or extra roll), leaving the other die available for your inmates. If no legal arrest exists, the officer never leaves tile 3.'}
            </p>
          </section>
        </div>

        <div className="border-t border-[#2C3440] px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] w-full rounded-lg bg-[#38BDF8] px-4 py-2.5 text-sm font-bold text-[#08121E] hover:bg-[#7DD3FC] transition-colors cursor-pointer"
          >
            {s.close}
          </button>
        </div>
      </div>
    </div>
  );
};
