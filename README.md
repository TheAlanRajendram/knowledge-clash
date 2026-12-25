# Knowledge Clash

A fast-paced multiplayer general knowledge party trivia game designed for **1 TV / big screen** and **2–8 smartphones** (built for 4+ players).

## How to Play
1. Open **`/tv`** on your TV or laptop to create a room and display the QR code + 4-letter room code.
2. Players scan the QR code (or visit **`/play`**) on their phones, enter a nickname, and pick a character.
3. Vote secretly on category doors, answer quickly for speed/fastest/streak bonuses, and climb to the final podium!

## Local Development
```bash
bun install
bun run build
bun run start
```
Then open `http://localhost:8080/tv` for the TV stage and `http://localhost:8080/play` for player controllers.

## Testing
```bash
bun run test
```
Runs unit tests for the question bank and state machine (`tests/gameEngine.test.js`) plus a real 1-TV + 4-phone Socket.IO integration test (`tests/e2e.test.js`).
