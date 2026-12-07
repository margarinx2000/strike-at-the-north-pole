# Strike at the North Pole

It is December 23. Santa's elves have walked out, the sleigh is parked, and
Santa is quietly panicking. You are his negotiator, bargaining across the
table with Jingle, Union Rep of Elf Local 1225, to save Christmas.

The union has five demands (Cookie Rations, Cocoa Breaks, Workshop Heating,
Toy Quota Cap, Christmas Day Off), but not equally: one is their whole heart,
one is a decoy they barely care about, and their true priorities are secret.
You have 5 rounds and a budget of 100 Christmas Spirit. Each round you make
one offer on one topic (Token 5, Fair 15, Generous 30) and read Jingle's
reaction: a big reaction means you touched something real, a shrug means you
fed the decoy, and if the mood meter hits zero the union walks out. Reach the
deal before midnight and the server issues the official **North Pole Labor
Accord**, a typeset contract built from the actual terms you negotiated,
stamped with your score and signed under the Great Seal. Every ending, deal or disaster, is also reported in the **North Pole Gazette**, a full newspaper front page the server writes from your game. Every ending also
awards you a negotiator title based on how you played, from *The Cookie
Whisperer* to *The Grinch's Favorite*.

## How it uses the Netlify primitive (submission paragraph)

Strike at the North Pole runs entirely on Netlify Server: at the start of
every game a Netlify Function generates the elf union's secret demands (a
hidden priority weight and minimum acceptable offer for each of the five
topics) and stores them in Netlify Blobs, and those secrets never leave the
server while the negotiation runs. Every offer is applied by a Function,
which recomputes the hidden satisfaction and the public mood meter and
returns only Jingle's written reaction, so the entire game, reading the
rep's tone to deduce what the union truly wants, is impossible to play or
cheat from the client. When a deal is signed, a Function generates the North
Pole Labor Accord, an official contract page built from the stored final
terms of that specific game, served at its own shareable, printable URL.
And whatever the ending, a Function also writes the North Pole Gazette, a
newspaper front page reporting that specific negotiation, its real hidden
priorities included, now that the bargaining is done.

## Layout

- `index.html`, `game.js`, `common.js`, `styles.css` — the static frontend
  (no build step): intro, the bargaining table with Jingle's mood-driven
  face, offer cards, meters, endings, and the reveal of the hidden demands.
- `netlify/functions/_lib.mjs` — all game logic: hidden-demand generation,
  offer application, satisfaction and mood math, Jingle's reaction lines,
  negotiator titles, and the Accord document generator.
- `netlify/functions/start-game.mjs` — `POST /api/start-game` (accepts an
  optional negotiator nickname).
- `netlify/functions/get-state.mjs` — `GET /api/get-state?id=…`
- `netlify/functions/offer.mjs` — `POST /api/offer` `{ id, topic, level }`
- `netlify/functions/accord.mjs` — `GET /api/accord?id=…`, the printable
  North Pole Labor Accord (deal games only).
- `netlify.toml` — publish root, functions directory, `/api/*` redirect.
- `test/logic.test.mjs` — local logic tests against an in-memory store.

## Running the tests

```
node test/logic.test.mjs
```

17 checks: hidden-demand generation, no-leak API responses, reaction hint
rules, mood rules, deal reachability and score math, walkout and midnight
endings, budget enforcement, negotiator titles, and Accord generation
(including nickname escaping).

## Deploying

Deploy the folder to Netlify as a new site (free credit-based plan). The
`@netlify/blobs` dependency in `package.json` is the only package; game
state lives in a Netlify Blobs store named `strike-negotiations`.
