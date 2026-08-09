# Frozen MVP Ruleset

This prototype implements only the rules below.

## Cowries

- Four independent cowries are rolled
- `OPEN = 1`
- `CLOSED = 0`
- total open count maps to:
  - `0 open -> 8` (`ASHTA`)
  - `1 open -> 1`
  - `2 open -> 2`
  - `3 open -> 3`
  - `4 open -> 4` (`CHAMMA`)
- Client-demo pacing protection: the first two rolls after a bonus remain fully random
- If both rolls miss, that player's third roll is guaranteed to be `4` or `8`
- Human and Bot Bora protection counters are tracked independently

## Turn flow

1. Roll the cowries
2. Choose one legal pawn
3. Move exactly by the rolled value
4. Resolve capture, finish, and bonus turn
5. Pass to the opponent unless a bonus applies

## Entering the board

- All pawns start in `BASE`
- A pawn may leave `BASE` only on `4` or `8`
- On `4` or `8`, the player may either:
  - introduce one pawn from `BASE` onto the start square
  - move an already active pawn by that full roll value

## Path model

Each pawn:

1. enters on its player's starting safe square
2. travels once around the full outer ring
3. may enter the player's inner route
4. follows the player's eight-cell inner route
5. reaches the shared center with an exact roll

## Inner route rule

- A player may not enter the inner finishing route until that player has captured at least one opponent pawn
- This is tracked as `player.hasCapturedOpponent`
- Before the first capture, a pawn that reaches the cell immediately before its start/inner entrance must wait there
- A waiting pawn cannot wrap around or move again until that player has captured an opponent
- The waiting cell is not safe, so an opponent may capture that pawn and return it to `BASE`
- After the first capture, any of that player's pawns may enter the inner route when reaching the entrance

## Safe squares

Safe squares are:

- top middle
- left middle
- right middle
- bottom middle
- center

Opponent pieces cannot be captured on safe squares.

## Capture

- A capture occurs only when a pawn lands exactly on an opponent pawn
- The landing square must be non-safe
- Captured pawns return to `BASE`
- Capturing grants a bonus turn

## Bonus turns

Bonus turns are granted for:

- rolling `4`
- rolling `8`
- capturing an opponent pawn

## Exact finish

- A pawn must reach the center with an exact roll
- Overshooting the center is illegal
- If no pawn has a legal move, the turn is passed after showing `NO LEGAL MOVE`

## Win condition

- The first player to bring all four pawns to the center wins

## Out of scope

This demo does not implement:

- regional variants beyond this ruleset
- online multiplayer
- 3-player or 4-player local mode
- service worker offline support
