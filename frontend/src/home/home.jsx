import React from 'react';
import { NavLink } from 'react-router-dom';
import { TankLanguageLogo } from '../components/TankLanguageLogo.jsx';
import { TANK_LANGUAGES } from '../game/tank-script/shared/tankLanguages.js';
import { HomeCodePreview } from './HomeCodePreview.jsx';

export function Home({ isLoggedIn = false, authLoading = false }) {
  return (
    <main className="home-page">
      <section className="home-hero" aria-labelledby="welcome-heading">
        <h1 id="welcome-heading">
          Program a tank.
          <br />
          <span>Outthink the arena.</span>
        </h1>

        <p className="home-tagline">
          Write code that commands a tank. Battle other players' creations, learn from each round, and make your next strategy smarter.
        </p>

        <ul className="home-languages" aria-label="Supported programming languages">
          {TANK_LANGUAGES.filter(language => language.available && !language.experimental).map(language => (
            <li key={language.id}>
              <TankLanguageLogo language={language.id} decorative /> {language.name}
            </li>
          ))}
        </ul>

        {/* Reserve the button space while the existing session check completes. */}
        <div className="home-actions" aria-busy={authLoading} style={authLoading ? { visibility: 'hidden' } : undefined}>
          <NavLink className="btn btn-primary" to={isLoggedIn ? '/tank-editor' : '/register'}>
            {isLoggedIn ? 'Tank Editor' : 'Create Account'}
          </NavLink>

          <NavLink className="btn btn-outline-primary" to={isLoggedIn ? '/battle' : '/login'}>
            {isLoggedIn ? 'Start Battle' : 'Log In'}
          </NavLink>
        </div>
      </section>

      <section className="home-preview" aria-labelledby="preview-heading">
        <div className="home-preview-intro">
          <div className="home-section-heading">
            <p className="home-label">CODE MEETS COMBAT</p>
            <h2 id="preview-heading">Small decisions.<br />Better strategies.</h2>
          </div>
          <p>Read the arena. Spot an opponent. Choose one action each tick. Your code makes the decisions.</p>
          <p>Use the Tank Editor and Debugger to test an idea, then take it into a simultaneous, tick-based battle.</p>
          <ul className="home-arena-features" aria-label="Battle features">
            <li>Destructible walls</li>
            <li>Hearts &amp; Lightning</li>
            <li>Official tank opponents</li>
          </ul>
        </div>
        <HomeCodePreview />
      </section>

      <section
        className="home-how-it-works"
        aria-labelledby="how-it-works-heading"
      >
        <div className="home-section-heading">
          <p className="home-label">THE LOOP</p>
          <h2 id="how-it-works-heading">How It Works</h2>
        </div>

        <div className="home-steps">
          <article className="home-step">
            <span className="home-step-number">01</span>
            <h3>Write Code</h3>
            <p>Write your tank's strategy. Test its next move in the Debugger.</p>
          </article>

          <article className="home-step">
            <span className="home-step-number">02</span>
            <h3>Enter Battle</h3>
            <p>Challenge official or community tanks, with optional walls and power-ups.</p>
          </article>

          <article className="home-step">
            <span className="home-step-number">03</span>
            <h3>Improve Strategy</h3>
            <p>Watch the battle, adjust your code, and try a sharper strategy.</p>
          </article>
        </div>
      </section>
    </main>
  );
}
