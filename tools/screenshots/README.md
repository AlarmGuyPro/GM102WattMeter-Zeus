# Screenshots

`shots.mjs` regenerates `docs/screenshots/*.png` from the local preview: the
real panel, drawn against a pretend backend, with stand-in values for the Zeus
theme tokens. They show the panel's states and sizes; they are not pictures
of the panel inside Zeus.

```sh
cd ui && npm ci && npm run preview && cd ..
npm install --no-save playwright && npx playwright install chromium   # once
node tools/screenshots/shots.mjs
```

Not part of the plugin package.
