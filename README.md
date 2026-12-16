# RIFTLINE

A 2-player online game about rifts: two linked openings in space. Shoot a rift on a wall, shoot its partner somewhere else, and anything that goes in one comes out of the other with the same speed.

**Play:** https://riftline-taupe.vercel.app

## Modes

- **Duel (1 v 1 online).** Fire bolts through your rifts to hit your friend from unexpected angles. There are three arenas. The first player to 5 kills wins.
- **Co-op (2 players online).** A campaign of three test chambers. You hold doors open for each other, fall into a rift to launch high, and carry a cube to a plate. Both players must reach the exit.
- **Solo (1 player, offline).** Twelve puzzle chambers for one: link two rifts, keep your speed through them, carry a cube to a plate, and bend a bolt through a rift to hit a switch you cannot reach. Later chambers add launch pads, rifts that stay open after a door shuts, cubes sent where you cannot fit, and endless falls that build speed. They unlock in order and your progress is saved in the browser.
- **Practice vs drone.** A solo duel against a bot.

## How to play with a friend

1. One player selects **Host duel** or **Host co-op**.
2. Send the 5-letter room code or the invite link to your friend.
3. Your friend types the code in **Join a friend**, or opens the link.

No account or install is necessary.

## Look

Choose **Watercolor** (default) or **Clean** in the main menu under **Settings** with the Look selector. Tab to it and use the arrow keys to switch. Your browser remembers your choice locally. Reduced motion freezes the hand-drawn outlines. If frames stay slower than 20 ms for about two seconds, the game switches to Clean until you reload or select Watercolor again.

## Level editor

Open **Level editor** from the main menu (or go to `/editor.html`). Paint pale panels, dark alloy, plasma, launch pads, exits, plates, doors, cubes and the two spawns on the grid. Number keys `1`–`9` and `Q` `W` `L` pick tools, `C` switches the plate/door letter, right-click erases, and `Ctrl`/`⌘` `Z` undoes. Use **Link** to click a plate and then the door it should open.

Press **Play** (or `P`) to test the level alone right away, and `Esc` to go back to editing. Levels save in this browser, export and import as JSON, and fit in a share link.

## Controls

| Input | Action |
| --- | --- |
| `A` `D` | Move |
| `W` / `Space` | Jump |
| Left click / `Q` | Open rift A |
| Right click / `E` | Open rift B |
| `F` / `Shift` | Fire a bolt (duel) · grab a cube (co-op) · both (solo: grabs when a cube is in reach, fires otherwise) |
| `R` | Close your rifts |
| `T` | Restart the chamber (solo) |
| `Esc` · `M` | Menu · mute |

On a phone or tablet, on-screen buttons appear while you play: move on the left; jump, fire, rift A and rift B on the right. Touch or drag anywhere else to aim. Landscape gives the biggest arena. The buttons are see-through, and one fades while your character is behind it, so the pad never hides you.

## Technical summary

- Vanilla JavaScript and Canvas 2D, bundled with Vite. There is no game engine.
- Peer-to-peer multiplayer on WebRTC data channels with [PeerJS](https://peerjs.com). The public PeerJS server only connects the two players. The game itself needs no backend, so it deploys as a static site on Vercel.
- Netcode: each player simulates their own character and sends its state at 30 Hz. The other client interpolates it. A hit counts only when the player who gets hit detects it. The host controls the shared objects (cubes, level progress).
- Physics: a fixed 60 Hz timestep. Each move is divided into substeps of 6 px or less, so fast bodies do not pass through tiles. A body that crosses a rift gets its velocity rotated into the exit rift's frame, so it keeps its speed.
- All sound is synthesized with the Web Audio API. There are no audio files.

## Development

```bash
npm install
npm run dev      # http://localhost:5199
npm run check    # headless checks: levels, rift physics, co-op routes, solo chambers (replayed to the exit)
npm run build
```

Every push to `main` deploys to Vercel automatically.

To test two clients side by side on one machine, open `http://localhost:5199/duo.html`.
