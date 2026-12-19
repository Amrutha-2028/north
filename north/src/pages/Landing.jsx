import { Link } from "react-router-dom";
import Navbar from "../components/Navbar";
import Footer from "../components/Footer";
import Icon from "../components/Icon";
import ScheduleTemplateDownload from "../components/ScheduleTemplateDownload";
import { scholarships } from "../lib/scholarships";
import { UNITS } from "../lib/journey";
import { openSearch } from "../lib/ai/searchEvents";
import "./Landing.css";

const TOOLS = [
  { to: "/courses", name: "Courses", text: "Typical classes in each subject, and how to read a college's Common Data Set." },
  { to: "/schedule", name: "Four-year plan", text: "Build a schedule around graduation requirements and the career you're curious about." },
  { to: "/ap-classes", name: "AP classes", text: "What each AP covers, when students usually take it, and sample sequences." },
  { to: "/gpa", name: "GPA calculator", text: "Weighted and unweighted GPA, year by year, with your school's scale." },
  { to: "/resume-maker", name: "Resume maker", text: "Write it once, keep adding to it, print a clean PDF. AI can tighten your bullets." },
  { to: "/scholarships", name: "Scholarships", text: `${scholarships.length} awards you can filter by amount, merit, state, grade and citizenship.` },
  { to: "/test-prep", name: "Test prep", text: "ACT, PSAT and SAT strategy by section, with score calculators." },
  { to: "/opportunities", name: "Extracurriculars", text: "Internships, research, competitions, cold emails and what to do with your summer." },
  { to: "/compass", name: "Compass", text: "A focus timer. Every ten minutes of focus lights a star in your sky." },
];

const FACTS = [
  ["Cost", "Free"],
  ["Account", "None. Your data stays on this device."],
  ["Scholarships", `${scholarships.length}, each linked to its official page`],
  ["Works offline", "Yes, once installed as an app"],
];

function Landing() {
  const firstQuests = UNITS[0].quests;

  return (
    <div className="app landing">
      <Navbar />

      <main>
        {/* Hero: what North is, in one sentence, with facts instead of a mockup */}
        <section className="ln-hero">
          <p className="ln-label ln-hero-label">North · For grades 9 to 12</p>
          <h1 className="ln-hero-title">
            Plan high school
            <br />
            <span>in one place.</span>
          </h1>
          <div className="ln-hero-main">
            <p className="ln-lede">
              Choose courses, track your GPA, build a resume, find scholarships you qualify for, and get answers to the
              questions in between. North saves everything on your device, so there's nothing to sign up for.
            </p>
            <div className="ln-actions">
              <Link to="/me" className="btn btn-primary btn-lg">
                Open My North <span className="arrow">→</span>
              </Link>
              <button type="button" className="btn btn-lg" onClick={openSearch}>
                <Icon name="search" /> Search the guides <kbd className="ln-kbd">⌘K</kbd>
              </button>
            </div>
          </div>

          <dl className="ln-facts">
            {FACTS.map(([term, value]) => (
              <div key={term}>
                <dt>{term}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </section>

        {/* Tools: an index, not a card grid */}
        <section className="ln-section ln-tools" id="explore" aria-labelledby="ln-tools-title">
          <div className="ln-section-head">
            <p className="ln-label">What's in North</p>
            <h2 id="ln-tools-title">Nine tools that usually live in nine different places.</h2>
            <p className="ln-muted">
              Counselor handouts, college websites, Reddit threads and older siblings each hold a piece of the plan. North
              puts the pieces together.
            </p>
          </div>
          <ol className="ln-index">
            {TOOLS.map((tool, i) => (
              <li key={tool.to}>
                <Link to={tool.to}>
                  <span className="ln-index-n">{String(i + 1).padStart(2, "0")}</span>
                  <span className="ln-index-name">{tool.name}</span>
                  <span className="ln-index-text">{tool.text}</span>
                  <Icon name="arrow-up-right" className="ln-index-go" />
                </Link>
              </li>
            ))}
          </ol>
        </section>

        {/* Journey */}
        <section className="ln-section ln-split" aria-labelledby="ln-journey-title">
          <div className="ln-split-copy">
            <p className="ln-label">My North</p>
            <h2 id="ln-journey-title">A path that checks itself off.</h2>
            <p>
              My North breaks planning into small quests: fill in your profile, log your grades, save three scholarships,
              submit one. Each quest completes when you actually do it on North, so the path always shows where you are.
            </p>
            <p className="ln-muted">
              Check-ins re-open on a schedule. Your resume asks for an update every 30 days, scholarships every two weeks.
            </p>
            <Link to="/me#journey" className="ln-link">
              See your path <Icon name="arrow-right" />
            </Link>
          </div>
          <ol className="ln-quests" aria-label="The first five quests">
            {firstQuests.map((quest, i) => (
              <li key={quest.id}>
                <span className="ln-quest-icon">
                  <Icon name={quest.icon} />
                </span>
                <span>
                  <strong>{quest.title}</strong>
                  <small>{quest.desc}</small>
                </span>
                <span className="ln-quest-xp">{i === 0 ? "Start here" : `+${quest.xp} XP`}</span>
              </li>
            ))}
          </ol>
        </section>

        {/* Ask North */}
        <section className="ln-section ln-split ln-split-reverse" aria-labelledby="ln-ask-title">
          <div className="ln-example" aria-label="Example question and answer">
            <p className="ln-example-q">
              <span>You</span>
              How do I cold email a professor about research?
            </p>
            <div className="ln-example-a">
              <span>North</span>
              <p>
                Read their recent work first and name one paper or project that interests you. Ask for ten minutes of
                advice rather than a position, keep it under 150 words, and follow up once after one to two weeks.
              </p>
              <ol>
                <li>Extracurriculars › Research the person first</li>
                <li>Extracurriculars › Follow up respectfully</li>
              </ol>
            </div>
          </div>
          <div className="ln-split-copy">
            <p className="ln-label">Ask North</p>
            <h2 id="ln-ask-title">Ask a question, get the page that answers it.</h2>
            <p>
              Ask North answers from North's own guides and lists the sections it used, so you can read the source
              instead of trusting a summary. Search works the same way: type what you mean, not the exact words.
            </p>
            <div className="ln-inline-links">
              <Link to="/ask" className="ln-link">
                Ask a question <Icon name="arrow-right" />
              </Link>
              <Link to="/how-it-works" className="ln-link ln-link-muted">
                How it works <Icon name="arrow-right" />
              </Link>
            </div>
          </div>
        </section>

        {/* Privacy */}
        <section className="ln-section ln-privacy" aria-labelledby="ln-privacy-title">
          <h2 id="ln-privacy-title">Your plans stay yours.</h2>
          <ul>
            <li>
              <strong>Saved on this device.</strong> Your profile, grades and resume never leave your browser unless you
              export them.
            </li>
            <li>
              <strong>No account.</strong> Nothing to sign up for, nothing to forget a password to.
            </li>
            <li>
              <strong>Back up anytime.</strong> Download everything as one file and restore it on another device.
            </li>
          </ul>
        </section>

        {/* Close */}
        <section className="ln-close">
          <div>
            <h2>Start with your profile. It takes two minutes.</h2>
            <p className="ln-muted">Grade, school, state and what you're interested in. Scholarships and quests adjust to it.</p>
          </div>
          <div className="ln-actions">
            <Link to="/me" className="btn btn-primary btn-lg">
              Open My North <span className="arrow">→</span>
            </Link>
            <ScheduleTemplateDownload className="btn btn-lg" />
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}

export default Landing;
