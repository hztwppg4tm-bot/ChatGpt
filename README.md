# Stormforge Royale

Stormforge Royale is an original browser-based 2D top-down battle royale prototype with:

- a clear square-grid map
- a real-time multiplayer Node server using built-in HTTP + SSE updates
- a simple locker with one default skin and one default pickaxe
- config-driven build pieces and static world buildings that are easy to expand later

## Content customization

Everything you asked to make easy to change lives in `content.js`:

- `CONTENT.cosmetics.skins` for player skins
- `CONTENT.cosmetics.pickaxes` for pickaxe cosmetics
- `CONTENT.buildingPieces` for player-built walls/boxes
- `CONTENT.worldStructures` for map buildings/POIs

You can add more skins, pickaxes, and build pieces by appending new objects to those arrays.

## Run locally

```bash
npm start
```

Then open <http://localhost:4173> in multiple browser tabs/windows to test multiplayer.

## Controls

- `WASD` move
- `Mouse` aim
- `Click` or `Space` shoot
- `E` place your selected build piece
- `L` open or close the locker
