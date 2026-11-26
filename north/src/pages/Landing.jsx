import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import Navbar from "../components/Navbar";
import Footer from "../components/Footer";
import Sparkles from "../components/Sparkles";
import BackgroundPaths from "../components/BackgroundPaths";
import Marquee from "../components/Marquee";
import ScheduleTemplateDownload from "../components/ScheduleTemplateDownload";
import { scholarships } from "../lib/scholarships";
import { openSearch } from "../lib/ai/searchEvents";

const steps = [
  {
    title: "Set up your profile",
    text: "Add your grade, school, state and what you're interested in. It takes a minute and never leaves your device.",
    link: { to: "/me", label: "Open My North" },
  },
  {
    title: "Track as you go",
    text: "Log grades each semester, add every club, award and project to your resume, and keep your goals in order.",
    link: { to: "/gpa", label: "Start with GPA" },
  },
  {
    title: "Find the money",
    text: "Filter scholarships by amount, merit, state, grade and citizenship. Save the ones that fit and track each one to submitted.",
    link: { to: "/scholarships", label: "Browse scholarships" },
  },
  {
    title: "Apply ready",
    text: "When applications open, your resume, GPA and activity list are already done. Print to PDF and send.",
    link: { to: "/resume-maker", label: "Open the Resume Maker" },
  },
];

const marqueeTop = ["PLAN", "PURSUE", "PRESENT", "PREPARE"];
const marqueeBottom = ["COURSES", "SCHEDULE", "AP CLASSES", "GPA", "SCHOLARSHIPS", "RESUME MAKER", "TEST PREP", "COMPASS"];

// The 10 biggest awards spin in the 3D ring.
const ringScholarships = [...scholarships].sort((a, b) => b.value - a.value).slice(0, 10);

const reduceMotion = () =>
  typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Fade sections in as they scroll into view. */
function useReveal() {
  useEffect(() => {
    const items = document.querySelectorAll(".reveal");
    if (!("IntersectionObserver" in window)) {
      items.forEach((item) => item.classList.add("is-visible"));
      return undefined;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12 }
    );
    items.forEach((item) => observer.observe(item));
    return () => observer.disconnect();
  }, []);
}

/**
 * Writes a 0→1 scroll progress for each tracked element into its --p
 * variable (0 = just entering the bottom of the screen, 1 = centered).
 */
function useScrollProgress(refs) {
  useEffect(() => {
    const nodes = refs.map((ref) => ref.current).filter(Boolean);
    if (reduceMotion()) {
      nodes.forEach((node) => node.style.setProperty("--p", "1"));
      return undefined;
    }

    let frame = 0;
    const update = () => {
      const vh = window.innerHeight;
      nodes.forEach((node) => {
        const rect = node.getBoundingClientRect();
        const center = rect.top + rect.height / 2;
        const progress = Math.min(1, Math.max(0, (vh - rect.top) / (vh * 0.75)));
        node.style.setProperty("--p", progress.toFixed(3));
        node.style.setProperty("--c", ((center - vh / 2) / vh).toFixed(3));
      });
      frame = 0;
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };

    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [refs]);
}

function Landing() {
  const [activeStep, setActiveStep] = useState(0);
  const heroRef = useRef(null);
  const pillarsRef = useRef(null);
  const compassRef = useRef(null);
  const ringRef = useRef(null);
  const [trackedRefs] = useState(() => [pillarsRef, compassRef, ringRef]);

  useReveal();
  useScrollProgress(trackedRefs);

  // Hero leans with the mouse: compass, glow and title move at different depths.
  const onHeroMove = (event) => {
    if (reduceMotion() || !heroRef.current) return;
    const rect = heroRef.current.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width - 0.5;
    const y = (event.clientY - rect.top) / rect.height - 0.5;
    heroRef.current.style.setProperty("--hx", x.toFixed(3));
    heroRef.current.style.setProperty("--hy", y.toFixed(3));
  };

  return (
    <div className="app">
      <Navbar />

      {/* HERO */}
      <section className="hero" ref={heroRef} onPointerMove={onHeroMove}>
        <div className="hero-grid" aria-hidden="true" />
        <Sparkles />
        <div className="hero-glow" aria-hidden="true" />
        <div className="hero-beam" aria-hidden="true" />

        {/* Animated compass */}
        <div className="hero-compass" aria-hidden="true">
          <div className="compass-orbit orbit-one" />
          <div className="compass-orbit orbit-two" />
          <div className="compass-orbit orbit-three" />

          <div className="hero-compass-ring">
            <div className="hero-compass-cross horizontal" />
            <div className="hero-compass-cross vertical" />
            <div className="hero-compass-needle" />
            <div className="hero-compass-center" />
          </div>

          <span className="compass-label compass-n">N</span>
          <span className="compass-label compass-e">E</span>
          <span className="compass-label compass-s">S</span>
          <span className="compass-label compass-w">W</span>
        </div>

        <div className="hero-content">
          <p className="hero-eyebrow">YOUR HIGH SCHOOL COMPASS</p>

          <h1 className="small-hero-title">FIND YOUR</h1>
          <h1 className="hero-title" aria-label="NORTH">
            <span className="hero-letters" aria-hidden="true">
              {"NORTH".split("").map((letter, index) => (
                <span key={letter} style={{ "--i": index }}>
                  {letter}
                </span>
              ))}
            </span>
          </h1>

          <p className="hero-subtitle">Your path. Your plans. Your direction.</p>

          <p className="hero-description">
            NORTH brings your high school journey into one place.
            Plan courses, build your schedule, track your progress,
            explore opportunities, and work toward the future you want.
          </p>

          <div className="hero-actions">
            <Link to="/me" className="btn btn-primary btn-lg">
              Open My North <span className="arrow">→</span>
            </Link>
            <a href="#explore" className="btn btn-lg secondary-button">
              Explore North
            </a>
          </div>

          <Link to="/scholarships" className="hero-badge">
            <span>New</span>
            {scholarships.length} scholarships, sorted six ways
            <span className="arrow" aria-hidden="true">→</span>
          </Link>
        </div>

        <div className="scroll-indicator" aria-hidden="true">
          <span />
          Scroll to explore
          <span />
        </div>
      </section>

      {/* KINETIC MARQUEE */}
      <section className="marquee-band" aria-label="What North covers">
        <Marquee items={marqueeTop} />
        <Marquee items={marqueeBottom} reverse outline />
      </section>

      {/* INTRO */}
      <section className="intro reveal" id="mission">
        <div className="intro-content">
          <p className="section-label">THE NORTH APPROACH</p>
          <h2>
            High school is a lot.
            <br />
            <span>Your plan <em>shouldn't</em> be.</span>
          </h2>
        </div>
        <p className="intro-text">
          From choosing the right classes to finding opportunities
          outside the classroom, there is a lot to keep track of.
          NORTH brings the pieces together so you can spend less
          time searching and more time building your path.
        </p>
      </section>

      {/* AI: search, Ask North, how it works */}
      <section className="ai-band reveal" aria-labelledby="ai-band-title">
        <div className="ai-band-copy">
          <p className="section-label">NORTH AI</p>
          <h2 id="ai-band-title">
            Ask it like you'd ask <em>a counselor.</em>
          </h2>
          <p>
            Every guide on North is indexed by a small AI model that runs on your own device, so search understands what
            you mean, not just the words you type. Ask North then answers from those guides, with sources you can open.
          </p>
        </div>
        <div className="ai-band-cards">
          <Link to="/ask" className="ai-card spot">
            <strong>Ask North</strong>
            <span>“What should I do this summer if I didn't get into a program?”</span>
            <em>Answers with sources →</em>
          </Link>
          <button type="button" className="ai-card spot" onClick={openSearch}>
            <strong>Search everything</strong>
            <span>Press ⌘K or / anywhere. Finds the right section by meaning.</span>
            <em>Open search →</em>
          </button>
          <Link to="/how-it-works" className="ai-card spot">
            <strong>How it works</strong>
            <span>Embeddings, BM25, rank fusion and RAG, with a live playground.</span>
            <em>Under the hood →</em>
          </Link>
        </div>
      </section>

      {/* FOUR PILLARS: cards fan out into place as you scroll */}
      <section className="features reveal" id="explore" ref={pillarsRef}>
        <div className="pillars-heading">
          <p className="section-label">FOUR PILLARS</p>
          <h2>Find your <em>next</em> step.</h2>
        </div>

        <div className="feature-grid">
          {[
            { to: "/schedule", n: "01 / PLAN", title: "Plan", text: "Explore courses and shape a balanced high school schedule around your goals.", icon: "◈" },
            { to: "/opportunities", n: "02 / PURSUE", title: "Pursue", text: "Find ideas for projects, service, competitions, research, and summer plans.", icon: "✦" },
            { to: "/resume-maker", n: "03 / PRESENT", title: "Present", text: "Describe your work clearly with a resume that reflects what you actually did.", icon: "✎" },
            { to: "/test-prep", n: "04 / PREPARE", title: "Prepare", text: "Build study habits and get ready for the tests and classes ahead.", icon: "◎" },
          ].map((pillar, index) => (
            <div className="fan-slot" style={{ "--k": index - 1.5 }} key={pillar.to}>
              <Link to={pillar.to} className="feature-card">
                <span className="pillar-number">{pillar.n}</span>
                <span className="pillar-icon" aria-hidden="true">{pillar.icon}</span>
                <h3>{pillar.title}</h3>
                <p>{pillar.text}</p>
                <span className="feature-arrow" aria-hidden="true">&#8599;</span>
              </Link>
            </div>
          ))}
        </div>
      </section>

      {/* SCHOLARSHIP RING */}
      <section className="ring-section reveal" ref={ringRef}>
        <div className="ring-copy">
          <p className="section-label">FUND YOUR FUTURE</p>
          <h2>
            Money for college,
            <br />
            <span>sorted <em>six</em> ways.</span>
          </h2>
          <p>
            Full rides, state awards, merit and need-based, seniors only, and
            awards that don't require citizenship. Save the ones that fit and
            track each one from saved to won.
          </p>
          <Link to="/scholarships" className="btn btn-primary">
            Browse {scholarships.length} scholarships <span className="arrow">→</span>
          </Link>
        </div>

        <div className="ring-stage" aria-label="Featured scholarships">
          <div className="ring" style={{ "--n": ringScholarships.length }}>
            {ringScholarships.map((s, index) => (
              <Link
                to="/scholarships"
                className="ring-card"
                style={{ "--a": index }}
                key={s.id}
                tabIndex={-1}
              >
                <small>{s.fullRide ? "Full ride" : s.renewable ? "Renewable" : "One-time"}</small>
                <strong>{s.name}</strong>
                <em>{s.amount}</em>
              </Link>
            ))}
          </div>
          <div className="ring-floor" aria-hidden="true" />
        </div>
      </section>

      {/* COMPASS */}
      <section className="landing-compass reveal" ref={compassRef}>
        <div className="landing-compass-copy">
          <p className="section-label">YOUR JOURNEY</p>
          <h2>
            Don't just plan
            <br />
            <span>where you're <em>going.</em></span>
          </h2>
          <p>
            Your high school experience is a journey. NORTH gives you
            a place to explore it. Choose a destination, discover
            opportunities, and keep moving toward the future you want.
          </p>
          <Link to="/compass" className="btn btn-primary compass-landing-button">
            Explore Compass <span className="arrow">→</span>
          </Link>
        </div>

        <div className="landing-planet-preview">
          <div className="landing-stars" aria-hidden="true" />
          <div className="landing-orbit landing-orbit-one" aria-hidden="true" />
          <div className="landing-orbit landing-orbit-two" aria-hidden="true" />
          <div className="landing-planet">
            <video
              className="landing-earth-video"
              autoPlay
              muted
              loop
              playsInline
              aria-label="Earth rotating in space"
            >
              <source
                src="https://svs.gsfc.nasa.gov/vis/a000000/a002700/a002709/a002709.mp4"
                type="video/mp4"
              />
            </video>
          </div>
          <div className="landing-planet-label">
            <span>YOUR NEXT DESTINATION</span>
            <strong>Earth</strong>
          </div>
        </div>
      </section>

      {/* MAKE IT YOURS */}
      <section className="why-section reveal">
        <div className="why-content">
          <p className="section-label">MAKE IT YOURS</p>
          <h2>
            Your information.
            <br />
            <span>Your <em>direction.</em></span>
          </h2>
          <p>
            Save your GPA, resume, goals and scholarship list in My North.
            Everything stays on your device. No account, no sign-up.
          </p>
          <Link to="/me" className="btn btn-primary">
            Open My North <span className="arrow">→</span>
          </Link>
        </div>

        {/* Product preview: tilts toward the cursor */}
        <div className="preview-tilt tilt">
          <div className="preview" aria-hidden="true">
            <div className="preview-bar">
              <span />
              <span />
              <span />
              <p>north / my-north</p>
            </div>
            <div className="preview-body">
              <aside className="preview-side">
                <b>NORTH ✦</b>
                <i className="on">My North</i>
                <i>GPA</i>
                <i>Resume Maker</i>
                <i>Goals</i>
                <i>Scholarships</i>
                <i>Test Prep</i>
              </aside>
              <div className="preview-main">
                <p className="preview-hi">Hi, Maya.</p>
                <div className="preview-grid">
                  <div className="preview-card">
                    <small>Weighted GPA</small>
                    <strong className="accent">4.21</strong>
                    <div className="preview-bars">
                      <span style={{ "--h": "62%" }} />
                      <span style={{ "--h": "74%" }} />
                      <span style={{ "--h": "86%" }} />
                      <span style={{ "--h": "20%" }} className="dim" />
                    </div>
                  </div>
                  <div className="preview-card">
                    <small>Scholarships</small>
                    <div className="preview-pipe">
                      <span><b>6</b>Saved</span>
                      <span><b>3</b>Applying</span>
                      <span><b>2</b>Sent</span>
                    </div>
                    <div className="preview-row">
                      <em>Coolidge Scholarship</em>
                      <u>Full ride</u>
                    </div>
                    <div className="preview-row">
                      <em>Davidson Fellows</em>
                      <u>$25K+</u>
                    </div>
                  </div>
                  <div className="preview-card wide">
                    <small>Goals</small>
                    <div className="preview-goal"><i />Finish robotics season portfolio</div>
                    <div className="preview-goal"><i className="b" />Raise ACT math to a 30</div>
                    <div className="preview-goal done"><i className="g" />Ask for a recommendation letter</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
          <span className="preview-chip chip-a" aria-hidden="true">✦ Saved on this device</span>
          <span className="preview-chip chip-b" aria-hidden="true">GPA 4.21 ↑</span>
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section className="how reveal">
        <div className="how-copy">
          <p className="section-label">HOW IT WORKS</p>
          <h2>
            Less searching.
            <br />
            <span>More <em>building.</em></span>
          </h2>
        </div>

        <ol className="how-steps">
          {steps.map((step, index) => (
            <li key={step.title} className={activeStep === index ? "open" : ""}>
              <button
                type="button"
                aria-expanded={activeStep === index}
                onClick={() => setActiveStep(index)}
              >
                <span className="how-num">{index + 1}.</span>
                {step.title}
              </button>
              {activeStep === index && (
                <div className="how-body">
                  <p>{step.text}</p>
                  <Link to={step.link.to} className="btn btn-sm">
                    {step.link.label} <span className="arrow">→</span>
                  </Link>
                </div>
              )}
            </li>
          ))}
        </ol>
      </section>

      {/* FINAL CTA */}
      <section className="home-cta reveal">
        <BackgroundPaths />
        <div className="cta-orbs" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
        <p className="section-label">START HERE</p>
        <h2>
          Ready to find
          <br />
          <span>your <em>North?</em></span>
        </h2>
        <div className="home-cta-actions">
          <Link to="/me" className="btn btn-primary btn-lg">
            Open My North <span className="arrow">→</span>
          </Link>
          <ScheduleTemplateDownload className="btn btn-lg" />
        </div>
      </section>

      <Footer />
    </div>
  );
}

export default Landing;
