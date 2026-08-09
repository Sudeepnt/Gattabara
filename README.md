# Gattabara Web Prototype

This is a static HTML/CSS/JavaScript prototype of Gattabara, based on Chowka Bara (also known as Chowka Bhara / Ashta Chamma), built for an iPhone-first client demo. It runs entirely in the browser with no backend, no login, no build tooling, and no third-party game engine.

## What is implemented

- Human vs Bot Bora MVP with four blue pawns versus four gold pawns
- Demo roll protection keeps the first two rolls random, then guarantees Chamma or Ashta on the third roll after a dry streak
- Four-cowrie roll system with outcomes `1`, `2`, `3`, `4`, and `8`
- Bonus turns on `4`, `8`, and capture
- Safe crossed squares plus safe center
- Capture sends the opponent back to base
- Inner route unlock only after the player's first capture
- Exact roll required to finish in the center
- Game over when all four pawns finish
- Mobile-first SVG board, basic audio, haptics, overlays, and debug tools

## Regional-rule simplifications

Chowka Bara has many rule variants. This Gattabara prototype intentionally freezes one simplified, consistent ruleset for demo purposes. See [docs/RULESET.md](/Users/sudeepnt/Desktop/Internall%20LLM/Client%20projects/docs/RULESET.md).

## Board and path system

The board model is explicit in [game.js](/Users/sudeepnt/Desktop/Internall%20LLM/Client%20projects/game.js):

- `BOARD.outerRing` defines the 16 perimeter cells
- `BOARD.innerRing` defines the 8 inner cells around the center
- `BOARD.routes.human` and `BOARD.routes.bot` define each player's route
- the human route is the outer ring rotated to start from bottom middle
- the bot route starts from top middle
- movement uses pawn `status` and `progress`, not DOM coordinates

Each pawn follows:

1. Enter on its starting safe square after `4` or `8`
2. Travel around the outer ring
3. Enter the player's inner route only after the player has captured at least one opponent
4. Follow the player's eight-cell inner route
5. Reach the shared center on an exact roll

Before unlocking the inner route, a pawn that completes the outer ring waits on the cell immediately before its entrance. It cannot wrap or advance, and it remains capturable there.

## How to run locally

Use any static HTTP server from the project folder. Example:

```bash
python3 -m http.server 8080
```

Then open `http://localhost:8080` in a browser. Do not expect standalone/PWA behavior from `file://`.

## Deploy

This folder can be deployed unchanged to any static host such as:

- Netlify
- GitHub Pages
- Cloudflare Pages
- Vercel static hosting

## Debug mode

Open the game with:

```text
?debug=true
```

This enables a developer-only panel for:

- forcing the next roll to `1`, `2`, `3`, `4`, or `8`
- creating a human capture opportunity
- placing a human pawn near finish
- setting the human to 3 of 4 finished
- resetting the match

## Visual configuration

- Layout and polish are in [styles.css](/Users/sudeepnt/Desktop/Internall%20LLM/Client%20projects/styles.css)
- Board drawing and piece rendering are in the renderer section of [game.js](/Users/sudeepnt/Desktop/Internall%20LLM/Client%20projects/game.js)
- icons live in [icons/icon.svg](/Users/sudeepnt/Desktop/Internall%20LLM/Client%20projects/icons/icon.svg)

## Rules configuration

- game constants and routes are in the configuration and board-model sections of [game.js](/Users/sudeepnt/Desktop/Internall%20LLM/Client%20projects/game.js)
- rules live in the `RulesEngine`
- self-tests are exposed as `window.runGameTests()`

## Adding 4-player mode later

The current state shape and route model are structured so more players can be added by:

1. extending `CONFIG.players`
2. defining additional rotated outer/inner routes
3. updating UI labels and piece base positions
4. switching turn order from two-player toggle to player list rotation

The current MVP deliberately does not spend time on that expansion.
