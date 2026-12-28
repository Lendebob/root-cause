# Root Cause

Build a cause-and-effect model of a real phenomenon, run it, and find out whether you are right
**for the right reason**. A multiple-choice test accepts "the fish die because fertilizer is
poison". Root Cause notices that the path in your model is not the real mechanism.

Built for ConstructEd 2026. Try it at https://lendebob.github.io/root-cause/.

Seven subjects: biology, earth science, economics, physics, health, history and chemistry. Each
subject has sections, and a section is one theme with its own model and its own tasks. Seven
sections are ours, five cases each. Teachers add tasks to them, or build a section of their own:
their own model on a board, then one or more tasks on it.

Learners need no account: progress stays in the browser, and a rating needs no sign-in either.

| Address | Page |
|---|---|
| `#/` | Home: every task by subject, the map of cases, the materials |
| `#/welcome` | the landing page (the Root Cause name in the rail) |
| `#/subjects` | every subject with its sections |
| `#/section/lake` | a section: its cases and the teachers' tasks |
| `#/play/dust/3` | a section's case, here the third |
| `#/task/<id>` | a teacher's task |
| `#/teach` | sign in, your sections and tasks |
| `#/teach/section` | a new section with its own model (`/new/history` starts it in a subject) |
| `#/profile` | progress, settings, what the browser keeps, teacher sign-in |

## Run it

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # engine, packs, teacher tasks, translations
npm run test:rules   # firestore.rules on the local Firestore emulator (needs Java)
npm run dev:emulator # http://localhost:5180 on the Auth and Firestore emulators, with a test teacher
npm run build    # static site in dist/ (relative paths, works on GitHub Pages)
```

Without a Firebase config the site runs as a static page and the teacher pages say they are off.
To switch them on, see [Teacher tasks: setting up Firebase](#setting-up-firebase).

## How it works

- **Engine** (`src/engine/`) knows nothing about any subject. It simulates a signed, weighted
  causal graph by path tracing (`simulate.ts`). It compares the learner's graph with the expert
  graph and returns one of four verdicts (`diagnose.ts`):
  - right answer, right reason;
  - right answer but a skipped mechanism;
  - right answer, wrong reason;
  - wrong answer.

  `feedback.ts` turns the verdict into Socratic feedback from templates.

  A case can also hide a feedback loop, reinforcing or balancing. In a qualitative model a loop
  never changes the predicted direction, so the loop is a bonus: the right chain solves the case,
  and in a case with a loop, finding it with the right kind earns the third star.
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

Learners need no account. Progress, theme and language stay in the browser's localStorage.

## Playing a case

- The first case of every subject is a guided tutorial: every variable is already on the board
  (not all of them matter), and a four-step strip above it shows what to do next.
- An arrow is drawn from the dot on the right of a card to its effect, or from the ring on the
  left of a card to its cause.
- A new arrow asks which way it works: when the cause goes up, does the effect go up or down.
  The sign can be flipped later with a click.
- Link strength (the dots on an arrow) appears only where two effects compete, as with the
  lake's algae or a volcano's ash.
- Text hints are free. When they run out, the same button shows one expert link at a time;
  using it costs one star, never the last.

## Home and the landing page

Home lists every task by school subject, with a filter: our cases and the teachers' tasks under
each section, with stars and ratings, a button that continues from the first unsolved case, and
the materials of each subject. The landing page (`#/welcome`) plays one real case per subject as a
moving chain: the cards come in, each arrow is drawn with a pulse running along it, the next card
shows whether it grows or falls, and the verdict closes it. It holds while pointed at, and with
`prefers-reduced-motion` it shows the finished chain and changes only when a subject is picked.

## The map of cases

Home draws every case as a 3D map in the subjects' colours: one hub per school subject with the
cases of its sections, and a line between two cases whose mechanisms share a cause or an effect. Climate and the
ocean share CO₂, so a dashed thread joins their cases. The map is built from the packs, so a new
case joins it by itself. Drag turns the map, hovering lights up a subject or a case with the cases
linked to it, and a click opens the subject or the case.

Teachers' tasks join the map once they are public and rated at least 3.5 out of 5 by at least
three people (`GRAPH_MIN_RATINGS`, `GRAPH_MIN_AVERAGE` in `src/community/task.ts`). They are drawn
as rings beside their section and linked to the cases whose mechanisms they share.

It is one canvas with a small force layout (`src/ui/graphLayout.ts`) and no 3D library. It stops
turning under the pointer and under `prefers-reduced-motion`, and pauses while off screen or in a
background tab.
Screen readers get a text alternative, and the same cases are listed below the map as links.

## Packs and sources

- **The Green Lake** (biology, ecology): fertilizer runoff, algae and the oxygen fish need; two
  effects compete, and one case hides a feedback loop. Sources: OpenStax Biology 2e, 46.3
  Biogeochemical Cycles (CC BY-NC-SA 4.0, cited only) and the USGS Water Science School.
- **The Warming Planet** (earth science, climate): the greenhouse effect, which ice raises the sea,
  the ice-albedo and water-vapour loops, and a volcano's shadow. Sources: NASA Science, NOAA
  (Twenty Questions and Answers About the Ozone Layer, 2022), NSIDC, NASA Earth Observatory and
  the USGS Volcano Hazards Program.
- **The Price at the Pump** (economics, supply and demand): a refinery outage, summer driving, a
  price cap, expensive oil and the empty roads of 2020; the "greedy sellers" explanation. Sources:
  U.S. Energy Information Administration and the Federal Trade Commission's 2006 report on
  post-Katrina gasoline prices.
- **Heat on the Move** (physics, heat): a cooling cup of cocoa, a wool sweater, a cold bench, a
  thermostat and an attic; the beliefs that a sweater makes heat and that metal is colder than
  wood. Sources: OpenStax University Physics
  Volume 2 (cited only) and the U.S. Department of Energy.
- **Flu Season** (health, infectious disease): how flu spreads through a school, why an outbreak
  ends, how vaccines and handwashing protect people, and why antibiotics do not cure the flu. Sources: CDC.
- **The Dust Bowl** (history, the 1930s): the plowed-up prairie, wartime wheat prices, the dust
  that made the drought worse, soil conservation, and the families who left; the "rain follows the
  plow" belief. Sources: National Weather Service (Dodge City and Norman), USDA Natural Resources
  Conservation Service, NASA GISS (Cook et al. 2009) and the National Park Service.
- **The Acidifying Ocean** (chemistry, acids and bases): CO₂ dissolving into seawater, carbonate
  ions and shells, an Oregon oyster hatchery, the base hatcheries now add, and the cold waters
  around Alaska.
  Sources: NOAA (PMEL, the Ocean Acidification Program and the Ocean Service).

The text in the packs is our own wording. Each pack lists its sources, and the game shows them
after a case is solved.

## Teacher tasks

A teacher signs in with Google, picks a section (one of ours or their own) and writes a task on
that section's model:

- the situation: a title, a brief and a question for the learner, in any of the six languages;
- the mechanism: what changes and which way, what to predict, the chain of causes between them
  (offered from the model's own links) and up to four extra cards;
- hints, from gentle to direct;
- materials: up to six books, articles or pages the task draws on, each with an optional https
  link, listed beside the task for learners (our cases list their section's sources);
- the name to show with the task, which may be empty.

The expected answer is never typed in: the editor works it out from the section's model and shows
it, so a task can't teach a wrong answer. A check beside the form lists what is missing in plain
words, and the same check runs again before a task is shown to learners
(`checkTask` in `src/community/task.ts`). Tasks are public as soon as they are saved, or kept as
drafts that only their author can open.

Anyone can rate our cases, after solving one, and other teachers' public tasks, from 1 to 5, once
each (the rating can be changed). No sign-in is asked for: the first rating signs the browser in
with Firebase's anonymous sign-in, an id with no name or e-mail address behind it. Writing
sections and tasks needs Google. A section lists teachers' tasks best rated first, using the
average pulled towards 3 until a task has a few ratings.

### Teacher sections

A teacher can also build a section of their own, in any of the seven subjects: a title, a few
lines about it, 2 to 12 cards, and 1 to 24 arrows drawn on a board from card to card, each with a
sign, a strength and a sentence on why it works. Tasks on it are written in the same editor and go
through the same check. The section appears in its subject once it is public.

In the database a section's model is stored as flat lists of strings (a link is `"v1>v2:+2"`), not
as lists of maps: Firestore rules may evaluate at most 1000 expressions per request, and checking
24 links one by one went over it. The rules check each list in one pass with a pattern, and the
site checks every item again when it reads a section and never shows one that fails
(`sectionFromDoc` in `src/community/section.ts`). With Claude the AI helper is offered only on our
sections, because the function knows only their models; with Gemini the page sends the section's
own model, so it works on teachers' sections too.

### AI helper

In the editor, a teacher can describe an idea in a sentence or two and get a draft: words, the
change, the prediction and extra cards. The draft fills the form and goes through the same check;
the chain of causes and the answer still come from the model. Either way it sends the section's
title, its variable ids and labels, the signs of its links and the idea, and nothing else: no case
texts, explanations, sources or anything about the teacher (`tests/gemini.test.ts` checks this
for every pack). Two providers, chosen by `VITE_AI_HELPER`:

- `gemini`: Gemini through Firebase AI Logic and the Gemini Developer API, on the free Spark plan
  (`src/community/gemini.ts`). The call goes from the browser with a JSON schema whose ids are the
  section's own; the key stays in Firebase. On the free tier Google may use the requests to
  improve its products, and the editor says so. 20 drafts a day on one device.
- `claude`: the `draftTask` Cloud Function (`functions/`, Blaze plan), which calls Claude Opus 5.5
  with structured output and server-side refusal fallbacks (`fallbacks: "default"`). 20 drafts a
  day per account.

### Privacy and spam

- Only the Google account id is stored with a task or section. Names and e-mail addresses stay
  with Google. A rating stores an anonymous id and the value.
- Every task write also moves the writer's counter, which can move once every 20 seconds and 500
  times per account; a new task's id comes from that counter, so one write creates one task.
- Text may not contain web addresses, in the editor and in the database rules. The editor also
  refuses e-mail addresses, phone numbers, @names, repeated letters or words, and text in capitals.
- A rating moves a task's or case's totals by exactly its value, in one transaction, and only
  someone else's public task can be rated. Each person sees only their own rating. Anonymous ids
  can rate but never write sections, tasks or counters.

All of this is enforced by `firestore.rules`, not by the page, and `npm run test:rules` checks it
against the Firestore emulator: who can read drafts, the write spacing, links, made-up fields,
faked ratings, anonymous raters, teacher sections and closed collections.

### Setting up Firebase

1. Create a Firebase project. In Authentication, turn on the Google and Anonymous providers and
   add your site's domain (for example `lendebob.github.io`) to the authorized domains.
2. Create a Firestore database.
3. Add a web app and copy its config into `.env.local` (template: `.env.example`).
4. Deploy the rules and indexes: `npx firebase login`, then
   `npx firebase deploy --only firestore:rules,firestore:indexes --project <project-id>`.
5. Recommended, and needed for the Gemini helper: App Check with Google Cloud Fraud Defense
   (reCAPTCHA Enterprise). Create a website key for your domain in the Google Cloud console of
   the same project, register the web app in App Check > Fraud Defense with that site key (no
   secret is needed), and put the site key in `.env.local` as `VITE_RECAPTCHA_SITE_KEY`.
   Enforcing App Check for Firestore is optional.
6. Optional, the AI helper. On Spark: in the console open AI Logic, choose the Gemini Developer
   API and turn it on (this creates the Gemini API key inside Firebase and enforces App Check for
   AI Logic, so step 5 is required), then `VITE_AI_HELPER=gemini` in `.env.local`.
   With Claude instead (Blaze plan and an Anthropic API key):
   `npx firebase functions:secrets:set ANTHROPIC_API_KEY --project <project-id>`,
   `npm --prefix functions install`, `npx firebase deploy --only functions --project <project-id>`,
   then `VITE_AI_HELPER=claude`.
7. `npm run build`. The page's Content Security Policy then also allows the Firebase hosts.

A new built-in section needs its pack id added to `SECTIONS()` and to the case pattern under
`caseStats` in `firestore.rules`.

## Languages

English, Russian, Spanish, French, Simplified Chinese and Hindi. The game picks the browser's
language, and a switcher is in the header.

- Interface text is in `src/i18n/messages/<lang>.ts`. A pack's words are in
  `src/packs/i18n/<lang>/<pack>.json`, keyed by ids. Links, signs and cases stay only in the
  English pack file, so a translation cannot change the science.
- Feedback templates never inflect a variable's name: names appear only as a subject or inside an
  arrow ("A → B"), so sentences stay grammatical in languages with cases and genders.
- `tests/i18n.test.ts` checks that every catalog has the English keys and placeholders, that every
  translated pack has the English structure, that no feedback shows a raw placeholder, and that
  the engine gives the same verdicts in every language.

Chinese and Hindi headings use the system's own font for the script (Microsoft YaHei or PingFang,
Nirmala UI or Kohinoor), with no italics.

The translations were made with Claude and have not been reviewed by native speakers. The English
text is the reference, and the game says so in every other language.

## Accessibility

- Three themes: light, dark, and high contrast with 125% text, larger cards and thicker arrows.
  Until the player picks one, the theme follows the system (`prefers-contrast`,
  `prefers-color-scheme`).
- Text contrast is at least 4.5:1 (WCAG 2.2 AA) in all three themes. The seven subject colours
  share one lightness (OKLCH 0.50); the dark theme lifts each to 0.78 and high contrast lowers it
  to 0.40, keeping its hue.
- A link's sign is never shown by colour alone: negative links are dashed and carry a − mark.
- Every link can be drawn, flipped and deleted from the keyboard; "Draw a link without
  dragging" sits under the board.
- Motion is turned off under `prefers-reduced-motion`.
- On a phone or a narrow window the game stacks the case, the board and the results, and the page
  scrolls; a card is added to the board with a tap.

## Type, security and credits

- Headings use Source Serif 4 (Adobe, SIL Open Font License 1.1), served from the site through
  `@fontsource-variable/source-serif-4`; body text uses the system font.
- The built page carries a Content Security Policy: scripts, styles, fonts and images come from
  the site only, and the one inline script (the theme before the first paint) is allowed by its
  hash. GitHub Pages cannot send headers, so `frame-ancestors` is not set.
- Without a Firebase config the site makes no requests to other servers. With one, the policy
  also allows Google sign-in, Firestore and, when switched on, App Check and the `draftTask`
  function, and nothing else.

## AI use

Built with Claude Code (Anthropic) as a coding assistant. Claude drafted the pack content from the
cited sources and translated the interface and the packs. OpenStax text was not given to the AI:
its licence forbids that, so the lake and heat packs only cite it.

In the site itself, the teachers' AI helper uses Gemini through Firebase AI Logic (free tier) or
Claude Opus 5.5 through the `draftTask` Cloud Function. The editor says which one runs and what it
is sent, and every draft goes through the same check as a task typed by hand.

## Deploy

```bash
npm run deploy   # builds and publishes dist/ to the gh-pages branch (GitHub Pages)
```
