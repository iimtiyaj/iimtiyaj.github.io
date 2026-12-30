set -e
python3 integrate.py
npx esbuild src/main.js --bundle --minify --format=iife --outfile=out/fighter3d/fighter3d.js --log-level=warning --legal-comments=inline "--banner:js=/*! Apex Duel. Bundles three.js (MIT, (c) three.js authors). Characters and animations: Quaternius (CC0). See CREDITS.md */"
ls -l out/games.html out/fighter3d/fighter3d.js | awk '{print $5,$9}'
