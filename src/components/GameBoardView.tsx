import {
  BookOpen,
  Bot,
  Check,
  Footprints,
  Grid3x3,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  ScrollText,
  Shield,
  Trophy,
  User,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  INTERFACE_H,
  INTERFACE_W,
  POLICE_HOME_STEPS,
  SEAT_GEOMETRIES,
  geometricToLogical,
  getTokenWorldPoint,
  screenToGeometric,
} from '../game/boardGeometry';
import { LecumberriCanvasRenderer } from '../game/canvasRenderer';
import { COLOR_PALETTE, STRINGS } from '../game/i18n';
import {
  advanceAfterAnimation,
  applyMoveOption,
  beginDiceRoll,
  chooseAIMove,
  createInitialGameState,
  enterCaptureResolution,
  enterFinalizingTurn,
  getModeLabel,
  resolveDiceRoll,
  rollTwoDice,
  setCorruptPoliceEnabled,
  validateMoveSelection,
} from '../game/rulesEngine';
import { soundEngine } from '../game/soundEngine';
import type {
  GameState,
  Language,
  LegalMoveOption,
  MatchSetup,
  TokenState,
} from '../game/types';
import { WoodenDiceBox } from './WoodenDiceBox';

interface GameBoardViewProps {
  setup: MatchSetup;
  lang: Language;
  muted: boolean;
  onToggleMute: () => void;
  onOpenRules: () => void;
  onExitToTitle: () => void;
  onCorruptPoliceChange?: (enabled: boolean) => void;
  onRecordResult: (result: {
    humanWon: boolean;
    mode: GameState['mode'];
    humanCaptures: number;
    humanEscapes: number;
    turns: number;
  }) => void;
}

const INTERFACE_BG_URL = '/assets/lecumberri-board-green-fixed.png';
const AMBIENT_BG_URL = '/assets/poleana-atmosphere.webp';

// Tight compound crop maximizing Lecumberri courtyard surface without clipping corner towers/jails
const SCENE_CROP = {
  x: 266,
  y: 74,
  w: 812,
  h: 602,
};

const SquadPrefix: Record<string, string> = {
  blue: 'A',
  red: 'R',
  yellow: 'M',
  green: 'V',
};

export const GameBoardView: React.FC<GameBoardViewProps> = ({
  setup,
  lang,
  muted,
  onToggleMute,
  onOpenRules,
  onExitToTitle,
  onCorruptPoliceChange,
  onRecordResult,
}) => {
  const s = STRINGS[lang];
  const isEs = lang === 'es';

  const [gameState, setGameState] = useState<GameState>(() => createInitialGameState(setup));
  const [paused, setPaused] = useState(false);
  const [isAnimatingMove, setIsAnimatingMove] = useState(false);
  const [resolvingPoliceArrest, setResolvingPoliceArrest] = useState(false);
  const [showCoordinates, setShowCoordinates] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('poleana_show_coords') !== '0';
    } catch {
      return true;
    }
  });
  const [isLandscape, setIsLandscape] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= window.innerHeight : true
  );
  const [sceneScale, setSceneScale] = useState(0.8);
  const [portraitCropScale, setPortraitCropScale] = useState(0.5);

  const gameStateRef = useRef<GameState>(gameState);
  gameStateRef.current = gameState;

  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  const showCoordinatesRef = useRef(showCoordinates);
  showCoordinatesRef.current = showCoordinates;

  const toggleCoordinates = useCallback(() => {
    setShowCoordinates((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('poleana_show_coords', next ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
      if (!next) {
        rendererRef.current?.setHoveredCoord(null);
      }
      return next;
    });
  }, []);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const centerStageRef = useRef<HTMLDivElement | null>(null);
  const portraitStageRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<LecumberriCanvasRenderer | null>(null);
  const timersRef = useRef<number[]>([]);
  const victoryRecordedRef = useRef(false);

  if (!rendererRef.current) {
    rendererRef.current = new LecumberriCanvasRenderer();
  }

  const clearAllTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

  const scheduleTimeout = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    timersRef.current.push(id);
    return id;
  }, []);

  useEffect(() => {
    return () => clearAllTimers();
  }, [clearAllTimers]);

  useEffect(() => {
    const updateLayout = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const landscape = w >= h;
      setIsLandscape(landscape);

      if (landscape && centerStageRef.current) {
        const rect = centerStageRef.current.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          const scale = Math.min(rect.width / SCENE_CROP.w, rect.height / SCENE_CROP.h);
          setSceneScale(Math.max(0.25, scale));
        }
      } else if (!landscape && portraitStageRef.current) {
        const rect = portraitStageRef.current.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          const scale = Math.min(rect.width / 710, rect.height / 470);
          setPortraitCropScale(Math.max(0.32, scale));
        }
      }
    };

    updateLayout();
    const ro = new ResizeObserver(updateLayout);
    if (centerStageRef.current) ro.observe(centerStageRef.current);
    if (portraitStageRef.current) ro.observe(portraitStageRef.current);
    window.addEventListener('resize', updateLayout);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', updateLayout);
    };
  }, [isLandscape]);

  // 60fps Canvas Loop synced to exact 1344x756 homography coordinates
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();

    const loop = (now: number) => {
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;

      const canvas = canvasRef.current;
      const renderer = rendererRef.current;
      if (canvas && renderer) {
        if (!pausedRef.current) {
          renderer.update(rawDt);
        }
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const targetW = Math.round(INTERFACE_W * dpr);
        const targetH = Math.round(INTERFACE_H * dpr);
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }
        const ctx = canvas.getContext('2d');
        if (ctx) {
          renderer.render(ctx, targetW, targetH, gameStateRef.current, {
            showCoordinates: showCoordinatesRef.current,
          });
        }
      }

      rafId = window.requestAnimationFrame(loop);
    };

    rafId = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  useEffect(() => {
    if (
      gameState.phase === 'PARTIDA_TERMINADA' &&
      gameState.winnerIndex !== null &&
      !victoryRecordedRef.current
    ) {
      victoryRecordedRef.current = true;
      soundEngine.playVictoryFanfare();
      const winner = gameState.players[gameState.winnerIndex];
      const firstHuman = gameState.players.find((p) => !p.isAI) || gameState.players[0];
      onRecordResult({
        humanWon: !winner.isAI && winner.id === firstHuman.id,
        mode: gameState.mode,
        humanCaptures: firstHuman.captures,
        humanEscapes: firstHuman.escapes,
        turns: gameState.turnNumber,
      });
    }
  }, [gameState, onRecordResult]);

  const executeMove = useCallback(
    (move: LegalMoveOption) => {
      const state = gameStateRef.current;
      const renderer = rendererRef.current!;
      if (state.phase !== 'SELECCIONANDO_REO') return;

      const ownerTokens = state.players[state.currentPlayerIdx].tokens;
      const movedToken = ownerTokens.find((t) => t.id === move.tokenId);
      const partnerToken = move.partnerTokenId
        ? ownerTokens.find((t) => t.id === move.partnerTokenId)
        : undefined;
      const movedTokenNumber = movedToken?.tokenNumber ?? 0;
      const fromAltLane = movedToken?.altLane ?? null;

      // Explicit validation phase before animation
      const validated = validateMoveSelection(state, move);
      if (validated.phase !== 'VALIDANDO_MOVIMIENTO') return;
      setGameState(validated);

      const resolution = applyMoveOption(validated, move);
      setGameState(resolution.nextState);
      setIsAnimatingMove(true);

      const pendingCaptures = resolution.capturedTokens.map((cap) => {
        const victimToken = state.players[cap.ownerIndex].tokens.find(
          (t) => t.id === cap.tokenId
        );
        return {
          tokenId: cap.tokenId,
          isPolice: cap.isPolice,
          seatIndex: cap.seatIndex,
          tokenNumber: victimToken?.tokenNumber ?? 0,
          color: cap.color,
          fromSteps: cap.fromSteps,
        };
      });

      if (resolution.movedToken.isPolice) {
        setResolvingPoliceArrest(true);
        soundEngine.playStepHop(0);
        const policeFromTrack =
          resolution.movedToken.fromTrackIndex ??
          SEAT_GEOMETRIES[resolution.movedToken.seatIndex].colored3Index;

        renderer.startPoliceIntervention({
          tokenId: resolution.movedToken.tokenId,
          seatIndex: resolution.movedToken.seatIndex,
          tokenNumber: movedTokenNumber,
          color: resolution.movedToken.color,
          fromTrackIndex: policeFromTrack,
          stepsCount: resolution.movedToken.stepsCount,
          pendingCaptures,
          onStep: (idx) => soundEngine.playStepHop(idx),
          onArrestImpact: () => {
            soundEngine.playCaptureGolpe();
            setGameState((curr) => enterCaptureResolution(curr));
            const arrestPt = getTokenWorldPoint(
              resolution.movedToken.seatIndex,
              movedTokenNumber,
              resolution.movedToken.toSteps,
              0,
              null,
              true
            );
            resolution.capturedTokens.forEach((cap, capIdx) => {
              const victimToken = state.players[cap.ownerIndex].tokens.find(
                (t) => t.id === cap.tokenId
              );
              const endPt = getTokenWorldPoint(
                cap.seatIndex,
                victimToken?.tokenNumber ?? 0,
                cap.isPolice ? POLICE_HOME_STEPS : -1,
                0,
                null,
                Boolean(cap.isPolice)
              );
              renderer.triggerCaptureFeedback(
                arrestPt.x,
                arrestPt.y,
                capIdx === 0 ? s.arrestBadge : '',
                COLOR_PALETTE[resolution.movedToken.color].hex,
                {
                  tokenId: cap.tokenId,
                  isPolice: cap.isPolice,
                  color: cap.color,
                  startX: arrestPt.x,
                  startY: arrestPt.y,
                  endX: endPt.x,
                  endY: endPt.y,
                }
              );
            });
          },
          onComplete: () => {
            setIsAnimatingMove(false);
            setResolvingPoliceArrest(false);
            if (
              resolution.nextState.phase !== 'PARTIDA_TERMINADA' &&
              resolution.nextState.remainingDice.length === 0 &&
              !resolution.nextState.pendingBonusRoll
            ) {
              setGameState((curr) => enterFinalizingTurn(curr));
              scheduleTimeout(() => {
                setGameState((curr) => advanceAfterAnimation(curr));
              }, 160);
              return;
            }
            setGameState((curr) => advanceAfterAnimation(curr));
          },
        });
        return;
      }

      setResolvingPoliceArrest(false);
      if (resolution.movedToken.isEscape) {
        soundEngine.playCellBreakout();
      } else {
        soundEngine.playStepHop(0);
      }

      renderer.startTokenHop({
        tokenId: resolution.movedToken.tokenId,
        partnerTokenId: resolution.movedToken.partnerTokenId,
        isPolice: resolution.movedToken.isPolice,
        fromTrackIndex: resolution.movedToken.fromTrackIndex,
        stepsCount: resolution.movedToken.stepsCount,
        seatIndex: resolution.movedToken.seatIndex,
        tokenNumber: movedTokenNumber,
        partnerTokenNumber: partnerToken?.tokenNumber,
        color: resolution.movedToken.color,
        fromSteps: resolution.movedToken.fromSteps,
        toSteps: resolution.movedToken.toSteps,
        fromAltLane,
        toAltLane: resolution.movedToken.toAltLane,
        isEscape: resolution.movedToken.isEscape,
        pendingCaptures,
        onStep: (idx) => soundEngine.playStepHop(idx),
        onComplete: () => {
          setIsAnimatingMove(false);
          const destPt = getTokenWorldPoint(
            resolution.movedToken.seatIndex,
            movedTokenNumber,
            resolution.movedToken.toSteps,
            0,
            resolution.movedToken.toAltLane,
            Boolean(resolution.movedToken.isPolice)
          );

          if (resolution.capturedTokens.length > 0) {
            soundEngine.playCaptureGolpe();
            resolution.capturedTokens.forEach((cap, capIdx) => {
              const victimToken = state.players[cap.ownerIndex].tokens.find(
                (t) => t.id === cap.tokenId
              );
              const endPt = getTokenWorldPoint(
                cap.seatIndex,
                victimToken?.tokenNumber ?? 0,
                cap.isPolice ? POLICE_HOME_STEPS : -1,
                0,
                null,
                Boolean(cap.isPolice)
              );
              renderer.triggerCaptureFeedback(
                destPt.x,
                destPt.y,
                capIdx === 0 ? `${s.captureBadge} +10` : '',
                COLOR_PALETTE[resolution.movedToken.color].hex,
                {
                  tokenId: cap.tokenId,
                  isPolice: cap.isPolice,
                  color: cap.color,
                  startX: destPt.x,
                  startY: destPt.y,
                  endX: endPt.x,
                  endY: endPt.y,
                }
              );
            });
            setGameState((curr) => enterCaptureResolution(curr));
            scheduleTimeout(() => {
              setGameState((curr) => advanceAfterAnimation(curr));
            }, 460);
            return;
          }

          if (resolution.movedToken.reachedLibertad) {
            soundEngine.playCantonSafe();
            renderer.triggerCallout(destPt.x, destPt.y, s.libertadBadge, '#22C55E');
          }

          if (
            resolution.nextState.phase !== 'PARTIDA_TERMINADA' &&
            resolution.nextState.remainingDice.length === 0 &&
            !resolution.nextState.pendingBonusRoll
          ) {
            setGameState((curr) => enterFinalizingTurn(curr));
            scheduleTimeout(() => {
              setGameState((curr) => advanceAfterAnimation(curr));
            }, 160);
            return;
          }

          setGameState((curr) => advanceAfterAnimation(curr));
        },
      });
    },
    [s.arrestBadge, s.captureBadge, s.libertadBadge, scheduleTimeout]
  );

  const handleRollDice = useCallback(() => {
    const state = gameStateRef.current;
    const renderer = rendererRef.current!;
    if (pausedRef.current) return;
    if (state.phase !== 'ESPERANDO_TIRADA') return;
    if (renderer.isAnimating()) return;

    const rolled = rollTwoDice();
    soundEngine.playDiceRoll();
    setGameState((curr) => beginDiceRoll(curr));

    scheduleTimeout(() => {
      const outcome = resolveDiceRoll(gameStateRef.current, rolled);
      if (outcome.wasThreeDoublesPenalty) {
        soundEngine.playCaptureGolpe();
        renderer.triggerCallout(674, 380, isEs ? '¡APAÑADO!' : 'LOCKED UP!', '#EF4444');
      } else if (outcome.isDoubles) {
        soundEngine.playDoublesPares();
      }
      setGameState(outcome.nextState);

      if (!outcome.wasThreeDoublesPenalty && outcome.nextState.legalMoves.length === 0) {
        scheduleTimeout(() => {
          setGameState((curr) => enterFinalizingTurn(curr));
          scheduleTimeout(() => {
            setGameState((curr) => advanceAfterAnimation(curr));
          }, 180);
        }, 650);
      }
    }, 520);
  }, [isEs, scheduleTimeout]);

  const handlePassTurn = useCallback(() => {
    const state = gameStateRef.current;
    if (pausedRef.current || state.phase !== 'SELECCIONANDO_REO') return;
    if (state.legalMoves.length > 0) return;
    setGameState((curr) => enterFinalizingTurn(curr));
    scheduleTimeout(() => {
      setGameState((curr) => advanceAfterAnimation(curr));
    }, 140);
  }, [scheduleTimeout]);

  // Unified AI Turn Driver operating on exact same GameFlowState & legal moves as human
  useEffect(() => {
    if (paused) return;
    if (gameState.phase !== 'ESPERANDO_TIRADA' && gameState.phase !== 'SELECCIONANDO_REO') return;
    const current = gameState.players[gameState.currentPlayerIdx];
    if (!current || !current.isAI) return;

    const id = scheduleTimeout(() => {
      const latest = gameStateRef.current;
      if (pausedRef.current) return;
      const active = latest.players[latest.currentPlayerIdx];
      if (!active || !active.isAI) return;

      if (latest.phase === 'ESPERANDO_TIRADA') {
        handleRollDice();
      } else if (latest.phase === 'SELECCIONANDO_REO') {
        const move = chooseAIMove(latest, latest.difficulty);
        if (move) {
          executeMove(move);
        } else {
          setGameState((curr) => enterFinalizingTurn(curr));
          scheduleTimeout(() => {
            setGameState((curr) => advanceAfterAnimation(curr));
          }, 160);
        }
      }
    }, 520);

    return () => window.clearTimeout(id);
  }, [
    gameState.phase,
    gameState.currentPlayerIdx,
    gameState.remainingDice.length,
    paused,
    scheduleTimeout,
    handleRollDice,
    executeMove,
  ]);

  // Automatic execution when a single unambiguous corrupt-police arrest is the sole legal play
  useEffect(() => {
    if (paused || isAnimatingMove) return;
    if (gameState.phase !== 'SELECCIONANDO_REO') return;
    const current = gameState.players[gameState.currentPlayerIdx];
    if (!current || current.isAI) return;
    if (gameState.legalMoves.length === 1 && gameState.legalMoves[0].isPoliceMove) {
      const id = scheduleTimeout(() => {
        const latest = gameStateRef.current;
        if (pausedRef.current || latest.phase !== 'SELECCIONANDO_REO') return;
        if (latest.legalMoves.length === 1 && latest.legalMoves[0].isPoliceMove) {
          executeMove(latest.legalMoves[0]);
        }
      }, 280);
      return () => window.clearTimeout(id);
    }
  }, [
    gameState.phase,
    gameState.currentPlayerIdx,
    gameState.legalMoves,
    paused,
    isAnimatingMove,
    scheduleTimeout,
    executeMove,
  ]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (gameStateRef.current.phase !== 'PARTIDA_TERMINADA') {
          setPaused((p) => !p);
        }
        return;
      }
      if (pausedRef.current) return;
      const st = gameStateRef.current;
      const active = st.players[st.currentPlayerIdx];
      if (!active || active.isAI) return;

      if (e.key === ' ' && st.phase === 'ESPERANDO_TIRADA') {
        e.preventDefault();
        handleRollDice();
      } else if (st.phase === 'SELECCIONANDO_REO') {
        const idx = Number(e.key) - 1;
        if (idx >= 0 && idx < st.legalMoves.length) {
          executeMove(st.legalMoves[idx]);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleRollDice, executeMove]);

  const handleToggleCorruptPolice = useCallback(() => {
    if (isAnimatingMove) return;
    const curr = gameStateRef.current;
    if (curr.phase === 'PARTIDA_TERMINADA') return;
    const nextEnabled = !curr.corruptPoliceEnabled;
    rendererRef.current?.clearPoliceVisuals();
    setResolvingPoliceArrest(false);
    setGameState((prev) => setCorruptPoliceEnabled(prev, nextEnabled));
    onCorruptPoliceChange?.(nextEnabled);
  }, [isAnimatingMove, onCorruptPoliceChange]);

  const handleRestart = () => {
    clearAllTimers();
    victoryRecordedRef.current = false;
    setIsAnimatingMove(false);
    setResolvingPoliceArrest(false);
    rendererRef.current = new LecumberriCanvasRenderer();
    setPaused(false);
    setGameState(
      createInitialGameState({
        ...setup,
        corruptPoliceEnabled: gameStateRef.current.corruptPoliceEnabled,
      })
    );
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (paused) return;
    const canvas = canvasRef.current;
    const renderer = rendererRef.current;
    if (!canvas || !renderer) return;

    const rect = canvas.getBoundingClientRect();
    const normX = (e.clientX - rect.left) / rect.width;
    const normY = (e.clientY - rect.top) / rect.height;

    const hit = renderer.hitTest(normX, normY, INTERFACE_W, INTERFACE_H, gameState);
    if (!hit) return;

    if (hit.type === 'WATCHTOWER') {
      handleRollDice();
    } else if (hit.type === 'DEST_MOVE' && hit.move) {
      executeMove(hit.move);
    } else if (hit.type === 'TOKEN' && hit.tokenId) {
      const tokenMoves = gameState.legalMoves.filter((m) => m.tokenId === hit.tokenId);
      if (tokenMoves.length === 1) {
        executeMove(tokenMoves[0]);
      } else if (tokenMoves.length > 1) {
        setGameState((curr) => ({
          ...curr,
          selectedTokenId: curr.selectedTokenId === hit.tokenId ? null : hit.tokenId!,
        }));
      }
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const renderer = rendererRef.current;
    const canvas = canvasRef.current;
    if (!renderer || !canvas || !showCoordinatesRef.current) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const sx = ((e.clientX - rect.left) / rect.width) * INTERFACE_W;
    const sy = ((e.clientY - rect.top) / rect.height) * INTERFACE_H;
    const g = screenToGeometric(sx, sy);
    if (g.y >= 0 && g.y < 16 && g.x >= 0 && g.x < 16) {
      renderer.setHoveredCoord(geometricToLogical(g.y, g.x));
    } else {
      renderer.setHoveredCoord(null);
    }
  };

  const handleCanvasPointerLeave = () => {
    rendererRef.current?.setHoveredCoord(null);
  };

  const currentPlayer = gameState.players[gameState.currentPlayerIdx];
  const currentPalette = COLOR_PALETTE[currentPlayer.color];
  const isHumanTurn = !currentPlayer.isAI;
  const canRoll = isHumanTurn && gameState.phase === 'ESPERANDO_TIRADA' && !isAnimatingMove;
  const isRolling = gameState.phase === 'MOSTRANDO_DADOS';
  const isSelecting = isHumanTurn && gameState.phase === 'SELECCIONANDO_REO' && !isAnimatingMove;

  const handleSelectSquadPrisoner = (tok: TokenState) => {
    if (!isSelecting) return;
    const moves = gameState.legalMoves.filter((m) => m.tokenId === tok.id);
    if (moves.length === 0) return;
    if (moves.length === 1) {
      executeMove(moves[0]);
    } else {
      setGameState((curr) => ({
        ...curr,
        selectedTokenId: curr.selectedTokenId === tok.id ? null : tok.id,
      }));
    }
  };

  const movableTokenIds = useMemo(
    () => new Set(gameState.legalMoves.map((m) => m.tokenId)),
    [gameState.legalMoves]
  );

  const displayedMoves = useMemo(
    () =>
      gameState.selectedTokenId
        ? gameState.legalMoves.filter((m) => m.tokenId === gameState.selectedTokenId)
        : gameState.legalMoves,
    [gameState.legalMoves, gameState.selectedTokenId]
  );

  const primaryActionMove = displayedMoves[0] || null;

  const getStatusText = (): string => {
    switch (gameState.phase) {
      case 'ESPERANDO_TIRADA':
        if (currentPlayer.isAI) return s.aiThinking;
        if (gameState.consecutiveDoubles === 2) return s.doublesWarn;
        if (gameState.consecutiveDoubles > 0) return s.doublesBonus;
        return s.rollPrompt;
      case 'MOSTRANDO_DADOS':
        return s.rolling;
      case 'SELECCIONANDO_REO':
        if (currentPlayer.isAI) return s.aiThinking;
        if (gameState.legalMoves.length === 0) return s.noMoves;
        return gameState.selectedTokenId ? s.pickDestination : s.chooseMove;
      case 'VALIDANDO_MOVIMIENTO':
        return s.validatingMove;
      case 'ANIMANDO_MOVIMIENTO':
        return s.animatingLabel;
      case 'RESOLVIENDO_CAPTURA':
        return resolvingPoliceArrest ? s.resolvingArrest : s.resolvingCapture;
      case 'FINALIZANDO_TURNO':
        return s.finalizingTurn;
      case 'PARTIDA_TERMINADA':
        return s.victoryTitle;
    }
  };
  const statusText = getStatusText();

  const tokenRoleLabel = (tok: TokenState) => {
    if (tok.isPolice) return s.policeShort;
    if (tok.location === 'CELDA') return s.cellShort;
    if (tok.location === 'ALT_LANE') return s.altSafeShort;
    if (tok.location === 'TRACK') return s.trackShort;
    if (tok.location === 'CANTON') return s.cantonShort;
    return s.freeShort;
  };

  const formatMoveLabel = (m: LegalMoveOption) => {
    const tok = currentPlayer.tokens.find((t) => t.id === m.tokenId);
    const partner = m.partnerTokenId
      ? currentPlayer.tokens.find((t) => t.id === m.partnerTokenId)
      : undefined;
    const prefix = SquadPrefix[currentPlayer.color] || 'P';
    const shortId = tok?.isPolice ? `${prefix}★` : `${prefix}${(tok?.tokenNumber ?? 0) + 1}`;
    const pairId = partner
      ? `${shortId}+${prefix}${(partner.tokenNumber ?? 0) + 1}`
      : shortId;

    let action: string;
    if (m.kind === 'ESCAPE_DOUBLE6_PAIR') {
      action = `${pairId} · ${s.escapePairLabel}`;
    } else if (m.kind === 'ESCAPE_DOUBLE6_ADV6') {
      action = `${shortId} · ${s.escapeAdv6Label}`;
    } else if (m.kind === 'ESCAPE_6_3') {
      action = `${shortId} · ${s.escape63Label}`;
    } else if (m.kind === 'ESCAPE_SINGLE' || m.kind === 'ESCAPE_SUM6') {
      action = `${shortId} · ${s.escapeLabel}`;
    } else if (m.kind === 'ADVANCE_TOWER') {
      action = `${pairId} · ${s.towerMoveLabel} +${m.steps}`;
    } else if (m.kind === 'ENTER_ALT_LANE') {
      action = `${shortId} · ${s.safeRouteLabel} +${m.steps}`;
    } else if (m.kind === 'CAPTURE_BONUS_10') {
      action = `${shortId} · ${s.bonus10Label}`;
    } else if (m.isPoliceMove) {
      action = `${shortId} · ${s.policePatrolLabel} (+${m.steps})`;
    } else {
      action = `${shortId} · +${m.steps}`;
    }
    if (m.isPoliceMove && m.willCaptureTokenIds.length > 0) return `${action} · ${s.arrestBadge}`;
    if (m.willCaptureTokenIds.length > 0) return `${action} · ${s.captureBadge}`;
    if (m.willReachLibertad) return `${action} · ${s.libertadBadge}`;
    return action;
  };

  const recentLogs = useMemo(() => gameState.logs.slice(0, 8), [gameState.logs]);
  const winnerPlayer =
    gameState.winnerIndex !== null ? gameState.players[gameState.winnerIndex] : null;

  return (
    <div className="relative flex h-[100dvh] w-full flex-col overflow-hidden bg-[#070B11] text-[#F1EDE4] select-none">
      {/* Subtle seamless Lecumberri ambient night frame around side HUDs */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <img
          src={AMBIENT_BG_URL}
          alt=""
          draggable={false}
          className="h-full w-full object-cover object-center opacity-22 blur-[3px] scale-105"
        />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,rgba(11,17,26,0.38)_0%,rgba(7,11,17,0.92)_85%)]" />
      </div>

      {/* PORTRAIT FALLBACK (Clear Orientation Prompt + Non-Overlapping Vertical Layout) */}
      {!isLandscape && (
        <div className="relative z-10 flex h-full w-full flex-col">
          {/* Prominent Landscape Rotation Guidance */}
          <div className="flex shrink-0 items-center justify-between gap-2.5 border-b border-[#38BDF8]/40 bg-[#0F2236] px-3 py-1.5 safe-top">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#38BDF8]/20 text-[#38BDF8]">
                <RotateCw className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="truncate text-xs font-bold text-[#E0F2FE]">{s.rotateTitle}</div>
                <div className="truncate text-[10px] text-[#93C5FD]">{s.rotateDesc}</div>
              </div>
            </div>
          </div>

          {/* Compact Portrait Header */}
          <header className="flex shrink-0 items-center justify-between border-b border-[#243244] bg-[#0E1520]/95 px-3 py-1.5">
            <div className="flex min-w-0 items-center gap-2">
              <div
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border"
                style={{
                  borderColor: currentPalette.hex,
                  backgroundColor: `${currentPalette.darkHex}44`,
                }}
              >
                {currentPlayer.isAI ? (
                  <Bot className="w-4 h-4" style={{ color: currentPalette.hex }} />
                ) : (
                  <User className="w-4 h-4" style={{ color: currentPalette.hex }} />
                )}
              </div>
              <div className="min-w-0">
                <div className="truncate text-xs font-bold text-[#F1EDE4]">
                  {`${s.turnOf} ${currentPlayer.name}`}
                </div>
                <div className="font-mono-tabular text-[10px] text-[#9AA3B0]">
                  {isEs ? currentPalette.teamEs : currentPalette.teamEn} · R{gameState.turnNumber}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <WoodenDiceBox
                dice={gameState.dice}
                remainingDice={gameState.remainingDice}
                isRolling={isRolling}
                canRoll={canRoll}
                isSelecting={isSelecting}
                lang={lang}
                onRoll={handleRollDice}
                compact
              />
              <button
                type="button"
                onClick={toggleCoordinates}
                className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg border cursor-pointer transition-colors ${
                  showCoordinates
                    ? 'border-[#38BDF8] bg-[#19304A] text-[#38BDF8]'
                    : 'border-[#2C3A4E] bg-[#16202F] text-[#9AA3B0]'
                }`}
                title={showCoordinates ? s.coordsHideTitle : s.coordsShowTitle}
                aria-label={s.coordsBtn}
                aria-pressed={showCoordinates}
              >
                <Grid3x3 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onOpenRules}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg border border-[#2C3A4E] bg-[#16202F] text-[#38BDF8] cursor-pointer"
                aria-label={s.rulesBtn}
              >
                <BookOpen className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onToggleMute}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg border border-[#2C3A4E] bg-[#16202F] text-[#9AA3B0] cursor-pointer"
                aria-label={muted ? 'Unmute' : 'Mute'}
              >
                {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4 text-[#38BDF8]" />}
              </button>
              <button
                type="button"
                onClick={() => setPaused(true)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg border border-[#2C3A4E] bg-[#16202F] text-[#F1EDE4] cursor-pointer"
                aria-label="Pause"
              >
                <Pause className="w-4 h-4" />
              </button>
            </div>
          </header>

          {/* Portrait 4-Team Compact Summary Row */}
          <div className="grid shrink-0 grid-cols-4 gap-1 bg-[#0B111A] px-2 py-1 border-b border-[#1E2A3A]">
            {gameState.players.map((p, idx) => {
              const pal = COLOR_PALETTE[p.color];
              const isActive = idx === gameState.currentPlayerIdx;
              const freeCount = p.tokens.filter((t) => !t.isPolice && t.location === 'LIBERTAD').length;
              return (
                <div
                  key={p.id}
                  className="rounded border px-1.5 py-0.5 text-center"
                  style={{
                    borderColor: isActive ? pal.hex : '#202C3D',
                    backgroundColor: isActive ? '#162336' : '#0E1520',
                  }}
                >
                  <div className="truncate text-[10px] font-bold" style={{ color: pal.hex }}>
                    {p.name}
                  </div>
                  <div className="font-mono-tabular text-[10px] text-[#CBD5E1]">{freeCount}/4</div>
                </div>
              );
            })}
          </div>

          {/* Dedicated Status Strip Above Board (zero overlap with board tiles) */}
          <div className="shrink-0 border-b border-[#1E2A3A] bg-[#0C1420] px-3 py-1 text-center">
            <span className="text-xs font-bold text-[#E0F2FE]">{statusText}</span>
          </div>

          {/* Portrait Cropped Courtyard Stage */}
          <div
            ref={portraitStageRef}
            className="relative flex-1 min-h-0 w-full overflow-hidden bg-[#0B111A]"
          >
            <div
              className="absolute left-1/2 top-1/2"
              style={{
                width: INTERFACE_W,
                height: INTERFACE_H,
                transform: `translate(-50%, -54.5%) scale(${portraitCropScale})`,
                transformOrigin: 'center center',
              }}
            >
              <img
                src={INTERFACE_BG_URL}
                alt="Tablero de Lecumberri"
                draggable={false}
                className="pointer-events-none absolute inset-0 h-full w-full select-none"
              />
              <canvas
                ref={canvasRef}
                onPointerDown={handleCanvasPointerDown}
                onPointerMove={handleCanvasPointerMove}
                onPointerLeave={handleCanvasPointerLeave}
                className="touch-board absolute inset-0 h-full w-full cursor-pointer"
              />
            </div>
          </div>

          {/* Portrait Bottom Thumb Console */}
          <aside className="relative z-10 flex shrink-0 flex-col gap-2 border-t border-[#243244] bg-[#0E1520] px-3 py-2 safe-bottom">
            <div className="flex items-center gap-2.5">
              <div className="flex-1 min-w-0 space-y-1.5">
                <div className="grid grid-cols-4 gap-1.5">
                  {currentPlayer.tokens.map((tok) => {
                    const canMove = isSelecting && movableTokenIds.has(tok.id);
                    const isSel = gameState.selectedTokenId === tok.id;
                    return (
                      <button
                        key={tok.id}
                        type="button"
                        disabled={!canMove}
                        onClick={() => handleSelectSquadPrisoner(tok)}
                        className={`min-h-[44px] rounded-lg border px-1 py-1 text-center transition-colors ${
                          tok.isPolice ? 'col-span-4' : ''
                        } ${
                          isSel
                            ? 'border-[#38BDF8] bg-[#1E3A5F] text-[#F1EDE4] cursor-pointer'
                            : canMove
                              ? 'border-[#38BDF8]/50 bg-[#182232] text-[#F1EDE4] cursor-pointer'
                              : 'border-[#243244] bg-[#0B111A] text-[#64748B] cursor-default'
                        }`}
                      >
                        <div className="truncate text-[10px] font-bold">
                          {tok.isPolice ? `★ ${tok.codeName}` : tok.codeName}
                        </div>
                        <div className="text-[9px] opacity-80">{tokenRoleLabel(tok)}</div>
                      </button>
                    );
                  })}
                </div>

                {isSelecting && displayedMoves.length > 0 && (
                  <div className="flex gap-1.5 overflow-x-auto slim-scroll pb-0.5">
                    {displayedMoves.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => executeMove(m)}
                        className={`min-h-[40px] shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-bold cursor-pointer whitespace-nowrap ${
                          m.willCaptureTokenIds.length > 0
                            ? 'border-[#EF4444] bg-[#EF4444]/20 text-[#FCA5A5]'
                            : 'border-[#38BDF8]/50 bg-[#1B314E] text-[#E0F2FE]'
                        }`}
                      >
                        {formatMoveLabel(m)}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="button"
                disabled={!canRoll && !(isSelecting && primaryActionMove)}
                onClick={() => {
                  if (canRoll) handleRollDice();
                  else if (isSelecting && primaryActionMove) executeMove(primaryActionMove);
                }}
                className={`flex h-[64px] w-[64px] shrink-0 flex-col items-center justify-center rounded-full border-2 font-display font-extrabold shadow-xl transition-all ${
                  canRoll
                    ? 'border-[#BAE6FD] bg-gradient-to-b from-[#38BDF8] to-[#0284C7] text-[#08121E] active:scale-95 cursor-pointer'
                    : isSelecting && primaryActionMove
                      ? 'border-[#FDE68A] bg-gradient-to-b from-[#F59E0B] to-[#B45309] text-[#0D1014] active:scale-95 cursor-pointer'
                      : 'border-[#334155] bg-[#16202E] text-[#64748B] cursor-default'
                }`}
              >
                <Footprints className="w-5 h-5" />
                <span className="text-xs">{canRoll ? s.rollDice : isEs ? 'MOVER' : 'MOVE'}</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* LANDSCAPE 3-COLUMN HORIZONTAL COMPOSITION (~14% Left HUD | ~70% Lecumberri Stage | ~16-18% Right HUD) */}
      {isLandscape && (
        <div className="relative z-10 flex h-full w-full flex-row items-stretch gap-2 px-2 py-1.5 sm:gap-2.5 sm:px-3 sm:py-2 safe-x overflow-hidden">
          {/* ZONA IZQUIERDA (~13–15%): Turno Activo + Escuadrones */}
          <aside className="flex w-[14%] min-w-[116px] sm:min-w-[128px] max-w-[228px] shrink-0 flex-col gap-1.5 min-h-0">
            {/* Active Turn & Match Info Card */}
            <div className="shrink-0 rounded-xl border border-[#28384E] bg-[#0D1522]/94 p-2 shadow-xl">
              <div className="flex items-center justify-between gap-1 text-[10px] font-bold tracking-wider text-[#9AA3B0]">
                <span className="font-display text-xs font-extrabold text-[#F1EDE4] tracking-wider">
                  POLEANA
                </span>
                <span className="font-mono-tabular text-[#38BDF8]">R{gameState.turnNumber}</span>
              </div>

              <div className="mt-1.5 flex items-center gap-2">
                <div
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border"
                  style={{
                    borderColor: currentPalette.hex,
                    backgroundColor: `${currentPalette.darkHex}44`,
                    color: currentPalette.hex,
                  }}
                >
                  {currentPlayer.isAI ? <Bot className="w-4 h-4" /> : <User className="w-4 h-4" />}
                </div>
                <div className="min-w-0 flex-1 leading-tight">
                  <div className="truncate text-xs font-bold text-[#F1EDE4]">
                    {currentPlayer.name}
                  </div>
                  <div
                    className="truncate text-[10px] font-semibold"
                    style={{ color: currentPalette.hex }}
                  >
                    {isEs ? currentPalette.teamEs : currentPalette.teamEn}
                  </div>
                </div>
              </div>

              <div className="mt-1.5 flex items-center justify-between text-[10px] text-[#9AA3B0] border-t border-[#1D293B] pt-1">
                <span className="truncate">{getModeLabel(gameState.mode, lang)}</span>
                <span className="shrink-0 font-semibold text-[#CBD5E1]">
                  {currentPlayer.isAI ? s.bot : s.human}
                </span>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={gameState.corruptPoliceEnabled}
                disabled={isAnimatingMove}
                onClick={handleToggleCorruptPolice}
                className={`mt-1.5 flex w-full items-center justify-between gap-1.5 rounded-md border px-2 py-1 text-[10px] font-bold transition-colors ${
                  isAnimatingMove ? 'opacity-60 cursor-default' : 'cursor-pointer'
                } ${
                  gameState.corruptPoliceEnabled
                    ? 'border-[#F59E0B]/70 bg-[#F59E0B]/15 text-[#FDE68A]'
                    : 'border-[#243244] bg-[#090F18] text-[#9AA3B0] hover:border-[#38BDF8]'
                }`}
              >
                <span className="flex items-center gap-1 truncate">
                  <Shield className="w-3 h-3 shrink-0" />
                  <span className="truncate">{s.corruptPoliceToggle}</span>
                </span>
                <span className="shrink-0">
                  {gameState.corruptPoliceEnabled ? s.corruptPoliceOn : s.corruptPoliceOff}
                </span>
              </button>
            </div>

            {/* 4 Squads Stacked Vertically */}
            <div className="flex flex-1 min-h-0 flex-col rounded-xl border border-[#243244] bg-[#0D1522]/92 p-1.5 shadow-xl">
              <div className="px-1 pb-1 text-[10px] font-bold uppercase tracking-wider text-[#9AA3B0]">
                {s.squadsTitle}
              </div>

              <div className="flex flex-1 min-h-0 flex-col justify-between gap-1 overflow-y-auto slim-scroll">
                {gameState.players.map((p, idx) => {
                  const pal = COLOR_PALETTE[p.color];
                  const isActive = idx === gameState.currentPlayerIdx;
                  const cellCount = p.tokens.filter((t) => !t.isPolice && t.location === 'CELDA').length;
                  const trackCount = p.tokens.filter(
                    (t) => !t.isPolice && (t.location === 'TRACK' || t.location === 'ALT_LANE')
                  ).length;
                  const cantonCount = p.tokens.filter((t) => !t.isPolice && t.location === 'CANTON').length;
                  const freeCount = p.tokens.filter((t) => !t.isPolice && t.location === 'LIBERTAD').length;

                  return (
                    <div
                      key={p.id}
                      className={`flex flex-1 min-h-[46px] flex-col justify-center rounded-lg border px-2 py-1 transition-colors ${
                        isActive
                          ? 'bg-[#152336]/95 shadow-md'
                          : 'border-[#1E2A3B] bg-[#0A1019]/85 opacity-85'
                      }`}
                      style={
                        isActive
                          ? {
                              borderColor: pal.hex,
                              boxShadow: `0 0 14px -5px ${pal.glowHex}`,
                            }
                          : undefined
                      }
                    >
                      <div className="flex items-center justify-between gap-1">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-[2px]"
                            style={{ backgroundColor: pal.hex }}
                          />
                          <span className="truncate text-[11px] font-bold text-[#F1EDE4]">
                            {p.name}
                          </span>
                        </div>
                        <span
                          className="shrink-0 text-[9px] font-bold uppercase"
                          style={{ color: isActive ? pal.hex : '#64748B' }}
                        >
                          {isActive ? s.turnTag : p.isAI ? s.bot : s.human}
                        </span>
                      </div>

                      {/* Compact tabular counts */}
                      <div className="mt-1 grid grid-cols-4 gap-1 text-center font-mono-tabular text-[10px]">
                        <div className="rounded bg-[#070B11]/75 py-0.5 text-[#CBD5E1]" title={s.inCell}>
                          {cellCount}
                        </div>
                        <div className="rounded bg-[#070B11]/75 py-0.5 text-[#38BDF8]" title={s.onTrack}>
                          {trackCount}
                        </div>
                        <div className="rounded bg-[#070B11]/75 py-0.5 text-[#FBBF24]" title={s.inCanton}>
                          {cantonCount}
                        </div>
                        <div
                          className="rounded bg-[#070B11]/75 py-0.5 font-bold text-[#22C55E]"
                          title={s.inFreedom}
                        >
                          {freeCount}
                        </div>
                      </div>

                      {/* Freedom progress bar */}
                      <div className="mt-1 flex items-center gap-1.5">
                        <div className="h-1 flex-1 overflow-hidden rounded-full bg-[#1B2638]">
                          <div
                            className="h-full transition-all duration-300"
                            style={{
                              width: `${(freeCount / 4) * 100}%`,
                              backgroundColor: pal.hex,
                            }}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Tiny legend footer for the 4 columns */}
              <div className="mt-1 grid grid-cols-4 gap-1 text-center text-[8px] font-semibold text-[#64748B]">
                <span className="truncate">{s.cellShort}</span>
                <span className="truncate">{s.trackShort}</span>
                <span className="truncate">{s.cantonShort}</span>
                <span className="truncate">{s.freeShort}</span>
              </div>
            </div>
          </aside>

          {/* ZONA CENTRAL (~68–73%): Maqueta Arquitectónica 2.5D de Lecumberri (cero controles tapando casillas) */}
          <main
            ref={centerStageRef}
            className="relative flex flex-1 min-w-0 h-full items-center justify-center overflow-hidden"
          >
            {/* Scaled Architectural Compound Viewport */}
            <div
              className="relative overflow-hidden rounded-xl border border-[#26364D]/85 shadow-[0_0_55px_rgba(0,0,0,0.9)]"
              style={{
                width: Math.round(SCENE_CROP.w * sceneScale),
                height: Math.round(SCENE_CROP.h * sceneScale),
              }}
            >
              <div
                style={{
                  width: SCENE_CROP.w,
                  height: SCENE_CROP.h,
                  transform: `scale(${sceneScale})`,
                  transformOrigin: 'top left',
                }}
                className="relative"
              >
                {/* Exact 1344x756 Native Artwork & Homography Canvas translated into the cropped compound viewport */}
                <div
                  className="absolute"
                  style={{
                    left: -SCENE_CROP.x,
                    top: -SCENE_CROP.y,
                    width: INTERFACE_W,
                    height: INTERFACE_H,
                  }}
                >
                  <img
                    src={INTERFACE_BG_URL}
                    alt="Maqueta Arquitectónica Poleana Lecumberri 2.5D"
                    draggable={false}
                    className="pointer-events-none absolute inset-0 h-full w-full select-none"
                  />

                  <canvas
                    ref={canvasRef}
                    onPointerDown={handleCanvasPointerDown}
                    onPointerMove={handleCanvasPointerMove}
                    onPointerLeave={handleCanvasPointerLeave}
                    className="touch-board absolute inset-0 h-full w-full cursor-pointer"
                  />

                  {/* Live Turn/Action Status Banner aligned strictly in the top architectural gate margin (well above y=227 board tiles) */}
                  <div
                    className="pointer-events-none absolute flex items-center justify-center rounded-xl border border-[#38BDF8]/70 bg-[#122338]/95 px-4 shadow-lg"
                    style={{ left: 520, top: 82, width: 304, height: 46 }}
                  >
                    <span className="truncate text-[15px] font-bold tracking-wide text-[#F1EDE4]">
                      {statusText}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </main>

          {/* ZONA DERECHA (~17–19%): Utilidades + Dados 3D + FUGA + Selector de Reos/Jugadas + Bitácora */}
          <aside className="flex w-[18%] min-w-[156px] sm:min-w-[172px] max-w-[276px] shrink-0 flex-col gap-1.5 min-h-0">
            {/* Top utility actions */}
            <div className="flex shrink-0 items-center justify-between gap-1.5 rounded-xl border border-[#243244] bg-[#0D1522]/94 p-1.5 shadow-lg">
              <button
                type="button"
                onClick={toggleCoordinates}
                className={`min-h-[38px] min-w-[38px] sm:min-h-[42px] sm:min-w-[42px] flex items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                  showCoordinates
                    ? 'border-[#38BDF8] bg-[#19304A] text-[#38BDF8]'
                    : 'border-[#2C3A4E] bg-[#162232] text-[#9AA3B0] hover:border-[#38BDF8]'
                }`}
                title={showCoordinates ? s.coordsHideTitle : s.coordsShowTitle}
                aria-label={s.coordsBtn}
                aria-pressed={showCoordinates}
              >
                <Grid3x3 className="w-4 h-4 shrink-0" />
              </button>
              <button
                type="button"
                onClick={onOpenRules}
                className="min-h-[38px] sm:min-h-[42px] flex-1 inline-flex items-center justify-center gap-1 rounded-lg border border-[#2C3A4E] bg-[#162232] px-2 text-xs font-semibold text-[#38BDF8] hover:border-[#38BDF8] transition-colors cursor-pointer whitespace-nowrap"
                title={s.rulesBtn}
                aria-label={s.rulesBtn}
              >
                <BookOpen className="w-4 h-4 shrink-0" />
                <span className="hidden xl:inline">{s.rulesBtn}</span>
              </button>
              <button
                type="button"
                onClick={onToggleMute}
                className="min-h-[38px] min-w-[38px] sm:min-h-[42px] sm:min-w-[42px] flex items-center justify-center rounded-lg border border-[#2C3A4E] bg-[#162232] text-[#F1EDE4] hover:border-[#38BDF8] transition-colors cursor-pointer"
                aria-label={muted ? 'Unmute' : 'Mute'}
              >
                {muted ? (
                  <VolumeX className="w-4 h-4 text-[#9AA3B0]" />
                ) : (
                  <Volume2 className="w-4 h-4 text-[#38BDF8]" />
                )}
              </button>
              <button
                type="button"
                onClick={() => setPaused(true)}
                className="min-h-[38px] min-w-[38px] sm:min-h-[42px] sm:min-w-[42px] flex items-center justify-center rounded-lg border border-[#2C3A4E] bg-[#162232] text-[#F1EDE4] hover:border-[#38BDF8] transition-colors cursor-pointer"
                aria-label="Pause"
              >
                <Pause className="w-4 h-4" />
              </button>
            </div>

            {/* 3D Wooden Dice Tray */}
            <WoodenDiceBox
              dice={gameState.dice}
              remainingDice={gameState.remainingDice}
              isRolling={isRolling}
              canRoll={canRoll}
              isSelecting={isSelecting}
              lang={lang}
              onRoll={handleRollDice}
            />

            {/* Primary Roll / Action Controls (Strictly mutually exclusive by GameFlowState) */}
            <div className="flex shrink-0 flex-col gap-1.5 rounded-xl border border-[#243244] bg-[#0D1522]/94 p-2 shadow-lg">
              <button
                type="button"
                disabled={!canRoll && !(isSelecting && primaryActionMove)}
                onClick={() => {
                  if (canRoll) handleRollDice();
                  else if (isSelecting && primaryActionMove) executeMove(primaryActionMove);
                }}
                className={`min-h-[42px] sm:min-h-[48px] w-full inline-flex items-center justify-center gap-2 rounded-xl border-2 px-3 font-display text-base sm:text-lg font-extrabold tracking-wider shadow-lg transition-all ${
                  canRoll
                    ? 'border-[#BAE6FD] bg-gradient-to-b from-[#38BDF8] to-[#0284C7] text-[#08121E] hover:brightness-110 active:scale-[0.98] cursor-pointer'
                    : isSelecting && primaryActionMove
                      ? 'border-[#FDE68A] bg-gradient-to-b from-[#F59E0B] to-[#B45309] text-[#0D1014] hover:brightness-110 active:scale-[0.98] cursor-pointer'
                      : 'border-[#2C3A4E] bg-[#141D2B] text-[#64748B] cursor-default'
                }`}
              >
                <Footprints className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
                <span className="truncate">
                  {canRoll
                    ? `${s.rollDice} · ${s.rollCta}`
                    : isSelecting
                      ? isEs
                        ? 'MOVER'
                        : 'MOVE'
                      : statusText}
                </span>
              </button>

              <div className="flex items-center justify-between gap-1 px-0.5 text-[10px]">
                <span className="truncate text-[#9AA3B0]">
                  {isSelecting
                    ? `${gameState.legalMoves.length} ${
                        gameState.legalMoves.length === 1 ? s.oneActionAvail : s.actionsAvail
                      }`
                    : canRoll
                      ? s.readyToRoll
                      : statusText}
                </span>
                {gameState.remainingDice.length > 0 && (
                  <span className="font-mono-tabular font-bold text-[#38BDF8] shrink-0">
                    [{gameState.remainingDice.join('·')}]
                  </span>
                )}
              </div>

              {/* In-panel Prisoner & Move Selector (never overlaps board tiles) */}
              {isSelecting && (
                <div className="mt-0.5 space-y-1.5 border-t border-[#1D293B] pt-1.5">
                  <div className="grid grid-cols-2 gap-1">
                    {currentPlayer.tokens.map((tok, idx) => {
                      const canMove = movableTokenIds.has(tok.id);
                      const isSel = gameState.selectedTokenId === tok.id;
                      const prefix = SquadPrefix[currentPlayer.color] || 'P';
                      return (
                        <button
                          key={tok.id}
                          type="button"
                          disabled={!canMove}
                          onClick={() => handleSelectSquadPrisoner(tok)}
                          className={`min-h-[34px] flex items-center justify-between gap-1 rounded-lg border px-1.5 py-1 text-left transition-colors ${
                            tok.isPolice ? 'col-span-2' : ''
                          } ${
                            isSel
                              ? 'border-[#38BDF8] bg-[#1E3A5F] text-[#F1EDE4] cursor-pointer'
                              : canMove
                                ? 'border-[#38BDF8]/55 bg-[#162336] text-[#F1EDE4] hover:border-[#38BDF8] cursor-pointer'
                                : 'border-[#1E2A3B] bg-[#0A1019]/80 text-[#64748B] cursor-default'
                          }`}
                        >
                          <span className="truncate text-[10px] font-bold">
                            <span
                              className="font-mono-tabular mr-1"
                              style={{
                                color: canMove
                                  ? tok.isPolice
                                    ? '#F59E0B'
                                    : currentPalette.hex
                                  : '#64748B',
                              }}
                            >
                              {tok.isPolice ? `${prefix}★` : `${prefix}${idx + 1}`}
                            </span>
                            {tok.codeName}
                          </span>
                          {tok.location === 'LIBERTAD' && (
                            <Check className="w-3 h-3 text-[#22C55E] shrink-0" />
                          )}
                        </button>
                      );
                    })}
                  </div>

                  <div className="max-h-[112px] space-y-1 overflow-y-auto slim-scroll pr-0.5">
                    {displayedMoves.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => executeMove(m)}
                        className={`min-h-[34px] w-full truncate rounded-lg border px-2 py-1 text-left text-[11px] font-bold transition-colors cursor-pointer ${
                          m.willCaptureTokenIds.length > 0
                            ? 'border-[#EF4444] bg-[#EF4444]/20 text-[#FCA5A5] hover:bg-[#EF4444]/32'
                            : m.willReachLibertad
                              ? 'border-[#22C55E] bg-[#22C55E]/20 text-[#86EFAC] hover:bg-[#22C55E]/32'
                              : 'border-[#38BDF8]/65 bg-[#1B3352] text-[#E0F2FE] hover:bg-[#23436B]'
                        }`}
                      >
                        {formatMoveLabel(m)}
                      </button>
                    ))}
                    {gameState.legalMoves.length === 0 && (
                      <button
                        type="button"
                        onClick={handlePassTurn}
                        className="min-h-[34px] w-full inline-flex items-center justify-center gap-1 rounded-lg border border-[#3B4E64] bg-[#16202F] px-2 py-1 text-xs font-semibold text-[#CBD5E1] hover:border-[#38BDF8] cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>{s.endTurn}</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Compact Yard Events Log (fills remaining right-column space smoothly) */}
            <div className="flex flex-1 min-h-0 flex-col rounded-xl border border-[#243244] bg-[#0D1522]/90 p-2 shadow-lg">
              <div className="flex items-center justify-between border-b border-[#1D293B] pb-1">
                <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#9AA3B0]">
                  <ScrollText className="w-3 h-3 text-[#38BDF8]" />
                  <span>{s.eventsTitle}</span>
                </div>
                <span className="font-mono-tabular text-[10px] text-[#64748B]">
                  {gameState.logs.length}
                </span>
              </div>

              <div className="mt-1 flex-1 min-h-0 space-y-1 overflow-y-auto slim-scroll pr-0.5">
                {recentLogs.map((entry, idx) => (
                  <div
                    key={entry.id}
                    className={`flex items-start gap-1.5 rounded-md px-1.5 py-1 text-[10px] leading-snug ${
                      idx === 0
                        ? 'bg-[#162336] font-medium text-[#E0F2FE]'
                        : 'bg-[#080D15]/60 text-[#9AA3B0]'
                    }`}
                  >
                    <span
                      className="mt-1 h-1.5 w-1.5 shrink-0 rounded-[2px]"
                      style={{ backgroundColor: COLOR_PALETTE[entry.playerColor].hex }}
                    />
                    <span className="min-w-0 flex-1">{isEs ? entry.textEs : entry.textEn}</span>
                  </div>
                ))}
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* PAUSE MODAL */}
      {paused && gameState.phase !== 'PARTIDA_TERMINADA' && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-sm rounded-xl border border-[#2C3A4E] bg-[#111926] p-6 shadow-2xl">
            <h2 className="font-display text-3xl font-bold text-[#F1EDE4]">{s.pausedTitle}</h2>
            <p className="mt-1 text-xs text-[#9AA3B0]">
              {getModeLabel(gameState.mode, lang)} · {s.round} {gameState.turnNumber}
            </p>
            <div className="mt-5 space-y-2.5">
              <button
                type="button"
                onClick={() => setPaused(false)}
                className="min-h-[48px] w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#38BDF8] font-bold text-[#08121E] hover:bg-[#7DD3FC] cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>{s.resume}</span>
              </button>
              <button
                type="button"
                role="switch"
                aria-checked={gameState.corruptPoliceEnabled}
                disabled={isAnimatingMove}
                onClick={handleToggleCorruptPolice}
                className={`min-h-[48px] w-full flex items-center justify-between gap-2 rounded-lg border px-3.5 text-xs font-bold transition-colors ${
                  isAnimatingMove ? 'opacity-60 cursor-default' : 'cursor-pointer'
                } ${
                  gameState.corruptPoliceEnabled
                    ? 'border-[#F59E0B] bg-[#F59E0B]/18 text-[#FDE68A]'
                    : 'border-[#2C3A4E] bg-[#182232] text-[#CBD5E1] hover:border-[#38BDF8]'
                }`}
              >
                <span className="flex items-center gap-2">
                  <Shield className="w-4 h-4 shrink-0" />
                  <span>{s.corruptPoliceToggle}</span>
                </span>
                <span>
                  {gameState.corruptPoliceEnabled ? s.corruptPoliceOn : s.corruptPoliceOff}
                </span>
              </button>
              <button
                type="button"
                onClick={handleRestart}
                className="min-h-[48px] w-full inline-flex items-center justify-center gap-2 rounded-lg border border-[#2C3A4E] bg-[#182232] font-semibold text-[#F1EDE4] hover:border-[#38BDF8] cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>{s.restart}</span>
              </button>
              <button
                type="button"
                onClick={onExitToTitle}
                className="min-h-[48px] w-full rounded-lg border border-[#243244] bg-transparent font-medium text-[#9AA3B0] hover:text-[#F1EDE4] cursor-pointer"
              >
                {s.backToTitle}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* VICTORY MODAL */}
      {gameState.phase === 'PARTIDA_TERMINADA' && winnerPlayer && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/85 p-4">
          <div className="w-full max-w-md rounded-xl border border-[#38BDF8]/60 bg-[#111926] p-6 shadow-2xl">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#38BDF8]/20 text-[#38BDF8]">
                <Trophy className="w-6 h-6" />
              </div>
              <div>
                <h2 className="font-display text-3xl font-extrabold text-[#F1EDE4]">
                  {s.victoryTitle}
                </h2>
                <p className="text-sm text-[#CBD5E1]">
                  <span
                    className="font-bold"
                    style={{ color: COLOR_PALETTE[winnerPlayer.color].hex }}
                  >
                    {winnerPlayer.name}
                  </span>{' '}
                  {s.victorySubtitle}
                </p>
              </div>
            </div>

            <div className="mt-5 divide-y divide-[#243244] rounded-lg border border-[#243244] bg-[#0B111A]/80 px-3.5">
              {gameState.players.map((p) => (
                <div key={p.id} className="flex items-center justify-between py-2.5 text-sm">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-3 w-3 rounded-sm"
                      style={{ backgroundColor: COLOR_PALETTE[p.color].hex }}
                    />
                    <span className="font-semibold text-[#F1EDE4]">{p.name}</span>
                  </div>
                  <div className="font-mono-tabular text-xs text-[#9AA3B0]">
                    {p.tokens.filter((t) => !t.isPolice && t.location === 'LIBERTAD').length}/4 · {p.captures}{' '}
                    {s.captures}
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-5 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={handleRestart}
                className="min-h-[48px] inline-flex items-center justify-center gap-2 rounded-lg bg-[#38BDF8] px-4 font-bold text-[#08121E] hover:bg-[#7DD3FC] cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>{s.playAgain}</span>
              </button>
              <button
                type="button"
                onClick={onExitToTitle}
                className="min-h-[48px] rounded-lg border border-[#2C3A4E] bg-[#182232] px-4 font-semibold text-[#F1EDE4] hover:border-[#38BDF8] cursor-pointer"
              >
                {s.backToTitle}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
