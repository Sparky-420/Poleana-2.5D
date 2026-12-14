import { Trophy, X } from 'lucide-react';
import React from 'react';
import { STRINGS } from '../game/i18n';
import type { CareerStats, Language } from '../game/types';

interface CareerModalProps {
  open: boolean;
  stats: CareerStats;
  lang: Language;
  onClose: () => void;
}

export const CareerModal: React.FC<CareerModalProps> = ({ open, stats, lang, onClose }) => {
  if (!open) return null;
  const s = STRINGS[lang];

  const rows = [
    { label: s.gamesPlayed, value: String(stats.gamesPlayed) },
    { label: s.classicWins, value: String(stats.classicWins) },
    { label: s.captures, value: String(stats.totalCaptures) },
    { label: s.escapes, value: String(stats.totalEscapes) },
    {
      label: s.fastestWin,
      value: stats.fastestWinTurns !== null ? `${stats.fastestWinTurns} ${s.turns}` : '—',
    },
    { label: `${s.streak} (Max)`, value: `${stats.currentStreak} / ${stats.bestStreak}` },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div className="w-full max-w-md rounded-xl border border-[#2C3440] bg-[#14181F] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#2C3440] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Trophy className="w-5 h-5 text-[#38BDF8]" />
            <h2 className="font-display text-2xl font-bold tracking-wide text-[#F1EDE4]">
              {s.careerBtn}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-[#9AA3B0] hover:bg-[#1F252E] hover:text-[#F1EDE4] cursor-pointer"
            aria-label={s.close}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="divide-y divide-[#232A35] px-5 py-2">
          {rows.map((r) => (
            <div key={r.label} className="flex items-center justify-between py-3 text-sm">
              <span className="text-[#9AA3B0]">{r.label}</span>
              <span className="font-mono-tabular font-bold text-[#F1EDE4]">{r.value}</span>
            </div>
          ))}
        </div>

        <div className="border-t border-[#2C3440] px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] w-full rounded-lg bg-[#1F252E] border border-[#2C3440] px-4 py-2.5 text-sm font-semibold text-[#F1EDE4] hover:border-[#38BDF8] transition-colors cursor-pointer"
          >
            {s.close}
          </button>
        </div>
      </div>
    </div>
  );
};
