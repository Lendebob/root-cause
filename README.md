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
- **Packs** (`src/packs/*.json`) are the subject data:
  - variables;
  - expert links, each with an explanation and a source;
  - cases (levels);
  - a library of known misconceptions.

  Adding a subject means adding a JSON file to `src/packs/index.ts`, with no engine or UI changes.
- **Validator** (`src/engine/validate.ts`, run by `npm test`) checks that every case is solvable
  and that every misconception is caught, so a hand-written or AI-drafted pack fails loudly.

No backend, no accounts. Progress stays in the browser's localStorage.

## Content sources

The Green Lake pack is based on OpenStax Biology 2e, 46.3 Biogeochemical Cycles (CC BY 4.0).
The text is our own, and the source is cited in the pack and shown in the game.

## AI use

Built with Claude Code (Anthropic) as a coding assistant. Pack content was drafted with Claude,
and every link cites its source.

## Deploy

```bash
npm run deploy   # builds and publishes dist/ to the gh-pages branch (GitHub Pages)
```
