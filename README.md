# harisrizvi.com

Rebuild app.js after editing src/:
npm i three@0.188.0 esbuild
npx esbuild src/main.js --bundle --minify --format=iife --target=es2020 --outfile=app.js --legal-comments=eof

Project pictures in index.html:
- `src` is the normal picture, `data-big` a 2000px one for large or sharp screens.
- `data-reel="path count width height"` is a banner made of numbered pictures that plays as you scroll.
- `data-clip="file width height"` is a looping clip that plays while its screen is in view.
