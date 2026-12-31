# harisrizvi.com

Rebuild app.js after editing src/:
npm i three@0.188.0 esbuild
npx esbuild src/main.js --bundle --minify --format=iife --target=es2020 --outfile=app.js --legal-comments=eof

Project pictures in index.html:
- `src` is the normal picture, `data-big` a 2000px one for large or sharp screens.
- `data-reel="path count width height"` is a banner made of numbered pictures that plays as you scroll.
- `data-clip="file width height"` is a looping clip that plays while its screen is in view.

Contact form: the correct address is https://formspree.io/f/xrewqdpr (the `action` of `#form` in index.html).
Do not put back an older one. An old upload once did, and messages failed with "Form not found".
