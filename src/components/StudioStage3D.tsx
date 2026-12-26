import { useEffect, useRef, useState } from 'react';
import type { EmoteEvent, TvState } from '../types/game';
import type { HostMood } from '../data/voiceManifest';
import { StudioScene } from '../three/StudioScene';

interface StudioStage3DProps {
  tvState: TvState | null;
  attractMode?: boolean;
  hostMood: HostMood;
  getVoiceLevel: () => number;
  activeEmote?: EmoteEvent | null;
  className?: string;
}

export function StudioStage3D({
  tvState,
  attractMode = false,
  hostMood,
  getVoiceLevel,
  activeEmote = null,
  className = '',
}: StudioStage3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<StudioScene | null>(null);
  const [webglError, setWebglError] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    try {
      const studio = new StudioScene(el, {
        tvState,
        attractMode,
        hostMood,
        getVoiceLevel,
      });
      sceneRef.current = studio;
      setWebglError(false);
    } catch (err) {
      console.warn('3D Studio WebGL initialization fallback:', err);
      setWebglError(true);
    }

    return () => {
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
    // Mount once per stage screen; updates go through syncState below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    sceneRef.current?.syncState({
      tvState,
      attractMode,
      hostMood,
      getVoiceLevel,
    });
  }, [tvState, attractMode, hostMood, getVoiceLevel]);

  useEffect(() => {
    if (activeEmote) {
      sceneRef.current?.triggerEmote(activeEmote.playerId, activeEmote.emoteId);
    }
  }, [activeEmote]);

  return (
    <div
      ref={containerRef}
      className={`studio-3d-canvas ${className}`}
      aria-hidden="true"
      data-webgl-ready={!webglError}
    />
  );
}
