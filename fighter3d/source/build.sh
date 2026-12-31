#!/bin/sh
# Rebuild the game bundle. Run from this folder after `npm install`.
set -e
npx esbuild main.js --bundle --minify --format=iife --outfile=../fighter3d.js --log-level=warning \
  "--banner:js=/*! Apex Duel. Bundles three.js (MIT, (c) three.js authors). Human base mesh and morphs: MakeHuman/MPFB (CC0). Animations: Quaternius (CC0). See CREDITS.md */"
