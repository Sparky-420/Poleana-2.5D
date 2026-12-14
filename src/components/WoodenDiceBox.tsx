import React, { useEffect, useState } from 'react';
import { STRINGS } from '../game/i18n';
import type { Language } from '../game/types';

interface WoodenDiceBoxProps {
  dice: [number, number];
  remainingDice: number[];
  isRolling: boolean;
  canRoll: boolean;
  isSelecting: boolean;
  lang: Language;
  onRoll: () => void;
  compact?: boolean;
}

const PIP_LAYOUTS: Record<number, Array<[number, number]>> = {
  1: [[50, 50]],
  2: [
    [27, 27],
    [73, 73],
  ],
  3: [
    [27, 27],
    [50, 50],
    [73, 73],
  ],
  4: [
    [27, 27],
    [73, 27],
    [27, 73],
    [73, 73],
  ],
  5: [
    [27, 27],
    [73, 27],
    [50, 50],
    [27, 73],
    [73, 73],
  ],
  6: [
    [28, 24],
    [72, 24],
    [28, 50],
    [72, 50],
    [28, 76],
    [72, 76],
  ],
};

const BoneDie3D: React.FC<{
  value: number;
  dimmed?: boolean;
  rolling?: boolean;
  variant?: 'a' | 'b';
  highlightSpecial?: boolean;
  sizeClass?: string;
}> = ({
  value,
  dimmed = false,
  rolling = false,
  variant = 'a',
  highlightSpecial = false,
  sizeClass = 'w-11 h-11 sm:w-12 sm:h-12 lg:w-14 lg:h-14',
}) => {
  const pips = PIP_LAYOUTS[value] || PIP_LAYOUTS[1];
  const rollClass = rolling
    ? variant === 'a'
      ? 'animate-dice-a'
      : 'animate-dice-b'
    : variant === 'a'
      ? '-rotate-3'
      : 'rotate-3';

  return (
    <div
      className={`${sizeClass} ${rollClass} relative shrink-0 rounded-[10px] border transition-opacity duration-200 ${
        highlightSpecial && !dimmed
          ? 'border-[#FBBF24] shadow-[0_5px_0_#9A8866,0_9px_18px_rgba(251,191,36,0.3),inset_0_2px_3px_rgba(255,255,255,0.85)]'
          : 'border-[#CFC4AE] shadow-[0_5px_0_#8F8168,0_9px_16px_rgba(0,0,0,0.68),inset_0_2px_3px_rgba(255,255,255,0.85)]'
      } bg-gradient-to-br from-[#FAF6EE] via-[#EDE5D4] to-[#D6CBB4] ${
        dimmed ? 'opacity-30 grayscale-[40%]' : 'opacity-100'
      }`}
    >
      <div className="pointer-events-none absolute inset-[2px] rounded-[8px] border border-white/50" />
      <svg viewBox="0 0 100 100" className="relative z-10 h-full w-full">
        {pips.map(([cx, cy], idx) => {
          const isAccentPip = value === 6 || value === 1;
          return (
            <g key={idx}>
              <circle
                cx={cx}
                cy={cy + 1.5}
                r={value === 1 ? 12 : 9}
                fill="rgba(255,255,255,0.65)"
              />
              <circle
                cx={cx}
                cy={cy}
                r={value === 1 ? 11.2 : 8.6}
                fill={isAccentPip ? '#B91C1C' : '#0F172A'}
              />
              <circle
                cx={cx - 2}
                cy={cy - 2}
                r={value === 1 ? 2.8 : 2}
                fill="rgba(255,255,255,0.22)"
              />
            </g>
          );
        })}
      </svg>
    </div>
  );
};

export const WoodenDiceBox: React.FC<WoodenDiceBoxProps> = ({
  dice,
  remainingDice,
  isRolling,
  canRoll,
  isSelecting,
  lang,
  onRoll,
  compact = false,
}) => {
  const [animDice, setAnimDice] = useState<[number, number]>(dice);

  useEffect(() => {
    if (!isRolling) {
      setAnimDice(dice);
      return;
    }
    const id = window.setInterval(() => {
      setAnimDice([
        1 + Math.floor(Math.random() * 6),
        1 + Math.floor(Math.random() * 6),
      ]);
    }, 68);
    return () => window.clearInterval(id);
  }, [isRolling, dice]);

  const d1Dimmed = isSelecting && !remainingDice.includes(dice[0]);
  const d2Dimmed =
    isSelecting &&
    (dice[0] === dice[1] ? remainingDice.length < 2 : !remainingDice.includes(dice[1]));

  const shown = isRolling ? animDice : dice;
  const isDoubles = !isRolling && shown[0] === shown[1];
  const hasSix = !isRolling && (shown[0] === 6 || shown[1] === 6);

  if (compact) {
    return (
      <button
        type="button"
        onClick={() => canRoll && onRoll()}
        disabled={!canRoll}
        className={`min-h-[44px] flex items-center gap-2 rounded-lg border px-2.5 py-1.5 transition-colors ${
          canRoll
            ? 'border-[#38BDF8]/80 bg-[#182433] cursor-pointer'
            : 'border-[#2C3A4E] bg-[#121A24] cursor-default'
        }`}
      >
        <BoneDie3D value={shown[0]} dimmed={d1Dimmed} rolling={isRolling} variant="a" sizeClass="w-7 h-7" />
        <BoneDie3D value={shown[1]} dimmed={d2Dimmed} rolling={isRolling} variant="b" sizeClass="w-7 h-7" />
        <span className="font-mono-tabular text-xs font-bold text-[#F1EDE4]">
          {shown[0] + shown[1]}
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => canRoll && onRoll()}
      disabled={!canRoll}
      className={`group relative flex w-full flex-col rounded-xl border bg-[#111926]/92 p-2 text-left shadow-xl transition-all ${
        canRoll
          ? 'border-[#38BDF8]/80 hover:border-[#38BDF8] hover:bg-[#152132] cursor-pointer'
          : isDoubles && isSelecting
            ? 'border-[#FBBF24]/70 cursor-default'
            : 'border-[#2D3B4F] cursor-default'
      }`}
    >
      <div className="flex items-center justify-between gap-1.5 px-0.5">
        <span className="text-[11px] font-bold uppercase tracking-wider text-[#9AA3B0]">
          {STRINGS[lang].diceLabel}
        </span>
        <div className="flex items-center gap-1 font-mono-tabular text-xs font-bold">
          <span className="text-[#CBD5E1]">
            {shown[0]} + {shown[1]}
          </span>
          <span className="text-[#475569]">·</span>
          <span className={isDoubles || hasSix ? 'text-[#FBBF24]' : 'text-[#38BDF8]'}>
            {shown[0] + shown[1]}
          </span>
        </div>
      </div>

      {/* Mahogany & Green Baize Felt Tray */}
      <div className="relative mt-1.5 flex min-h-[68px] sm:min-h-[82px] items-center justify-center gap-3 overflow-hidden rounded-lg border-2 border-[#6B4423] bg-gradient-to-b from-[#3A2212] to-[#231308] px-2 py-2.5 shadow-[inset_0_5px_14px_rgba(0,0,0,0.85)]">
        <div className="pointer-events-none absolute inset-1 rounded border border-[#1E3A2F]/70 bg-gradient-to-b from-[#132922] to-[#0D1E18] shadow-[inset_0_2px_10px_rgba(0,0,0,0.7)]" />
        <span className="pointer-events-none absolute left-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-[#D97706]/75" />
        <span className="pointer-events-none absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-[#D97706]/75" />
        <span className="pointer-events-none absolute left-1.5 bottom-1.5 h-1.5 w-1.5 rounded-full bg-[#D97706]/75" />
        <span className="pointer-events-none absolute right-1.5 bottom-1.5 h-1.5 w-1.5 rounded-full bg-[#D97706]/75" />

        <BoneDie3D
          value={shown[0]}
          dimmed={d1Dimmed}
          rolling={isRolling}
          variant="a"
          highlightSpecial={isDoubles || shown[0] === 6}
        />
        <BoneDie3D
          value={shown[1]}
          dimmed={d2Dimmed}
          rolling={isRolling}
          variant="b"
          highlightSpecial={isDoubles || shown[1] === 6}
        />
      </div>
    </button>
  );
};
