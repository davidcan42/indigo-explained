# Indigo, explained

An interactive explainer of how HP Indigo digital presses work (liquid electrophotography),
built with the [Inkworks](https://github.com/Moh4696/inkworks-skill) kit: three.js drawings in an
engineering-drawing style, every motion driven by one angle so you can pause, step and scrub.

| Page | What it shows |
| --- | --- |
| `index.html` | The long-form explainer: the six-step LEP cycle, a component catalogue, ElectroInk, multi-shot / one-shot / EPM, LEPx, current lineup, history and numbered sources |
| `learn.html` | The hands-on tour: 10 steps, one line of text and one thing to click or drag per step (charge the plate, draw with the laser, ink it, heat the blanket, pull the paper, ElectroInk vs toner, colour modes, LEPx, your print). `#1` to `#10` open a step. Code in `js/learn/` and `css/learn.css`; it reuses `kit.js` and the mechanism models unchanged. Linked from the explainer header ("Hands-on tour") and back again ("Explainer") |
| `figure.html?m=press` | Fig. 01: sheetfed LEP engine, multi-shot CMYK: plate, charge roller, laser head, 7 BIDs, erase bar, heated blanket, impression drum with gripper, feeder, stacker |
| `figure.html?m=bid` | Fig. 02: Binary Ink Developer close-up with measured voltages |
| `figure.html?m=lepx` | Fig. 03: HP Indigo V12 LEPx: six engines on one blanket belt, label web |

Add `&layout=figure` for the clean card layout.

Each card in the component catalogue opens with a live close-up of that part. One hidden WebGL
renderer (`js/parts.js`) holds the Fig. 01 model and draws only the cards on screen, each with its own
camera and speed. The camera spots live in `spots` in `js/mechanisms/press.js`. The same keys open
the full figure on that part: `figure.html?m=press&part=laser` (also `pip`, `charge`, `bids`, `erase`,
`itm`, `impression`, `clean`, `feeder`, `delivery`). The ink supply and the perfector are not in the
3D model, so their cards use animated SVG diagrams, labelled as such.

## Run

```
node tools/serve.mjs 9081      # then open http://localhost:9081/
```

Static files only, no build step (three.js is vendored in `vendor/`). Fonts load from Google Fonts.

## Checks

```
NODE_PATH=<folder with playwright>/node_modules node tools/smoke.mjs http://localhost:9081/
NODE_PATH=... node tools/shoot.mjs --url "http://localhost:9081/figure.html?m=press" --out shots --sizes 1440x900,390x844
```

`smoke.mjs` clicks every control on all three figures, in both layouts, at 1440x900, 1280x720 and 390x844, and fails on any page error.
The tools use the installed Chrome (`PW_CHANNEL=chrome`).

## Accuracy notes

Voltages, temperatures, speeds and the order of operations come from HP's LEP/LEPx white paper, papers by HP Indigo
engineers (Lee, Gila & Tagansky 2011; Tagansky 2012; Chatow 2002; Tzori 2004), the HP Indigo 7000 User Guide and HP patents.
Full list in the Sources section of `index.html`. Drum sizes are derived from published frame lengths; the BID close-up
exaggerates gaps and layer thickness; LEPx spacing and web path are drawn for clarity.

`js/kit.js`, `js/sheet.js`, `css/sheet.css` and `vendor/` come from the Inkworks kit (MIT). Changes to the kit: a "back to the
explainer" link (`meta.home`) in both layouts.
