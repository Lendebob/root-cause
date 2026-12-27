# Root Cause

Build a cause-and-effect model of a real phenomenon, run it, and find out whether you are right
**for the right reason**. A multiple-choice test accepts "the fish die because fertilizer is
poison". Root Cause notices that the path in your model is not the real mechanism.

Built for ConstructEd 2026.

## Run it

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # engine tests + pack validator
npm run build    # static site in dist/ (relative paths, works on GitHub Pages)
```

## How it works

- **Engine** (`src/engine/`) knows nothing about any subject. It simulates a signed, weighted
  causal graph by path tracing (`simulate.ts`). It compares the learner's graph with the expert
  graph and returns one of four verdicts (`diagnose.ts`):
  - right answer, right reason;
  - right answer but a skipped mechanism;
  - right answer, wrong reason;
  - wrong answer.

  `feedback.ts` turns the verdict into Socratic feedback from templates.

  A case can also ask for a feedback loop, reinforcing or balancing. In a qualitative model a loop
  never changes the predicted direction, so the loop is checked on its own: a missing loop means
  a skipped mechanism, and a loop with a wrong sign means the right answer for the wrong reason.
- **Packs** (`src/packs/*.json`) are the subject data:
  - variables;
  - expert links, each with an explanation;
  - cases (levels);
  - a library of known misconceptions;
  - sources.

  Adding a subject means adding a JSON file to `src/packs/index.ts`, with no engine or UI changes.
- **Validator** (`src/engine/validate.ts`, run by `npm test`) checks that every case is solvable,
  that every loop has the kind it claims, and that every misconception is caught, so a
  hand-written or AI-drafted pack fails loudly.

No backend, no accounts. Progress stays in the browser's localStorage.

## Packs and sources

- **The Green Lake** (biology, ecology): a chain of causes and two competing effects. Source:
  OpenStax Biology 2e, 46.3 Biogeochemical Cycles (CC BY-NC-SA 4.0).
- **The Warming Planet** (earth science, climate): the greenhouse effect, which ice raises the
  sea, and the ice-albedo feedback loop. Sources: NASA Science, NOAA (Twenty Questions and Answers
  About the Ozone Layer, 2022), NSIDC and NASA Earth Observatory.

The text in the packs is our own wording. Each pack lists its sources, and the game shows them
after a case is solved.

## AI use

Built with Claude Code (Anthropic) as a coding assistant. Pack content was drafted with Claude.

## Deploy

```bash
npm run deploy   # builds and publishes dist/ to the gh-pages branch (GitHub Pages)
```
