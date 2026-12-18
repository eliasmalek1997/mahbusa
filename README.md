# Mahbusa

Play Lebanese backgammon (Mahbusa) — and the Lebanese rummy card game **14** — together from anywhere, no sign-up required.

- `/` — Mahbusa (backgammon)
- `/14` — the card game 14: play the computer (1–3 bots) or invite family & friends by link; empty seats can be filled with the computer

## Quick start

```bash
npm install
npm run dev
```

Open http://localhost:3000. Without Supabase credentials the app runs in **local mock mode** — open the game link in a second browser tab to play both sides on one machine.

## Environment variables

Copy `.env.local.example` to `.env.local` and fill in your Supabase credentials:

```
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key-here
```

If both variables are empty the app silently falls back to mock mode (no persistence).

## Supabase setup

1. Create a free project at https://supabase.com
2. Open the SQL Editor and run `supabase-schema.sql` (this includes the `fourteen_games` table for the card game)
3. Go to **Database → Replication** and enable the `games`, `rooms` and `fourteen_games` tables for realtime
4. Copy your project URL and anon key into `.env.local`

## Local testing (two-player on one machine)

1. `npm run dev`
2. Open http://localhost:3000 → Create Game
3. Copy the game URL from the waiting screen
4. Open that URL in a **private/incognito window** or a second browser profile
5. Enter a name and join — the game starts

## Running tests

```bash
npm test            # run once
npm run test:watch  # watch mode
```

## Vercel deployment

1. Push this repo to GitHub
2. Import the repo in Vercel
3. Add `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` in Vercel project settings
4. Deploy

## Project structure

```
app/
  14/page.tsx               Card game: setup (players, match length)
  14/[roomCode]/page.tsx    Card game: lobby + table
  page.tsx                  Landing / create-game page
  game/[roomCode]/page.tsx  Game room

components/
  fourteen/       PlayingCard, MeldView, GameTable, Lobby, RulesModal
  Board.tsx       Main board + interaction logic
  Point.tsx       Single board point with checkers
  Checker.tsx     Individual checker token
  Dice.tsx        Dice face rendering
  MoveLog.tsx     Scrollable move history
  PlayerPanel.tsx Player name + turn indicator

lib/fourteen/       Card game 14 (pure TypeScript, no UI)
  types.ts        State, actions, rules constants
  cards.ts        Deck (2×52 + 2 jokers), values, sorting, seeded RNG
  melds.ts        Set/run validation (arrangeGroup) and adding to table melds (tryAdd)
  solver.ts       Best-melds search (used by the computer + discard-pile check)
  engine.ts       Lobby, dealing, turn actions, scoring, undo
  bot.ts          Computer player (botStep)
  repository.ts   Supabase/mock persistence with optimistic concurrency

lib/game/
  types.ts        All types + RULESET config object
  initialState.ts initializeGame, serializeGameState, validateGameState
  rules.ts        rollDice, getLegalMoves, applyMove, canBearOff, endTurn, …
  scoring.ts      computeScore, getCheckersRemaining

lib/supabase/
  client.ts           Supabase client (mock-aware)
  gameRepository.ts   createGame, getGame, joinGame, updateGameState, subscribeToGame

tests/
  rules.test.ts   31 unit tests for the backgammon rules engine
  fourteen.test.ts  Card game: melds, turn rules, scoring, and full bot-vs-bot simulations
```

## Card game 14 — rules implemented

Two 52-card decks + 2 jokers, 2–4 players, 14 cards each (the first player gets 15 and starts by playing/discarding). On your turn: draw from the deck (or take the top discard only if you can use it in a meld right away), meld/add, then discard. A card that could be added to a meld on the table can't be discarded (unless every card you could discard fits). First meld must total ≥ 51 (A = 11, J/Q/K = 10). Sets are 3–4 of a rank in different suits; runs are 3–13 in one suit (ace low or high, no wrap); one joker per meld. Once opened, you may swap a real card from your hand for a joker on the table (it must be the card the joker stands in for) and must use that joker right away. Going out scores −10. Others score the cards left in hand; a joker counts 25, or 5 if its holder showed it (players may show a joker at any time in the round). Players can chat, and everyone is alerted when someone is down to 3 cards. The match ends at 101 or 201 (chosen at setup), lowest score wins, and can be ended early between rounds.

Note: the full game state (including every hand) is stored in one row so players stay in sync; the UI only shows you your own hand, but this is meant for friendly games, not tournaments.

## TODO / future improvements

- **Family rule variants** — different starting positions, no-pinning mode, enter-from-bar
- **Rematch** — restart with the same players
- **Match score to 31** — full match play across multiple games
- **Spectator mode** — watch a live game
- **Chat / voice notes** — in-game communication
- **Animated checker movement** — smooth slide transitions
- **PWA install** — Add to Home Screen on iPad
- **Sound effects** — subtle dice roll and checker sounds
- **Reconnect indicator** — show when opponent drops
- **Turn timer** — optional countdown per turn
