# North ✦

**Your high school compass.** North puts the main parts of planning high school on one site: choosing courses, building a schedule, understanding APs, tracking GPA, preparing for tests, finding opportunities and writing a resume.

**Live site:** https://north-ashen.vercel.app

![North landing page](docs/home.webp)

## Why

High school planning advice is spread across counselor handouts, college websites, Reddit threads and older siblings. North gathers it in one place, with a calm space theme that makes planning feel less stressful.

## Features

| Page | Route | What it does |
| --- | --- | --- |
| **Home** | `/` | Landing page with an overview of what North covers. |
| **Compass** | `/compass` | A focus hub with **study squads** (one click from the Compass intro, the orbit screen, or Prepare → Study squads): start or join a squad with a 6-character code, see who is focusing right now, and work toward a shared weekly goal of focus minutes. Pick what you're working on (quick tasks, deep work, projects, creative work), run a Pomodoro-style **focus timer** with ambient space music and planet video backdrops, and earn stars that light **14 constellations**. **Surprise me** spins the ring to a random planet. |
| **Courses** | `/courses` | Typical high school courses by subject, plus how to read a college's Common Data Set to see what it values. |
| **Schedule** | `/schedule` | How to build a four-year plan around graduation requirements and career interests (CS, healthcare and more). Includes a downloadable **Excel schedule template**. |
| **AP Classes** | `/ap-classes` | What each AP covers, when students usually take it, and example AP sequences. |
| **GPA Calculator** | `/gpa` | Enter grades year by year (freshman through senior) to see weighted and unweighted GPA. Saved on your device. |
| **Goals** | `/goals` | Set and track your own goals. They are saved in your browser. |
| **Test Prep** | `/test-prep` | ACT and PSAT/SAT strategy by section: English, Math, Reading and Science. |
| **Opportunities** | `/opportunities` | Extracurriculars, internships, research, cold emailing and summer programs, and how to find opportunities that aren't widely advertised. |
| **Resume Maker** | `/resume-maker` | Build a student resume from your activities, skills and programs. Saves as you type and can fill itself from your profile. |
| **My North** | `/me` | Your dashboard, led by **the journey**: a map of quests that check themselves off from what you do on North. Pick a **path** (STEM, health, business, arts, humanities or still exploring) and the map adds a unit for it. A **live seasonal event** follows the school year (Scholarship Season, Course Registration, AP & Test Sprint, Summer Build, Fresh Start). Quests pay out stars and **unlock real tools**: scholarship matches, an AI resume review, a deadline calendar and study squads. The **streak is weekly**: show up 3 days a week, and finishing a unit or event earns a freeze for a missed week. Also: profile, GPA, saved scholarships, resume, goals, backup and restore. |
| **Scholarships** | `/scholarships` | 30 researched scholarships organized by amount, merit vs. need, location, seniors-only and citizenship requirements. Match them to your profile and track each one from saved to won. |
| **Ask North** | `/ask` | An AI advisor that answers from North's own guides, with numbered sources that open the exact section. Can optionally use your profile, GPA, goals and activities. |
| **Search** | `⌘K` / `Ctrl+K` / `/` | Hybrid search across every guide: instant keyword results, plus meaning-based results from an embedding model running on your device. |
| **How the AI works** | `/how-it-works` | The technical write-up: chunking, BM25, embeddings, int8 quantization, rank fusion, MMR and RAG, with live index stats and a retrieval playground. |
| **Send a signal** | `/submit-info` | A feedback form. Suggest resources or report problems. |

<p>
  <img src="docs/compass.webp" alt="Compass focus hub" width="49%" />
  <img src="docs/gpa.webp" alt="GPA calculator" width="49%" />
</p>

## First-visit tour

New visitors get a one-minute guided tour: a welcome card, then the menus, search, My North, the journey, scholarships, Ask North and Compass, each highlighted in place. It never starts for people who already have North data or for automated browsers, and **Take the tour** in the footer replays it. Done or skipped is remembered in `localStorage` (`north:tour`).

## Study squads setup

Squads use the same Supabase project as the feedback form (`VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY`).

1. Apply the migration in `north/supabase/migrations/20261221000000_study_squads.sql`: paste it into the Supabase dashboard's **SQL Editor** and run it, or run `supabase db push` with the Supabase CLI.
2. Make sure **Realtime** is on for the project (it is by default). "Who's focusing" uses Realtime presence channels named `squad-<code>`; nothing about presence is stored.

The tables have row level security with no policies, so the browser can't read or write them directly. All access goes through three functions (`create_squad`, `get_squad`, `log_squad_session`) that each touch one squad, identified by its code. Members appear by a display name they choose; there are no accounts.

## Install it as an app

A bar at the top of every page offers North as an app. In Chrome, Edge and Android it's one click (**Install app**). Safari, iOS and others get the exact steps (Share → Add to Home Screen, or File → Add to Dock). The installed app opens in its own window with no address bar or website link, has a dock/home-screen icon, and works offline.

## How the AI works

North uses two models:

1. **On-device embeddings.** `scripts/build-knowledge.mjs` crawls every page of the production build in headless Chromium, splits the text at headings into ~140-word overlapping chunks, adds one document per scholarship, and embeds everything with `all-MiniLM-L6-v2`. The 384-d vectors are quantized to int8 (4× smaller, ~0.1% cosine error) and shipped as `public/ai/vectors.bin`. In the browser, the same model runs in a Web Worker (Transformers.js + ONNX/WebAssembly) to embed the query. Results from BM25 keyword search and cosine similarity are merged with Reciprocal Rank Fusion.
2. **Claude for answers (RAG).** Ask North picks 6 diverse chunks with Maximal Marginal Relevance and sends only their ids to `api/ask.js`, which looks up the text, wraps it as numbered sources and streams Claude's answer back as NDJSON with `[n]` citations. `api/polish.js` rewrites resume entries using structured (JSON schema) output.

Without an API key, Ask North still works: it builds an extractive answer on-device from the sentences closest in meaning to the question. The full explanation is on the `/how-it-works` page.

| File | What it does |
| --- | --- |
| `src/lib/ai/text.js` | Tokenizer, stopwords, light stemmer, snippets |
| `src/lib/ai/bm25.js` | BM25 inverted index with heading boost and prefix expansion |
| `src/lib/ai/vectors.js` | int8 quantization, cosine, RRF, MMR |
| `src/lib/ai/retriever.js` | Loads the index, runs the worker, hybrid search |
| `src/lib/ai/embed.worker.js` | Runs the embedding model off the main thread |
| `api/ask.js`, `api/polish.js` | Vercel functions that call Claude |

## Tech stack

- [React 19](https://react.dev/) + [Vite](https://vite.dev/)
- [React Router](https://reactrouter.com/) for client-side routing
- Plain CSS, one stylesheet per page, built on shared design tokens in `src/index.css` (Geist + Geist Mono)
- [Transformers.js](https://huggingface.co/docs/transformers.js) runs the `all-MiniLM-L6-v2` embedding model in the browser
- [Claude](https://www.anthropic.com/claude) (via the Anthropic SDK in Vercel functions) writes Ask North answers and resume bullets
- [Supabase](https://supabase.com/) stores feedback form submissions
- Everything a student enters (profile, GPA, resume, goals, test scores, saved scholarships, constellation progress) is saved in `localStorage` through `src/lib/storage.js`, so no account is needed
- Installable as an app (web manifest + service worker) and usable offline
- [Playwright](https://playwright.dev/) for end-to-end browser tests
- Deployed on [Vercel](https://vercel.com/) with Vercel Web Analytics

## Getting started

You need [Node.js](https://nodejs.org/) 20.19+ or 22.12+.

```bash
git clone https://github.com/Amrutha-2028/north.git
cd north/north
npm install
cp .env.example .env.local   # then add your keys (all optional)
npm run dev
```

Then open http://localhost:5173.

Every key is optional. Without `ANTHROPIC_API_KEY`, Ask North gives on-device answers and resume polish is off. Add the key to `.env.local` for local dev (the Vite dev server runs the `api/` functions) and to Vercel → Project → Settings → Environment Variables for production. `NORTH_AI_MODEL` and `NORTH_AI_EFFORT` optionally override the model and effort.

Every page except the feedback form works without Supabase. If you want the form to work too, create a Supabase project with a `submissions` table that has these columns: `type`, `title`, `message` and `email` (nullable). Enable Row Level Security, and add a policy that allows anonymous `insert`.

### Scripts

Run these from the `north/` directory:

| Command | Description |
| --- | --- |
| `npm run dev` | Start the dev server with hot reload |
| `npm run build` | Production build into `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm run lint` | Run ESLint |
| `npm run test:e2e` | Run the Playwright browser suite (Supabase, the AI API and the model download are mocked) |
| `npm run knowledge` | Rebuild the AI index (`public/ai/`) after changing page content. Run `npm run build` first. |

See [`north/tests/e2e/README.md`](north/tests/e2e/README.md) for test setup.

## Project structure

```
north/
├── api/               # Vercel functions: ask (RAG answers), polish (resume), status
├── scripts/           # build-knowledge.mjs: crawl, chunk and embed the site
├── public/            # logo, app icons, AI index (ai/), music, planet videos
├── src/
│   ├── pages/         # one component + stylesheet per route
│   ├── components/    # Navbar, Footer, FocusTimer, ConstellationCollection, ...
│   ├── lib/           # storage, GPA, scholarships; lib/ai: search + RAG client
│   ├── App.jsx        # routes
│   └── main.jsx
└── tests/e2e/         # Playwright tests
```

## Roadmap

Ideas we're working toward (see [`north/thingstoadd.txt`](north/thingstoadd.txt)):

- A volunteer hours tracker
- A scholarships and financial aid guide
- Personalized weekly roadmaps
- A "coming up this month" feed of competitions, internships and scholarships
- Calendar integration
- Personalized weekly roadmaps generated by Ask North
- Compass as a journey through forest, mountains, city and finally space

## Contributing

Issues and pull requests are welcome. Fork the repo, create a branch, and run `npm run lint` and `npm run test:e2e` before opening a PR.

## Credits

- The Sun in Compass is real footage from NASA's Solar Dynamics Observatory (AIA 304 Å, May 8–10, 2024), fetched through [Helioviewer](https://helioviewer.org) and looped. Courtesy of NASA/SDO and the AIA science team.

## License

[MIT](LICENSE)
