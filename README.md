# harisrizvi.com

Rebuild app.js after editing src/:
npm i three@0.188.0 esbuild
npx esbuild src/main.js --bundle --minify --format=iife --target=es2020 --outfile=app.js --legal-comments=eof
