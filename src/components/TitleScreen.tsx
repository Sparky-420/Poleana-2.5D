import { BookOpen, Play, Shield, Trophy, Volume2, VolumeX } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { COLOR_PALETTE, STRINGS, difficultyLabel } from '../game/i18n';
import type { AIDifficulty, CareerStats, Language, MatchSetup } from '../game/types';
import { PWAInstallButton } from './PWAInstallButton';

interface TitleScreenProps {
  stats: CareerStats;
  lang: Language;
  muted: boolean;
  onToggleLang: () => void;
  onToggleMute: () => void;
  onOpenRules: () => void;
  onOpenCareer: () => void;
  onStartMatch: (setup: MatchSetup) => void;
}

const SEAT_COLORS: Array<'blue' | 'red' | 'yellow' | 'green'> = [
  'blue',
  'red',
  'yellow',
  'green',
];

export const TitleScreen: React.FC<TitleScreenProps> = ({
  stats,
  lang,
  muted,
  onToggleLang,
  onToggleMute,
  onOpenRules,
  onOpenCareer,
  onStartMatch,
}) => {
  const s = STRINGS[lang];
  const [playerCount, setPlayerCount] = useState<2 | 3 | 4>(4);
  const [difficulty, setDifficulty] = useState<AIDifficulty>(
    stats.preferredDifficulty || 'tactico'
  );
  const [corruptPoliceEnabled, setCorruptPoliceEnabled] = useState(false);
  const [seats, setSeats] = useState([
    { isAI: false, name: 'Lucía' },
    { isAI: true, name: 'Mateo' },
    { isAI: true, name: 'Sofía' },
    { isAI: true, name: 'Diego' },
  ]);
  const [imgFailed, setImgFailed] = useState(false);

  const activeSeatMapping = playerCount === 2 ? [0, 2] : playerCount === 3 ? [0, 1, 2] : [0, 1, 2, 3];

  const startCurrent = () => {
    const activeSeats = seats.slice(0, playerCount).map((seat, idx) => ({
      ...seat,
      color: SEAT_COLORS[activeSeatMapping[idx]],
    }));

    onStartMatch({
      mode: 'clasica',
      corruptPoliceEnabled,
      playerCount,
      difficulty,
      seats: activeSeats,
    });
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        startCurrent();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const handleSetPlayerCount = (cnt: 2 | 3 | 4) => {
    setPlayerCount(cnt);
    const nextMapping = cnt === 2 ? [0, 2] : cnt === 3 ? [0, 1, 2] : [0, 1, 2, 3];
    const defaultLeaders = new Set(['Lucía', 'Diego', 'Sofía', 'Mateo']);
    setSeats((prev) =>
      prev.map((seat, idx) => {
        const mappedColor = SEAT_COLORS[nextMapping[idx] ?? idx];
        if (seat.isAI && defaultLeaders.has(seat.name)) {
          return { ...seat, name: COLOR_PALETTE[mappedColor].leaderDefault };
        }
        return seat;
      })
    );
  };

  const toggleSeatAI = (idx: number) => {
    setSeats((prev) =>
      prev.map((seat, i) => {
        if (i !== idx) return seat;
        const nextIsAI = !seat.isAI;
        const c = SEAT_COLORS[activeSeatMapping[idx]];
        return {
          isAI: nextIsAI,
          name: nextIsAI
            ? COLOR_PALETTE[c].leaderDefault
            : `${lang === 'es' ? 'Jugador' : 'Player'} ${idx + 1}`,
        };
      })
    );
  };

  return (
    <div className="relative flex h-[100dvh] w-full flex-col overflow-hidden bg-[#0B111A]">
      {/* Key Art Backdrop with measured scrim & CSS fallback */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {!imgFailed ? (
          <img
            src="/src/assets/images/lecumberri_courtyard_hero_1797088348229.jpg"
            alt="Patio de Lecumberri"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover object-center opacity-45 scale-[1.02]"
          />
        ) : (
          <div className="h-full w-full bg-[radial-gradient(circle_at_50%_20%,#1E293B_0%,#0B111A_70%)]" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#0B111A] via-[#0B111A]/80 to-[#0B111A]/55" />
      </div>

      {/* Top minimal utility controls */}
      <div className="relative z-10 flex items-center justify-between px-4 py-2 safe-top safe-x sm:px-8">
        <div className="flex items-center gap-2 text-xs font-medium text-[#9AA3B0]">
          <span>{s.subtitle}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono-tabular">
            {stats.classicWins} {lang === 'es' ? 'victorias' : 'wins'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <PWAInstallButton lang={lang} />
          <button
            type="button"
            onClick={onToggleLang}
            className="min-h-[40px] min-w-[44px] sm:min-h-[44px] rounded-lg border border-[#2C3A4E] bg-[#111926]/90 px-3 text-xs font-bold text-[#F1EDE4] hover:border-[#38BDF8] transition-colors cursor-pointer"
          >
            {lang.toUpperCase()}
          </button>
          <button
            type="button"
            onClick={onToggleMute}
            className="min-h-[40px] min-w-[44px] sm:min-h-[44px] flex items-center justify-center rounded-lg border border-[#2C3A4E] bg-[#111926]/90 text-[#F1EDE4] hover:border-[#38BDF8] transition-colors cursor-pointer"
            aria-label={muted ? 'Unmute' : 'Mute'}
          >
            {muted ? <VolumeX className="w-4 h-4 text-[#9AA3B0]" /> : <Volume2 className="w-4 h-4 text-[#38BDF8]" />}
          </button>
        </div>
      </div>

      {/* Main Centered Hero + Match Configurator */}
      <div className="relative z-10 flex flex-1 min-h-0 flex-col items-center justify-center overflow-y-auto slim-scroll px-4 py-1 sm:px-6 safe-x">
        <div className="grid w-full max-w-5xl grid-cols-1 items-center gap-4 md:grid-cols-12 landscape:grid-cols-12 md:gap-6 lg:gap-10">
          {/* Left / Top: Bespoke SVG Lockup over clean negative space */}
          <div className="flex flex-col items-center text-center md:col-span-5 landscape:col-span-5 md:items-start landscape:items-start md:text-left landscape:text-left">
            <svg
              viewBox="0 0 420 128"
              className="w-full max-w-[300px] sm:max-w-[350px] lg:max-w-[420px]"
              role="img"
              aria-label="POLEANA: LECUMBERRI"
            >
              {/* Iron bar frame motif */}
              <rect
                x="4"
                y="8"
                width="412"
                height="112"
                rx="10"
                fill="rgba(17,25,38,0.82)"
                stroke="#2C3A4E"
                strokeWidth="2"
              />
              <line x1="26" y1="16" x2="26" y2="112" stroke="#38BDF8" strokeWidth="4" strokeLinecap="round" />
              <line x1="394" y1="16" x2="394" y2="112" stroke="#38BDF8" strokeWidth="4" strokeLinecap="round" />
              <text
                x="210"
                y="68"
                textAnchor="middle"
                fill="#F1EDE4"
                fontFamily="Barlow Condensed, sans-serif"
                fontWeight="800"
                fontSize="54"
                letterSpacing="4"
              >
                POLEANA
              </text>
              <text
                x="210"
                y="98"
                textAnchor="middle"
                fill="#38BDF8"
                fontFamily="Barlow Condensed, sans-serif"
                fontWeight="700"
                fontSize="22"
                letterSpacing="7"
              >
                LECUMBERRI · 2.5D
              </text>
            </svg>

            <p className="mt-2 max-w-md text-xs leading-relaxed text-[#CBD5E1] sm:text-sm lg:text-base">
              {s.tagline}
            </p>

            <div className="mt-3 flex flex-wrap items-center justify-center gap-2.5 md:justify-start landscape:justify-start">
              <button
                type="button"
                onClick={onOpenRules}
                className="min-h-[40px] sm:min-h-[44px] inline-flex items-center gap-2 rounded-lg border border-[#2C3A4E] bg-[#111926]/90 px-3.5 py-1.5 text-xs sm:text-sm font-semibold text-[#F1EDE4] hover:border-[#38BDF8] transition-colors cursor-pointer whitespace-nowrap"
              >
                <BookOpen className="w-4 h-4 text-[#38BDF8]" />
                <span>{s.rulesBtn}</span>
              </button>
              <button
                type="button"
                onClick={onOpenCareer}
                className="min-h-[40px] sm:min-h-[44px] inline-flex items-center gap-2 rounded-lg border border-[#2C3A4E] bg-[#111926]/90 px-3.5 py-1.5 text-xs sm:text-sm font-semibold text-[#F1EDE4] hover:border-[#38BDF8] transition-colors cursor-pointer whitespace-nowrap"
              >
                <Trophy className="w-4 h-4 text-[#FBBF24]" />
                <span>{s.careerBtn}</span>
              </button>
            </div>
          </div>

          {/* Right / Bottom: Compact Classic Setup Card */}
          <div className="w-full rounded-xl border border-[#2C3A4E] bg-[#111926]/92 p-3.5 shadow-2xl sm:p-5 md:col-span-7 landscape:col-span-7">
            {/* Classic Mode Header occupying top container */}
            <div className="flex items-start gap-3 rounded-lg border border-[#38BDF8]/35 bg-[#0B111A]/90 px-3.5 py-2.5">
              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#38BDF8]/15 text-[#38BDF8]">
                <Shield className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-display text-base sm:text-lg font-extrabold tracking-wide text-[#F1EDE4]">
                  {s.modeClassic}
                </div>
                <p className="mt-0.5 text-[11px] sm:text-xs leading-snug text-[#9AA3B0]">
                  {s.modeClassicDesc}
                </p>
              </div>
            </div>

            {/* Optional Corrupt Police pre-match toggle */}
            <div className="mt-2.5 flex items-center justify-between gap-3 rounded-lg border border-[#243244] bg-[#0B111A]/85 px-3 py-2">
              <div className="min-w-0">
                <div className="text-xs font-bold text-[#F1EDE4]">{s.corruptPoliceToggle}</div>
                <div className="truncate text-[11px] text-[#9AA3B0]">{s.corruptPoliceDesc}</div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={corruptPoliceEnabled}
                onClick={() => setCorruptPoliceEnabled((v) => !v)}
                className={`min-h-[34px] shrink-0 rounded-md border px-3 text-xs font-bold transition-colors cursor-pointer ${
                  corruptPoliceEnabled
                    ? 'border-[#F59E0B] bg-[#F59E0B]/20 text-[#FDE68A]'
                    : 'border-[#2C3A4E] bg-[#141D2B] text-[#9AA3B0] hover:text-[#F1EDE4]'
                }`}
              >
                {corruptPoliceEnabled
                  ? lang === 'es'
                    ? 'Activado'
                    : 'On'
                  : lang === 'es'
                    ? 'Desactivado'
                    : 'Off'}
              </button>
            </div>

            {/* Player Count & AI Difficulty */}
            <div className="mt-2.5 grid grid-cols-2 gap-2.5">
              <div>
                <div className="mb-1.5 text-xs font-medium text-[#9AA3B0]">{s.players}</div>
                <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#0B111A] p-1">
                  {([2, 3, 4] as const).map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      onClick={() => handleSetPlayerCount(cnt)}
                      className={`min-h-[40px] rounded-md font-mono-tabular text-sm font-bold transition-colors cursor-pointer ${
                        playerCount === cnt
                          ? 'bg-[#1B2534] text-[#F1EDE4] border border-[#38BDF8]/70'
                          : 'text-[#9AA3B0] hover:text-[#F1EDE4]'
                      }`}
                    >
                      {cnt}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-1.5 text-xs font-medium text-[#9AA3B0]">{s.difficulty}</div>
                <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#0B111A] p-1">
                  {(['novato', 'tactico', 'despiadado'] as const).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setDifficulty(d)}
                      className={`min-h-[40px] rounded-md px-1 text-[11px] font-semibold transition-colors cursor-pointer truncate ${
                        difficulty === d
                          ? 'bg-[#1B2534] text-[#F1EDE4] border border-[#38BDF8]/70'
                          : 'text-[#9AA3B0] hover:text-[#F1EDE4]'
                      }`}
                    >
                      {difficultyLabel(d, lang)}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Seat Configurator (CCW Order: Azul -> Rojo -> Amarillo -> Verde) */}
            <div className="mt-2.5 grid grid-cols-2 gap-1.5">
              {seats.slice(0, playerCount).map((seat, idx) => {
                const seatColor = SEAT_COLORS[activeSeatMapping[idx]];
                const pal = COLOR_PALETTE[seatColor];
                return (
                  <div
                    key={seatColor}
                    className="flex items-center gap-1.5 rounded-lg border border-[#243244] bg-[#0B111A]/80 px-2 py-1"
                  >
                    <span
                      className="h-3.5 w-3.5 shrink-0 rounded-sm"
                      style={{ backgroundColor: pal.hex }}
                    />
                    <input
                      type="text"
                      maxLength={14}
                      value={seat.name}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSeats((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, name: val } : item))
                        );
                      }}
                      className="min-w-0 flex-1 bg-transparent text-xs font-semibold text-[#F1EDE4] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => toggleSeatAI(idx)}
                      className={`min-h-[30px] rounded px-1.5 text-[10px] font-bold transition-colors cursor-pointer shrink-0 ${
                        seat.isAI
                          ? 'bg-[#1B2534] text-[#9AA3B0]'
                          : 'bg-[#38BDF8]/20 text-[#38BDF8]'
                      }`}
                    >
                      {seat.isAI ? s.bot : s.human}
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Primary Start CTA */}
            <button
              type="button"
              onClick={startCurrent}
              className="mt-3 min-h-[44px] sm:min-h-[48px] w-full inline-flex items-center justify-center gap-2.5 rounded-lg bg-gradient-to-b from-[#38BDF8] to-[#0284C7] px-6 py-2 font-display text-lg sm:text-xl font-extrabold tracking-wider text-[#08121E] shadow-lg hover:brightness-110 active:scale-[0.99] transition-all cursor-pointer"
            >
              <Play className="w-5 h-5 fill-current" />
              <span>{s.startGame}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Single flat control-hint line */}
      <div className="relative z-10 px-4 py-1.5 text-center text-[11px] text-[#9AA3B0] safe-bottom">
        {s.controlHint}
      </div>
    </div>
  );
};
