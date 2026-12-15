# Surf Stack

A small surf-themed falling-block puzzle game built with plain HTML, CSS and JavaScript — no build step, no dependencies.

Built as a demo of using Claude Code (and Codex) to design, code, publish and launch a project on GitHub.

## Play

**https://zijun-collab.github.io/block-drop/**

Or open `index.html` in a browser.

## The pieces

| Shape | Looks like |
| --- | --- |
| Straight | Surfboard |
| T | Palm tree with coconuts |
| L / J | Leaning palm trees |
| S / Z | Breaking waves |
| Square | Sandcastle |

Pieces are drawn in code on the canvas (no image files). Each square remembers which part of its object it is, so whole pieces read as one surfboard or palm tree, and leftover squares after a line clear still look right.

## Controls

| Key | Action |
| --- | --- |
| ← / → | Move |
| ↑ or X | Rotate |
| ↓ | Soft drop |
| Space | Hard drop |
| P / Esc | Pause |
| Enter | Start |
| M | Mute / unmute |
| O | Ocean background sound on / off |

On phones, on-screen buttons appear below the board.

## Features

- 10×20 board, seven piece shapes with a 7-bag randomizer
- Ghost piece, next-piece preview, simple wall kicks
- Wave-foam sweep animation when rows clear
- Synthesized sound effects (Web Audio API, no audio files): wooden tick, swish, sand thud, wave crash, ukulele-style level-up, wipeout splash
- Optional ambient ocean sound; mute and ocean settings are remembered
- Score, lines, levels (speed increases every 10 lines), best score saved locally

## Files

- `index.html` — page layout
- `style.css` — beach styling
- `game.js` — game logic and rendering
- `audio.js` — sound engine

Add `#debug` to the URL to expose a `window.surfStack` testing hook in the console.
