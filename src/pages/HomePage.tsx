import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, Mic, Radio, Smartphone, Sparkles, Tv, Volume2 } from 'lucide-react';
import { StudioStage3D } from '../components/StudioStage3D';
import { HostSubtitleBar } from '../components/BroadcastOverlay';
import { sound } from '../utils/sound';
import { voiceDirector, type ActiveSubtitle } from '../utils/voiceDirector';
import { getTranslations, readSavedLanguage, saveLanguage, type Language } from '../i18n';

export function HomePage({ onNavigate }: { onNavigate: (to: string) => void }) {
  const [subtitle, setSubtitle] = useState<ActiveSubtitle | null>(null);
  const [audioStarted, setAudioStarted] = useState(false);
  const [lang, setLang] = useState<Language>(() => readSavedLanguage());
  const t = getTranslations(lang);

  const getVoiceLevel = useCallback(() => voiceDirector.getVoiceLevel(), []);

  useEffect(() => {
    voiceDirector.setLanguage(lang);
  }, [lang]);

  useEffect(() => {
    const unsub = voiceDirector.subscribeSubtitle(setSubtitle);
    return () => {
      unsub();
      sound.setMusicMode('off');
    };
  }, []);

  const handleLanguageChange = (next: Language) => {
    setLang(next);
    saveLanguage(next);
    voiceDirector.setLanguage(next);
  };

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
                <span>{t.liveBanner}</span>
              </div>
              <h1 className="home-title">{t.appName}</h1>
            </div>
          </div>

          <div className="home-header-actions">
            <div className="lang-toggle-group" role="group" aria-label={t.languageLabel}>
              <button
                id="btn-lang-en"
                type="button"
                className={`lang-toggle-btn ${lang === 'en' ? 'active' : ''}`}
                onClick={() => handleLanguageChange('en')}
              >
                EN
              </button>
              <button
                id="btn-lang-da"
                type="button"
                className={`lang-toggle-btn ${lang === 'da' ? 'active' : ''}`}
                onClick={() => handleLanguageChange('da')}
              >
                DA
              </button>
            </div>

            <button
              id="btn-studio-soundcheck"
              type="button"
              className="btn-secondary studio-soundcheck-btn"
              onClick={handlePreviewVoice}
            >
              {audioStarted ? <Mic size={16} /> : <Volume2 size={16} />}
              {audioStarted ? t.replayIntro : t.playIntro}
            </button>
          </div>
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
                <h2>{t.hostOnTv}</h2>
                <p>{t.hostDesc}</p>
              </div>
              <span className="home-card-cta">
                {t.enterStudio} <ArrowRight size={17} />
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
                <h2>{t.joinOnPhone}</h2>
                <p>{t.joinDesc}</p>
              </div>
              <span className="home-card-cta">
                {t.joinRoomCta} <ArrowRight size={17} />
              </span>
            </a>
          </section>
        </div>
      </div>

      <HostSubtitleBar subtitle={subtitle} />
    </main>
  );
}
