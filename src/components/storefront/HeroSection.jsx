import React from 'react';
import { ArrowRight, Check } from 'lucide-react';

export default function HeroSection({ onPrint, onExplore }) {
  return (
    <section className="hero section-wrap" id="home">
      <div className="hero-copy">
        <div className="eyebrow"><span className="eyebrow-line" /> THE STUDENT'S PRINT & SUPPLY STORE</div>
        <h1>Big ideas deserve<br /><em>beautiful</em> prints.</h1>
        <p className="hero-description">From your first lecture notes to your final-year project, get printing, binding and everyday study essentials without the campus hassle.</p>
        <div className="hero-actions">
          <button className="button button-primary" onClick={onPrint}>Print a document <ArrowRight size={17} /></button>
          <button className="button button-light" onClick={onExplore}>Explore stationery</button>
        </div>
        <div className="hero-proof"><span className="proof-icon"><Check size={14} /></span> Simple ordering <span className="proof-separator">·</span> Student-focused <span className="proof-separator">·</span> Quality finish</div>
      </div>
      <div className="hero-visual">
        <div className="visual-glow" />
        <div className="paper paper-back"><span>YOUR NEXT<br />BIG IDEA</span></div>
        <div className="paper paper-front">
          <div className="paper-top"><span className="mini-brand">S.</span><span>STUDENT EDITION / 01</span></div>
          <div className="paper-rule" />
          <div className="paper-heading">Make room<br />for great work.</div>
          <div className="paper-lines"><i /><i /><i /><i /></div>
          <div className="paper-footer"><span>PRINTED WITH CARE</span><span>2026</span></div>
        </div>
        <div className="floating-note note-one"><span>✳</span><div><b>Print it.</b><small>We'll handle the details.</small></div></div>
        <div className="floating-note note-two"><span className="note-check"><Check size={16} /></span><div><b>Ready for class</b><small>One less thing to worry about.</small></div></div>
        <div className="visual-caption">YOUR WORK, PRESENTED WELL.</div>
      </div>
    </section>
  );
}
