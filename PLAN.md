# Station: implementation plan

A phone-first TypeScript puzzle game built on the *Bus Traffic Fever* idea (see
`bus_traffic_fever_research_redesign_document.md`), rebuilt as a set of pure logic riddles.
"Station" is a working title.

## 1. The game in one paragraph

Buses are jammed in a small lot. Each can only drive straight out in the direction it points, to one
of a few stops. Above them a crowd circles on a carousel, in groups of one colour, fed by a queue on
each side. As a matching group passes the gate it boards; a full bus departs and frees its stop.
Clear the lot to win. Everything is visible from the start, nothing is random, and there is never a
rush: the carousel keeps turning, so every opportunity comes round again.

## 2. What the first prototype showed

This was before the carousel: one line, boarding strictly from the front.

I tested the base rules with a throwaway solver: up to 1,500 random levels per setup, on a 6x7 lot.

| Buses / colours / stops / gates | Solvable | Greedy player wins* | Riddle-grade** | Most states |
|---|---|---|---|---|
| 8 / 4 / 3 / 0 | 44% | 50% | 2.5% | 767 |
| 10 / 4 / 3 / 0 | 28% | 35% | 3.0% | 3,318 |
| 12 / 5 / 4 / 0 | 18% | 17% | 4.1% | 24,500 |
| 8 / 4 / 3 / 2 | 33% | 25% | 7.6% | 674 |
| 10 / 4 / 3 / 3 | 16% | 18% | 5.2% | 2,908 |

\* Median over solvable levels, for a player who always sends a bus matching the front passenger
if one can move, and otherwise picks at random.
\** My provisional bar: greedy wins under 5%, random play wins under 2%, and at least 3 moments
where a legal move loses the level.

What follows from this:

1. **Most levels are not riddles.** Matching the front colour often just works. "Solvable" is far
   too weak a quality bar, so every level must also defeat the greedy player.
2. **Exhaustive solving is cheap** (under 2 ms per level on average on this PC). The same solver
   can ship in the game and give exact answers, not estimates.
3. **Gates helped at 8 and 10 buses**, but not at 12 buses / 5 colours. Big boards are not the goal.
4. **The main design risk is shallow traps.** After a wrong move, random play got stuck in about
   half a move on average. That is a slap, not a riddle. Good levels let a wrong idea run for
   several moves before it fails, so we must search for that property (section 5).

## 3. Design

### Pillars
- **One idea per level.** Each level has a one-sentence thesis, such as "the bus you need first
  must leave last". If we cannot write the sentence, the level is cut.
- **Small and dense.** 5-12 buses. Difficulty comes from the idea, not the bus count.
- **Everything visible.** No hidden colours, randomness, timers or reflexes.
- **Thinking is free.** Unlimited undo and restart. No lives, coins, streaks, boosters or ads.

### Exact rules
- **Move:** tap a bus whose straight path to the edge is clear, while a stop is free.
- **Seats = length.** One seat holds one group, drawn as six people.
- **Carousel:** 4 to 8 tiles, one group each, turning one tile at a time (0.75 s at the default speed, adjustable in Settings).
- **Boarding:** a group at the gate boards the earliest bus that has a seat of its colour.
- **Refilling:** light tiles refill from the left queue, dark tiles from the right, as they pass it.
- **Timing:** when more matching groups are riding than a bus has seats, the moment you send it
  decides which board, and so which queue moves up. Only some levels depend on this, and then the
  right moment lasts at least 3 tiles (2.25 s at the default speed) of every lap.
- **Doors open one departure at a time,** once the carousel is calm (nobody left who can board, no
  tile left to refill). A bus sent earlier drives to its stop and waits.
- **Stuck:** calm, not won, and no bus can leave. The only failure condition.

**Why it is still a riddle and not a reflex test.** While calm, turning changes nothing, so a move is
exactly "which bus, and which group boards first". That is a finite choice, which the solver searches
completely. Tapping quickly can never reach anything the solver has not considered.

### Chapters
Each mechanic breaks an assumption the previous chapter taught. 12 levels each, all open.

| # | Chapter | New rule | What the player must now question | Status |
|---|---|---|---|---|
| 1 | First departures | Base rules | "Send the colour that's next" | Built |
| 2 | Chained buses | Two buses leave together and need two stops | "One tap costs one stop" | Built |
| 3 | Bollards | Some cells flip open/shut after every move | "Order matters, but count doesn't" | Built |
| 4 | Two-colour buses | One bus seats two colours | "A matching bus will leave soon" | Built |
| 5 | Grand station | Combinations of the above | Everything | Built |

Rhythm within a chapter: one or two teaching levels, then a steady climb in difficulty in which
roomy lots alternate with small tight ones, two lots are drawn by hand, and the flavour rotates.

### Changes from the document
| Document | Plan | Reason |
|---|---|---|
| Boosters, extra slots | Cut | They let players skip the riddle |
| Clouds, timers, Blitz mode | Cut | They test memory and speed |
| Coins, streaks, races, shop | Cut | Solving is the reward |
| Boulders | Cut | Mostly another blocker, no new idea |
| VIP bus (3-move limit) | Later candidate | Adds pressure; must prove it creates new deductions |
| Limited undo | Unlimited | Supports experimenting |
| Unity / Godot | TypeScript web | Your requirement |

### Help without powerups
One Hint button, always free and unlimited, answered exactly by the solver. Each tap in the same
position says a little more:
1. Whether the level can still be solved. If not, it offers to rewind to the last solvable position.
2. Which tempting bus is a trap, if there is one.
3. Which bus to send.

The level list marks levels solved without steps 2 and 3. The mark unlocks nothing.

### Daily riddle
One per date, from a bank of 365 generated and checked before release, so it works offline and
nobody gets an unvetted level. No streak counter.

## 4. Phone experience
- **Portrait, one-handed**, designed at 360x640 and scaled up. From the top: title bar, passenger
  line, stops, lot, then Undo / Restart / Help within thumb reach.
- **Every passenger moves on their own** and has a place to be: queue, tile, or running to a bus.
  A symbol on each group shows its colour. Queues that would not fit the screen are rejected.
- **Cells of at least 46 px**, so the smallest bus is a 46x92 target.
- **Tap** sends a bus. **Hold** previews its path. Tapping a blocked bus nudges it and flashes
  whatever blocks it.
- **Never wait.** Buses can be sent while others are still boarding.
- **Colour plus symbol** on every bus and passenger; reduced-motion support; no sound.
- **Installable and offline** as a PWA; progress stored on the device.
- **Feel:** suspension bounce on boarding, a calm finish. No confetti walls.

## 5. Level pipeline

### What makes a level hard
Not its length. We simulate a player who is tempted by three common instincts: send the bus
that would fill up best right now, dig out a bus for the commonest colour riding, and free the most
other buses. They pick moments at random, but avoid losses they can foresee two moves ahead. **Difficulty** is how many doublings of attempts that
player needs: 0 always wins, 5 wins 1 time in 32. Computed exactly, not by sampling. Also measured:
- **Surprises:** how often every winning route must go against all the favourite moves.
- **Opening lure:** the most natural first move always loses.
- **Lure depth:** how many moves a tempting mistake keeps working.
- **Instinct win:** chance of winning on instinct alone. Above 5% it is not a riddle.
- **Timings and window:** how many moves need the right moment, and how long that moment lasts.
- **Mechanic value:** how much easier the level gets without its chains or bollards.

### Knobs (`tools/campaign.ts`)
- **Target difficulty** per slot, rising through each chapter.
- **Flavour:** *lure* (the obvious move is wrong), *garden* path (wrong ideas last long),
  *needle* (few orders work) or *timing* (the right bus at the wrong moment loses).
- **Construction:** lot size, buses, colours, stops, tiles, how mixed the crowd is, chains, bollards,
  two-colour buses, or a hand-drawn lot.

### Process
1. Random levels from the recipe, improved by small mutations towards the target and flavour.
   Unsolvable candidates are never accepted. The same seed gives the same level.
2. **Hand-drawn lots**, two per chapter: a person draws the shape; the search finds the paint,
   chains and crowd that make it a riddle.
3. Tests reject the campaign if any level is unsolvable, winnable on instinct, does not need its
   mechanic, repeats another's lot, or is not harder than the one before.
4. People play them. Dull ones are re-searched by name: `npm run generate -- --seed 7 "Level Name"`.
   `--polish` re-searches whatever misses its brief.
   The simulated player is a model; playtests should tune its instincts.

## 6. Architecture

```
src/core/    rules, state, solver, metrics    pure TypeScript, no DOM
src/game/    session, undo history, progress, hints
src/view/    SVG board, animation, input
src/levels/  campaign and daily JSON, schema
tools/       generate, analyse, validate (Node CLI)
tests/       unit, property, browser
```

- **One rules function:** `apply(state, bus, moment) -> { state, events }` runs the carousel until it
  is calm. The game, solver, generator and tests all use it, so they cannot disagree.
- **The session** plays those events out against a clock and knows what should be on screen now. The
  view only draws it: SVG for buses, canvas for the crowd. Win and stuck are judged from the calm
  state alone, which rules out the original's false Game Over.
- **Immutable state:** undo is just the previous state.
- **Stack:** strict TypeScript, Vite, Vitest, Playwright, a PWA plugin. SVG with no UI framework or
  game engine: about a dozen moving objects do not need one, and it stays sharp and light.
- **Lint rule:** `core` may not import from `game` or `view`.
- **Versioned saves** with migration, and stable level IDs, so updates never lose progress.

### Tests
- **Rules:** a unit test per rule and per interaction between mechanics.
- **Properties, on random levels:** passengers are conserved; "stuck" appears exactly when no legal
  move exists; the pruned solver agrees with a brute-force one.
- **Every shipped level, in CI:** solvable, greedy fails (teaching levels exempt), label matches,
  difficulty follows the curve.
- **Browser:** replay each solution through real taps at phone sizes, in Chromium and WebKit; rapid
  tapping; reload mid-level; offline start.
- **Budgets:** under 150 KB compressed JS, 60 fps on a mid-range phone, help answers under 100 ms.

## 7. Status

Done: rules, solver, five chapters (60 levels), generator, hints, installable offline build.
Sound was dropped by decision.

Next:
1. Host it on HTTPS so it can be installed; test on a real iPhone and Android phone.
2. Playtest. Tune the simulated player to where people really get stuck; replace dull levels.
3. Daily riddle bank, from the same generator.

## 8. Risks

| Risk | Response |
|---|---|
| Traps too shallow | Search for depth; playtest at milestone 2; adjust stops and seats first |
| Generated levels feel samey | Thesis per level, similarity filter, hand-built key levels |
| Undo turns riddles into trial and error | Deep traps and few solutions make poking slow; watch for it in playtests |
| Mechanics overload | One per chapter; only the last chapter combines them |
| Timing feels like a reflex test | Wide windows, another chance every lap, free undo, hints that circle the group |

## 9. Out of scope for the first version
Accounts, server, analytics, ads, payments, level editor, app stores. The web build can be wrapped
for the stores later.
