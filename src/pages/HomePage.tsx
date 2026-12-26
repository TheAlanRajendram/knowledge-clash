import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, Mic, Radio, Smartphone, Sparkles, Tv, Volume2 } from 'lucide-react';
import { StudioStage3D } from '../components/StudioStage3D';
import { HostSubtitleBar } from '../components/BroadcastOverlay';
import { sound } from '../utils/sound';
import { voiceDirector, type ActiveSubtitle } from '../utils/voiceDirector';

export function HomePage({ onNavigate }: { onNavigate: (to: string) => void }) {
  const [subtitle, setSubtitle] = useState<ActiveSubtitle | null>(null);
  const [audioStarted, setAudioStarted] = useState(false);

  const getVoiceLevel = useCallback(() => voiceDirector.getVoiceLevel(), []);

  useEffect(() => {
    const unsub = voiceDirector.subscribeSubtitle(setSubtitle);
    return () => {
      unsub();
      sound.setMusicMode('off');
    };
  }, []);

  const handlePreviewVoice = () => {
    sound.unlock();
    sound.setMusicMode('lobby');
    sound.playStinger();
    voiceDirector.playClip('ann_welcome', { interrupt: true });
    setAudioStarted(true);
  };

  return (
    <main className="home-shell home-shell-3d">
      <StudioStage3D
        tvState={null}
        attractMode
        hostMood={subtitle?.speaking ? subtitle.mood : 'welcome'}
        getVoiceLevel={getVoiceLevel}
      />
      <div className="studio-vignette" aria-hidden="true" />

      <div className="home-foreground">
        <header className="home-broadcast-header animate-pop">
          <div className="home-brand-row">
            <div className="home-logo" aria-hidden="true">
              <Sparkles size={26} strokeWidth={2.4} />
            </div>
            <div>
              <div className="live-on-air-pill">
                <span className="live-dot" />
                <Radio size={12} />
                <span>LIVE FROM STUDIO ONE · 3D BROADCAST EDITION</span>
              </div>
              <h1 className="home-title">Knowledge Clash</h1>
            </div>
          </div>

          <button
            id="btn-studio-soundcheck"
            type="button"
            className="btn-secondary studio-soundcheck-btn"
            onClick={handlePreviewVoice}
          >
            {audioStarted ? <Mic size={16} /> : <Volume2 size={16} />}
            {audioStarted ? 'Replay Live Intro' : 'Play Studio Voice Intro'}
          </button>
        </header>

        {/* Wide open unblurred center stage showcasing Rex Sterling & 4 3D Podiums! */}
        <div className="home-stage-window" aria-hidden="true" />

        <div className="home-bottom-deck">
          <section className="home-cards" aria-label="Choose your screen">
            <a
              id="btn-host-tv"
              href="/tv"
              className="home-card home-card-tv"
              onClick={(e) => {
                e.preventDefault();
                sound.unlock();
                onNavigate('/tv');
              }}
            >
              <div className="home-card-icon">
                <Tv size={24} strokeWidth={2.3} />
              </div>
              <div className="home-card-copy">
                <h2>Host on TV</h2>
                <p>
                  2,400+ curated questions across 12 decks, Crown Quest 3D Ring, The Lineup,
                  adaptive music &amp; Rex Sterling live!
                </p>
              </div>
              <span className="home-card-cta">
                Enter Studio <ArrowRight size={17} />
              </span>
            </a>

            <a
              id="btn-join-phone"
              href="/play"
              className="home-card home-card-phone"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/play');
              }}
            >
              <div className="home-card-icon">
                <Smartphone size={24} strokeWidth={2.3} />
              </div>
              <div className="home-card-copy">
                <h2>Join on Phone</h2>
                <p>
                  Foil-trimmed studio cards, 1x–4x multiplier drafting, Crown Quest steering, live
                  emotes &amp; Buzz! keycaps.
                </p>
              </div>
              <span className="home-card-cta">
                Join Room <ArrowRight size={17} />
              </span>
            </a>
          </section>
        </div>
      </div>

      <HostSubtitleBar subtitle={subtitle} />
    </main>
  );
}
