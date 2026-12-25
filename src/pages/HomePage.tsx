import { ArrowRight, Smartphone, Sparkles, Tv } from 'lucide-react';

export function HomePage({ onNavigate }: { onNavigate: (to: string) => void }) {
  return (
    <main className="home-shell">
      <header className="home-hero animate-pop">
        <div className="home-logo" aria-hidden="true">
          <Sparkles size={38} strokeWidth={2.3} />
        </div>
        <h1 className="home-title">Knowledge Clash</h1>
        <p className="home-subtitle">
          Couch trivia built for a big TV and every player&apos;s phone — featuring Category Doors,
          Point Stealer Buzzers, Pass the Bomb, High Stakes Wagers, and the Pyramid Finale.
        </p>
      </header>

      <section className="home-cards" aria-label="Choose your screen">
        <a
          id="btn-host-tv"
          href="/tv"
          className="home-card home-card-tv"
          onClick={(e) => {
            e.preventDefault();
            onNavigate('/tv');
          }}
        >
          <div className="home-card-icon">
            <Tv size={28} strokeWidth={2.3} />
          </div>
          <h2>Host on TV</h2>
          <p>
            Open the game show stage on your TV or laptop. Displays questions, timers, live
            votes, and the winner&apos;s podium.
          </p>
          <span className="home-card-cta">
            Open TV Stage <ArrowRight size={18} />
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
            <Smartphone size={28} strokeWidth={2.3} />
          </div>
          <h2>Join on Phone</h2>
          <p>
            Enter the 4-letter room code from the TV to vote on categories and lock in answers
            before anyone else.
          </p>
          <span className="home-card-cta">
            Join a Room <ArrowRight size={18} />
          </span>
        </a>
      </section>

      <footer className="home-steps" aria-label="How to play">
        <div className="home-step">
          <span className="home-step-num">1</span>
          <span>Open the TV screen</span>
        </div>
        <div className="home-step">
          <span className="home-step-num">2</span>
          <span>Scan with 4+ phones</span>
        </div>
        <div className="home-step">
          <span className="home-step-num">3</span>
          <span>Outsmart your friends</span>
        </div>
      </footer>
    </main>
  );
}
