# Formify Wardrobe Configurator

Parametric wardrobe configurator built with Next.js and Three.js, with a procedural wood material that is also reproduced in Unity.

**Live demo: [formify-wardrobe.vercel.app](https://formify-wardrobe.vercel.app)**, hosted on Vercel, with saved designs in a Turso database.

![Picking a column in the 3D view, adding a shelf, changing the width and the materials, and hiding the doors](docs/images/demo.gif)

## What works today

- **Parametric wardrobe.** Overall size in millimetres, columns with their own width, shelves, drawers, doors, hanging rail and base. A layout engine turns the configuration into real boards and hardware.
- **Workshop checks.** Rules such as the maximum shelf span raise alerts with a one-click fix instead of silently changing the design.
- **Procedural veneer.** A PBR wood shader (colour, roughness and normal) with seven presets, applied per face along the grain of each part, with edge banding on the edges.
- **Dimensions in the 3D view.** Dimension lines with arrowheads on the exact extremities they measure, in mm or cm, plus on-demand dimensions the user opens with a click. Lines switch between a navy blue and white with the background behind them, with filled arrowheads in a lighter blue and an outline only where that background varies too much for either ink.
- **Front view.** A 2D drawing of the design in the Edit tab, built from the same layout as the 3D view, in mm or cm:
  - the carcass, shelves, drawer fronts, hanging rail, handles and legs;
  - the doors drawn dashed, so the interior stays readable, with two lines that meet on the hinge side, as on a workshop drawing;
  - the overall size, each column's clear width and the height of every opening, with the width of a column that has alerts in amber.
- **Column selection.** Clicking a column in the 3D view, in the front view or in the list selects it: the scene outlines it in orange, a colour the dimensions do not use, and the panel opens its editor, with that column's alerts and clear heights. Hovering a column in any of them highlights it in the others. The columns in the front view also work with the keyboard.
- **Price and cut list.** The Price tab lists every board cut to size, with its material and price, plus the edge banding, the hardware and the sheets of board to buy. The total stays pinned under the panel and follows every change. The server prices saved designs with the same function, so the saved designs list shows a price, and `GET /api/configurations/:id/quote` returns the full quote. See [How the price is calculated](#how-the-price-is-calculated).
- **Panel tabs.** Edit, Price, Alerts and Designs, with the design's name and Save above them. Selecting a column anywhere (the 3D view, the front view, the list or an alert) opens it in the Edit tab.
- **Phones and tablets.** Below 1024 px wide the 3D view takes the top 60% of the screen and the panel scrolls below it, and a phone held sideways puts them side by side. On every screen size:
  - the camera frames the wardrobe below the view toolbar, so the toolbar never covers it;
  - on touch screens, sliders get a taller touch area and text fields use 16 px text, so iOS Safari does not zoom in when one is tapped.

  Checked in headless Chrome with touch emulation at 360 × 780, 412 × 915, 915 × 412 and 768 × 1024. On my Android phone the 3D view first looked too small, which led to the 60% split (row 27 of my feedback log).
- **Save, open and share.** Designs are stored in SQLite through Next.js API routes. A saved design gets a link (`/?id=…`) that reopens it, and the panel lists every saved design with its size and price.
- **Measured performance.** A stats panel (`?stats` on the URL) and a benchmark that runs in headless Chrome. Three fixes cut the GPU time of a frame by 3 to 5 times and the time the page is frozen on a first visit by half. See [Performance](#performance).
- **The same wood in Unity.** The shader is ported to a hand-written URP shader and measured against the original: the two engines' base colour, roughness and normal differ by at most 1/255. See [The wood material in Unity](#the-wood-material-in-unity).


## Repository layout

```
web/      Next.js app (React UI, Three.js viewer, API routes, SQLite)
unity/    Unity 6.3 (URP) project with the ported procedural wood material
tools/    The capture page and script that compare the two engines' output
docs/     The Unity port notes, images and the AI usage log
```

Material presets live in `web/data/wood-presets.json` and are the single source for both engines.

## Running the web app

```bash
cd web
npm install
npm run dev      # http://localhost:3000
npm test         # unit tests
```

Requires Node.js 22.12 or newer.

Saved designs go to `web/local.db`, a SQLite file created on the first request. To use a hosted libSQL database instead (Turso), set `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`; the code is the same. The live demo runs this way: a Vercel project with `web` as its root directory and those two variables, and a Turso database in AWS US East, next to Vercel's default region for functions.

## The wood material in Unity

![The same wardrobe rendered by the web app and by Unity](docs/images/unity-port-oak.jpg)

Open `unity/FormifyWood` with Unity **6000.3.19f1** (Unity 6.3 LTS) and the scene `Assets/Scenes/WoodShowcase.unity`. Selecting **Wardrobe** shows an inspector that switches the preset of the carcass and of the fronts.

- **The shader** (`Assets/Formify/Shaders`) is a line-by-line HLSL port of the web's GLSL inside a hand-written URP shader, with the same parameters as material properties.
- **The presets** are imported from `web/data/wood-presets.json`, the file the web app reads.
- **The wardrobe** is not modelled in Unity. The web app's layout engine exports its boards and hardware (`npm run export:unity`, also from a saved design through the API), and Unity builds the meshes with the same UVs and per-board seeds.
- **The scene** copies the web viewer's camera, key light, environment and tone mapping, so the two renders can be compared.

Both engines were measured on the same machine. On a flat panel with no lighting, across five wood presets and 15.3 million pixels, the base colour differs by at most 1/255 in 133 pixels, and the roughness and normal are identical. The lit renders above differ by 0.6 to 1.3 levels out of 255 on average, across the seven presets.

[`docs/UNITY_PORT.md`](docs/UNITY_PORT.md) has what changed between GLSL and HLSL, the full comparison, what is identical and what is only approximated, and how to reproduce the numbers.

## How the data flows

```
            ┌───────────── state and rendering, in the browser ─────────────┐
React panels ──actions──▶ Zustand store ──▶ pure domain functions ──▶ derived state
                           ▲    │   ▲        (layout, alerts,              │
                           │    │   │         dimensions, price)           ▼
                           │    │   └──────── subscriptions ◀────── Three.js viewer
              initial      │    │
              props        │    └─ save / open / delete ──fetch──▶ /api/configurations
                           │                                              │
             server component (first paint, /?id=…)             Zod: the schema the
                           │                                     client also uses
                           ▼                                              ▼
                      repository (explicit SQL) ◀─────────────────────────┘
                           │
                           ▼
                    SQLite (libSQL)
```

- `web/lib/domain` holds the wardrobe model as pure, unit-tested functions: the configuration schema (Zod), sizing, the layout engine, the workshop alerts, the dimension rules, the front view, the ray test that picks a column and the price with its cut list. Nothing in it imports React or Three.js, so the server validates and prices a design with the exact code the client edits it with.
- `web/lib/state` is one Zustand store per page and the single source of truth. Every change goes through an action that recomputes the layout, the alerts and the price. Saving and opening are actions too: the store knows the design's name, whether it has unsaved changes, and the list of saved designs. The API client is injected, so the store is tested without a network.
- `web/lib/three` is an imperative viewer that subscribes to the store. React never re-renders the canvas, and opening a saved design reaches it the same way a slider does: the store replaces the configuration and the viewer rebuilds. A click on the canvas travels the other way without a shortcut: the viewer turns the pointer into a ray in wardrobe millimetres, a domain function tests it against the same boards the layout engine produced, and the viewer only calls a store action. The outline it draws afterwards comes from its subscription, exactly as when the selection is made in the list.
- The front view is a React component that draws SVG from a domain function over the store's layout, so it changes with the same action that rebuilds the 3D view and cannot disagree with it.
- `web/lib/server` is the back end: a repository with the SQL, and request handlers that take a standard `Request` and return a standard `Response`. The files under `web/app/api` only forward to them, which keeps the HTTP behaviour testable against an in-memory database.
- The page itself is a server component. For the first paint it reads the repository directly, so a shared link opens on the right wardrobe without a loading step. Everything the user does after that goes through the API routes.

## How the price is calculated

`web/lib/domain/pricing.ts` turns the same layout the 3D view draws into a quote, so every board on screen is a line of the cut list and nothing is priced that is not drawn.

- **Boards.** Identical parts are grouped into one line, with the length measured along the grain. A line costs its area at the material's price per m², divided by the 85% of a 2440 × 1220 mm sheet that ends up in parts. The back panel and the drawer bottoms are 8 mm HDF at a fixed price. The sheet count per material is shown for buying, but the price follows the area.
- **Edge banding.** On the front edge of the carcass parts and shelves, and all round the doors and drawer fronts, priced per metre.
- **Hardware.** Hinges, drawer runners, handles or knobs, hanging rails (per metre) and legs, counted from the hardware the layout places.
- **Labour and margin.** One markup on the materials, +80%.

Money is kept in whole cents, each line is rounded once, and every subtotal is the sum of the lines shown, so the list always adds up to the total. Prices are in euros, without VAT, and illustrative: the per-m² prices live in the material catalog, the rest in one `DEFAULT_PRICE_LIST` a workshop would replace with its own. The saved designs list is priced at today's prices, not frozen at the time of saving.

## Performance

I measured the viewer before optimising it, and kept a change only when the numbers showed it helped.

### How it is measured

- **`?stats` on the URL** (for example [formify-wardrobe.vercel.app/?stats](https://formify-wardrobe.vercel.app/?stats)) shows a panel over the 3D view. It starts closed when the view is small, as on a phone; tap **Stats** to open it. It shows:
  - CPU and GPU time per frame;
  - draw calls and triangles;
  - the renderer's geometries, textures and shader programs;
  - the canvas size;
  - the time to rebuild the wardrobe after a change;
  - how long the start took.

  GPU time comes from `EXT_disjoint_timer_query_webgl2`. Desktop Chrome and Edge offer it, but Safari and some Android browsers do not, including the one on my phone. The panel also says whether the browser compiles shaders in parallel (`KHR_parallel_shader_compile`).
- **Run benchmark** in that panel does two things and reports the mean and the 95th percentile of each:
  - it rebuilds the wardrobe 40 times;
  - it swings the camera 60° each way for 240 frames, after 60 warm-up frames.
- **`npm run bench`** runs that benchmark in headless Chrome through the DevTools protocol, with a fresh profile on each run. The shader cache starts empty, so every start is a first visit. Options:
  - `--device desktop|laptop|phone` sets the window size and pixel ratio;
  - `--runs` sets how many runs;
  - `--url` picks the build: a local `npm run build && npm start` by default, or the live demo with `--url https://formify-wardrobe.vercel.app/?stats`.

### Results

Setup: my desktop (NVIDIA GeForce RTX 5060), headless Chrome, median of 3 runs. "Before" is the current code with the three changes below undone.

GPU time per frame while the camera moves:

| Size (canvas in pixels) | Before | After | Draw calls |
|---|---|---|---|
| Desktop, 1600 × 900 at pixel ratio 1 (1220 × 900) | 11.5 ms | 3.8 ms | 37 → 21 |
| Laptop, 1440 × 900 at pixel ratio 2 (2120 × 1800) | 45.2 ms | 10.9 ms | 37 → 21 |
| Phone, 412 × 915 at pixel ratio 2.6, capped to 2 (824 × 1006) | 11.5 ms | 2.4 ms | 37 → 21 |

First visit, with an empty shader cache:

| Size | Longest main-thread task | Blocking time | Render of the first frame |
|---|---|---|---|
| Desktop | 807 → 566 ms | 1,426 → 682 ms | 716 → 14 ms |
| Laptop | 866 → 567 ms | 1,459 → 682 ms | 690 → 15 ms |
| Phone | 749 → 445 ms | 1,371 → 581 ms | 718 → 15 ms |

Blocking time is the part of each main-thread task over 50 ms, summed up to the first frame. While it lasts, the page does not answer clicks or typing.

Two things were already small and did not change: the CPU time per frame (about 0.7 ms) and a full rebuild of the wardrobe after a change (about 0.6 ms). The wood shader itself turned out to be cheap.

### On a real phone

I opened the live demo with `?stats` on my Android phone and pressed Run benchmark once. For comparison, the same build ran in headless Chrome on my desktop GPU with a window of the same size (median of 3 runs). Both canvases are 750 × 622 at pixel ratio 2.

| Measure | My phone | Desktop GPU, same canvas |
|---|---|---|
| CPU per frame while the camera moves | 1.5 ms (2.8 ms p95) | 0.7 ms (0.8 ms p95) |
| GPU per frame | not available in its browser | 1.7 ms |
| Rebuild after a change | 2.9 ms (8.9 ms p95) | 0.6 ms (1.4 ms p95) |
| First frame drawn, after navigation | 3.3 s | 2.7 s |
| Render of that first frame | 452 ms | 15 ms |

- **The main thread has room on the phone.**
  - A frame costs 1.5 ms of CPU, out of the 16.7 ms a frame lasts at 60 Hz.
  - A rebuild stays under 9 ms even in its slowest 5%.
  - The phone gives no GPU time, so whether it holds 60 frames per second was not measured.
- **The first frame is the weak point.**
  - On desktop Chrome the shaders compile in the background before the first frame, so that frame takes 15 ms.
  - On the phone it took 452 ms, so that work seems to land on the first frame instead.
  - The stats panel now says whether the browser compiles shaders in parallel, and that is the first thing to check on the phone.

### What changed

1. **The shadow map is drawn only when the wardrobe changes.**
   - The light moves with the wardrobe, not with the camera, so the shadows change only when the boards change or the doors are shown or hidden.
   - Three.js still redrew the 2048 × 2048 shadow map on every frame. That was most of the GPU time and 16 of the 37 draw calls.
   - The viewer now asks for a new shadow map after a rebuild and when the doors are toggled.
   - Screenshots after a width change with the doors hidden match a forced redraw pixel for pixel.
   - Measured on its own, in one session at desktop size: 7.3 → 1.4 ms per frame.
2. **No MSAA when the pixel ratio is 2 or more.**
   - At that density, an aliased step is half a CSS pixel.
   - Multisampling a 2120 × 1800 canvas tripled the GPU time of a frame: about 35 → 10 ms at laptop size, measured in one session.
   - Screenshots at pixel ratio 2 show clean board edges and dimension lines.
   - Screens at pixel ratio 1 keep MSAA.
3. **Shaders compile before the first frame, off the main thread.**
   - The first render used to compile every shader on the main thread (about 700 ms), and the lighting environment was prepared inside the viewer's constructor.
   - The viewer now compiles them with `renderer.compileAsync`, which uses `KHR_parallel_shader_compile`. That includes the shaders of the room that the lighting environment is captured from.
   - The first frame is drawn when they are ready, and the panel can be used meanwhile.

### Limits of these numbers

- **One machine.** On it, GPU times for the same build varied up to 3 times between browser sessions, most likely from the GPU's clock states and other programs using it. So the before and after runs were taken back to back, and each change was also measured on its own against the previous build in one session.
- **The phone rows in the first tables are not a real phone.** They use a phone's screen size and pixel ratio on the desktop GPU. The real phone is one run on one Android phone, so it shows the order of magnitude, not a typical phone. To test another phone, open the demo with `?stats` and press Run benchmark.
- **The remaining long task**, about 0.5 s, is mostly the creation of the WebGL context in a browser that has not used the GPU yet. A blank page that only creates a WebGL context took over a second in a fresh headless Chrome, so the app cannot do much about it.
- **The wardrobe appears at about the same moment as before**, 2.7 to 2.9 s after navigation in a cold browser, because the shaders take as long to compile. The difference is that the page stays responsive in the meantime.
- **If the doors are animated later,** the shadow map must be redrawn on every frame of the animation.

## API

| Method | Route | Success | Errors |
|---|---|---|---|
| `GET` | `/api/materials` | `200` the material catalog | |
| `GET` | `/api/configurations` | `200` saved designs, newest first, with their size and price | |
| `POST` | `/api/configurations` | `201` the saved design, plus a `Location` header | `400`, `413` |
| `GET` | `/api/configurations/:id` | `200` the saved design | `404` |
| `PUT` | `/api/configurations/:id` | `200` the updated design | `400`, `404`, `413` |
| `DELETE` | `/api/configurations/:id` | `204` | `404` |
| `GET` | `/api/configurations/:id/quote` | `200` the cut list, hardware and price of the saved design | `404` |

`POST` and `PUT` take `{ "name": string, "config": WardrobeConfig }`. The body is validated with the same Zod schema the editor uses, unknown fields are rejected, and the materials must exist in the catalog. Errors share one shape, with a path for each problem:

```json
{
  "error": {
    "code": "validation_failed",
    "message": "The configuration is not valid",
    "issues": [{ "path": "config.columns.0.width", "message": "Too small: expected number to be >=150" }]
  }
}
```

The codes are `invalid_json`, `validation_failed`, `unknown_material`, `payload_too_large`, `not_found` and `internal_error`. There is no authentication: anyone who can open the app can save, open and delete any design.

## Trade-offs and what I'd do next

### Trade-offs

- **GLSL instead of TSL.**
  - Why: the wood is GLSL injected into Three.js's physical material, because GLSL ports to Unity's HLSL almost line by line (see [the port notes](docs/UNITY_PORT.md)).
  - Cost: the shader depends on Three.js's shader chunks and does not run on the WebGPU renderer.
- **A plain Three.js viewer instead of React Three Fiber.**
  - Why: the viewer subscribes to the store and applies each change itself, so React never re-renders for a frame and data only flows one way.
  - Cost: the viewer is imperative code, and every new object needs its update and its disposal written by hand.
- **A procedural wood with no textures.**
  - Why: there is nothing to download, the pattern is the same in both engines, and it fits any board at any size.
  - Cost: it looks like a good veneer rather than a photograph.
  - I kept it that way on purpose. The extra realism that is missing would come from contact shading in the inner corners and rounded board edges, not from photo textures.
- **The 3D view waits for its shaders.**
  - Why: on a first visit the 3D view stays empty for about 2 s while the panel already works, instead of the whole page freezing for 0.7 s.
- **Designs are stored as one JSON document with a schema version,** in a single table.
  - Why: opening a design is one read, and the server checks it with the same Zod schema the editor uses.
  - Cost: questions about the contents of designs (all designs in walnut, for example) need SQL's JSON functions, and a second schema version will need a migration written for it.
- **No accounts.**
  - Why: it keeps the demo to the assignment.
  - Cost: anyone can open or delete any design. A real product would put designs behind accounts and check ownership on every route.
- **Illustrative prices.**
  - The quote is built the way a workshop would build it: cut list, edge banding, hardware, sheets and markup.
  - Every price in it is an assumption, and a workshop would replace them through one price list.
  - Saved designs are priced at today's prices.
- **One store recomputes everything on each change.**
  - Why: every action rebuilds the layout, the alerts and the price from the configuration, which keeps them from disagreeing.
  - Cost: at this size a rebuild takes 0.6 ms on a desktop and 2.9 ms on my phone. A much larger model would need to rebuild only what changed.

### What I'd do next

1. **Make the first frame cheap on phones.** On my phone it took 452 ms, against 15 ms on a desktop. The stats panel now says whether the browser compiles shaders in parallel, and that is where I'd start.
2. **Test on an iPhone.** The layout and the 16 px fields that stop Safari's zoom were only checked with Chrome's emulation.
3. **Accounts and ownership** for saved designs.
4. **Undo and redo.** The configuration is one serialisable object, so keeping a history of it is simple.
5. **End-to-end tests** of save, open, share and delete in a real browser. Today the domain, the store and the API handlers have unit tests, and the interface was checked by hand and with scripted screenshots.
6. **Sliding and animated doors.** Animating them also means redrawing the shadow map while they move.
7. **Thumbnails** in the saved designs list, and a **material preview** sphere like the one in Formify's Design Studio.
8. **Contact shading and rounded edges,** for the realism the material leaves out.

## AI usage

> [!IMPORTANT]
> I built this project with Claude Code (Claude Opus) as a coding assistant, and **the AI wrote the code**. My part was to direct it: I brought the references, set the scope and the quality bar, planned the work together with the AI, reviewed each architecture decision against the goal of the assignment, and tested the running app and sent feedback until it looked and behaved the way I wanted.

Planning was shared. The AI drafted a production plan from the assignment, and I reviewed it, approved the architecture before any code was written, and later redirected it when the first result fell short of what I wanted.

### My feedback log

Each row is feedback I gave after reviewing the plan or testing the app, and what changed because of it.

| # | Date | My feedback | What changed |
|---|---|---|---|
| 1 | 2026-12-05 | Brought the job post and a Formify product video as references and asked for a production plan before any code. | Plan with architecture options, schedule and risks. I approved the architecture: a plain Three.js viewer subscribed to a store, one schema shared by client and API, SQLite, Unity 6.3 URP. |
| 2 | 2026-12-07 | **The first version was too shallow.** I sent a screenshot of Formify's module editor and two more product videos, and asked for that level: columns with their own width and real dimensions in millimetres. | The domain model was reworked: per-column widths, a layout engine that outputs real boards and hardware, dimensions in the 3D view, mm and cm. |
| 3 | 2026-12-07 | Asked the AI to check whether it had really analysed the reference video well. | The AI admitted the first pass was shallow and revised the plan. The revision added the workshop checks with alerts. |
| 4 | 2026-12-07 | **The wood has to be PBR in both engines, and the grain has to follow how a carpenter cuts each part.** | UVs are generated in metres with U along the grain of each part: vertical on sides, dividers and doors, horizontal on shelves, top, bottom and drawer fronts. |
| 5 | 2026-12-07 | Chose a veneered board (pattern per face, edge banding on the edges) over solid wood, out of the two options the AI presented. | The shader maps the pattern per face and bands the edges along their length. |
| 6 | 2026-12-07 | **A loose label does not show what it measures.** I sent an annotated screenshot asking for arrows that point at the extremities. | Dimension lines with arrowheads, and witness lines on the overall dimensions. Each number is computed from the same two points the arrows touch. |
| 7 | 2026-12-07 | Interior dimensions should not show through a closed door, and the door itself deserves a dimension. | Compartment heights are hidden while the door is visible, and the door height is shown instead. |
| 8 | 2026-12-07 | **The green dimension lines were unreadable on wood.** I asked to test a darker green. | Dark green lines over a white casing, checked on oak, walnut and graphite. Labels were restyled to match. |
| 9 | 2026-12-07 | **Designed the on-demand dimensions** with three annotated sketches: a dashed guide with a small clickable node (idle), the node grows on hover, and a click runs the line to both ends and reveals the label. I also set the rule: only offer them where no visible dimension already gives that measure, so drawers and shelves do not repeat the column width. | A rule in the domain layer (`web/lib/domain/dimensions.ts`, unit-tested) decides which dimensions are fixed, which are on demand and which are redundant. The viewer draws and animates them. |
| 10 | 2026-12-07 | **Rejected the white outline the AI had added around the lines.** I asked for plain white lines, switching to black (lines and label text) when the fronts are white, such as white MDF, and for the dashed guide to lose its dark outline. On-demand dimensions must start closed. | Both outlines removed. Lines are plain white and turn black on white or very light materials. The colour is picked per surface the line is drawn over, so a white carcass with walnut doors also works. On-demand dimensions are closed on every load. |
| 11 | 2026-12-07 | **The contrast was still not good with white lines.** I asked for black instead and turned it into a general rule: always pick black or white from the predominant background colour, and use an outline only in extreme cases where the background swings between dark and light. | A unit-tested rule (`web/lib/domain/ink.ts`) picks black or white per surface from the predominant colour of the material behind the line, by contrast ratio, and adds an outline in the opposite ink only when the chosen ink would fall under 3:1 against part of that surface. Of the current presets only cherry needs it. Labels and the dashed guide follow the same switch. |
| 12 | 2026-12-07 | **Asked to test a dark brown in place of black.** I picked the colour myself by painting over a screenshot of the oak render. I also asked for the dashed guide to stay yellow, perhaps a slightly darker yellow, instead of the dark amber the AI had given it on light materials. | The dark ink is now that brown (`#693f1b`) for lines, arrowheads and label text, and the rule measures contrast against the real ink colours. With it, cherry takes the white ink and no current preset needs the outline. The dashed guide is yellow on every material: bright yellow on dark ones and a darker gold (`#b88a00`) on light ones. The AI compared five yellows over the rendered oak, ash and white fronts before choosing that gold, because a yellow only slightly darker than the bright one has almost the same luminance as the oak and disappears on it. |
| 13 | 2026-12-07 | **The brown has good contrast, but it can be mistaken for part of the furniture.** I asked for visual proposals of other colours, and for arrowheads in a slightly different intensity than the line, a little darker or a little lighter. | The AI drew two proposal boards over clean renders of the oak, ash and white lacquer fronts. The first shows six candidate colours next to the brown and the black, each with its contrast ratio and two label styles. The second shows the arrowheads the same as the line, darker, lighter, and a lighter filled variant the AI added on its own. I chose from them in row 14. |
| 14 | 2026-12-07 | **Picked the navy blue (option A) with the lighter, filled arrowheads** from the two boards. | The dark ink is now navy (`#17367d`) for lines and label text, and the arrowheads are filled triangles in a lighter blue (`#275bd3`), drawn as their own mesh over the lines. The ink rule picks the same ink for every preset as it did with the brown, and no preset needs the outline. While applying it the AI made three choices on its own, which I approved after testing the result: it enlarged the arrowheads and the on-demand handles, because a filled triangle covers less than the stroked "V" of the same size; it kept the arrowheads white on dark materials, filled like the blue ones, since white has no lighter tone; and it took the dimension overlay out of tone mapping, so the colours on screen are the ones I picked on the boards. Labels keep the green pill, with the navy as text. |
| 15 | 2026-12-07 | **Approved the navy dimensions and gave the go-ahead for the API and persistence.** I asked what the next step should be, and took the AI's recommendation to build save and load before the column selection the plan had next, because the API is what the assignment grades first. | The AI built the SQLite database, the repository, the API routes, the store actions and the Design panel (save, save as copy, open, delete, new, share link), with tests for the routes and for the store. The architecture choices it made on the way are listed in the AI log for my review. |
| 16 | 2026-12-07 | **Gave the go-ahead for the Unity port.** The AI proposed it as the next step, as the assignment's other required deliverable, and I agreed. | The AI ported the wood shader to a hand-written URP shader, built the wardrobe in Unity from a layout exported by the web app, and copied the web viewer's camera, light and environment into a scene. It then measured both engines against each other. That found and fixed four mistakes in its own first version, which had rendered paler than the web: the skybox exposure was being read in gamma space, URP's "Neutral" tone mapper is a different curve, the template had ambient occlusion on, and the built-in meshes used for the rail and the floor were the wrong size. It ran everything headless, so I still have to open the project in the Editor myself. Its choices are listed in the AI log for my review. |
| 17 | 2026-12-07 | **Opened the Unity project and hit a problem straight away:** a "URP Material upgrade" dialog over an empty, untitled scene. I asked whether we were really on URP. | We are (URP 17.3). The dialog was a version check: the project template's settings file said material version 9 and this URP expects 10, and the check only runs once the Editor has drawn a frame, which never happened in the AI's headless runs. No material needed upgrading. The AI set the version to 10 and added a small editor script that opens the showcase scene when the Editor starts on an empty one. This is exactly the part it had told me it had not verified. With the dialog dismissed, I opened the showcase scene and the wardrobe is there. |
| 18 | 2026-12-08 | **Told the AI to go on to the next step of the plan,** column selection in the 3D view with the column editor, and that it could open Unity if it needed to. | The AI made the columns selectable in the 3D view. A unit-tested function in the domain layer picks the column under the pointer from the layout's boards, the selection and the hovered column live in the store, and the scene draws an outline that the list and the 3D view both drive. The editor of the selected column opens in the panel and scrolls into view, and now shows that column's alerts and clear heights. While testing in the browser the AI found and fixed a bug of its own: moving the pointer straight from the 3D view onto the list cleared the highlight the list had just set. It also opened the Unity project once to close what was left unverified in row 17: with the record of the last open scene removed, as on a fresh clone, the Editor opened the showcase scene by itself and compiled without errors. It did not use the Unity MCP, because the bridge is not installed in this project. I still have to try the selection myself, and the choices the AI made are in the AI log for my review. |
| 19 | 2026-12-09 | **Told the AI to start the price and parts list,** and asked it to confirm that vercel.com and turso.tech are where I should create the accounts for the online demo. | It confirmed both: Vercel hosts the app and Turso hosts the database the deployed app saves to, and the database's URL and token go into the Vercel project's settings. Creating the accounts is mine to do. The AI then built the price as a unit-tested domain function fed by the same layout as the 3D view (cut list, edge banding, hardware, sheets and a labour and margin markup), used it on the server for the saved designs list and a new quote route, and split the panel into Edit / Price / Alerts / Designs tabs with the total pinned at the bottom. It tested the tabs in the browser at desktop and phone sizes and checked that the server's price matches the editor's to the cent. I still have to review the price myself, and the choices the AI made, including every price it assumed, are in the AI log for my review. |
| 20 | 2026-12-09 | **Created the GitHub repository and told the AI to commit and push, with the personal email my Git client uses as the author.** Then I created the Turso database and the Vercel project myself, asked the AI about each screen I was unsure of, and sent it the link of the live demo. | Before the first commit the AI checked what would go in (no dependencies, Unity `Library`, local database, env files or keys) and found that the machine's git configuration already picks my personal identity for GitHub remotes, so the commit is authored with it. On the deployment screens it told me to keep the database on Turso's standard libSQL engine rather than the newer TursoDB engine, because the app was only tested on libSQL; to give the two variables to both Production and Preview, so preview builds can save too; and to skip Vercel's Turso integration, which would have created a second database. It then tested the live demo through the API (list, save, read, quote, delete, and a 404 after the delete) and in Chrome (the 3D view, saving from the panel, reopening the design from its link, its price in the Designs tab, deleting it), with no console errors, and left the database empty. The choices it suggested are in the AI log for my review. |
| 21 | 2026-12-09 | **Asked whether the work so far was extra or what Formify expects, and chose performance as the next piece,** after the AI pointed to the job post's request for proof, with numbers, of making something slow fast. | The AI measured first. It added the `?stats` panel and `npm run bench`, and found three slow parts: the shadow map redrawn on every frame, MSAA at pixel ratio 2, and shaders compiled on the main thread at the first frame. It fixed them, measured a build without the fixes against the new one at desktop, laptop and phone sizes (GPU time per frame 3 to 5 times lower, frozen time on a first visit halved), and checked with screenshots that the shadows still follow every change and the edges stay clean. The numbers and their limits are in [Performance](#performance), and the choices it made are in the AI log for my review. |
| 22 | 2026-12-09 | **Asked what was left besides the phone test, and chose the 2D front view as the next piece.** | The AI listed what was left (my reviews, the front view, the phone fixes, the end of the README and sending it) and built the front view: a domain function, with unit tests, that turns the layout into a workshop drawing, and an SVG card in the Edit tab. Clicking, hovering and the keyboard select or highlight a column in the drawing, the list and the 3D view alike. It tested it in the browser at desktop and phone sizes, with a column made too wide (its width turned amber), in cm, and with a tall single column on legs with knobs, which it saved for the test and deleted afterwards. The choices it made are in the AI log for my review. |
| 23 | 2026-12-09 | **Chose the phone fixes as the next piece,** once the front view was live. | The AI captured every tab at four phone and tablet sizes and measured what overflowed or wrapped:
| 24 | 2026-12-10 | **The green line around the selected column was confused with the dimensions,** which are green too. I asked for an orange line to test. | The AI made the selection orange (`#f97316`) in the 3D view, and in the front view so that the two views match. The column list in the panel stays green, like the rest of the interface. It checked the orange outline next to the green labels and blue dimension lines on oak, cherry, walnut and white lacquer. It stands out on all four, least on cherry, which is an orange wood itself. The orange is being tested. |
| 25 | 2026-12-10 | **Asked whether Formify would expect a PBR material for more realism,** then decided to keep the wood as it is. **Reviewed every decision in the AI log and approved them all.** | The AI explained that the wood already is PBR, a `MeshPhysicalMaterial` with procedural colour, roughness, normal and clearcoat. It said photo textures would break the assignment's procedural requirement and the parity with Unity. It offered contact shading and rounded edges, which I declined. It then marked every decision in the AI log as approved on that date. |
| 26 | 2026-12-10 | **Tested the live demo on my phone with `?stats`, ran the benchmark and sent the screenshots,** and told the AI to write the trade-offs section and record the GIF. | The AI added my phone's numbers to [Performance](#performance) next to my desktop GPU at the same canvas size, and corrected the README's claim that most Android phones give GPU time, since mine does not. It explained the one weak point, a first frame of 452 ms. My screenshots showed the stats panel cut off at the right edge, so it made the panel wrap on narrow screens and added a line that says whether the browser compiles shaders in parallel, to find out why on the phone. It wrote [Trade-offs and what I'd do next](#trade-offs-and-what-id-do-next), removed the work-in-progress banner, and recorded the GIF at the top from the live demo, with the mouse driven by a script. |
| 27 | 2026-12-11 | **On my phone the wardrobe was hard to see.** The 3D view took less than half the screen, and with `?stats` the panel covered the wardrobe. | The AI reproduced both on the live demo at my phone's size. The 3D view now takes 60% of the screen on a phone held upright instead of 45%, so the wardrobe is about 40% larger, and the panel scrolls in the rest. The stats panel starts closed on small views behind a **Stats** button, never covers the view toolbar, and the dimension labels no longer draw on top of it. It checked at 360 × 640, 375 × 691, 915 × 412 and 1280 × 720, tapped a column in the 3D view to confirm it still selects the right one, and ran typecheck, lint, the tests and the build. |
| 28 | 2026-12-16 | **Reviewed and approved the last 6 decisions in the AI log,** from the phone results to the phone layout. | The AI marked them approved, so no decision is pending. |
<ul><li>A phone held sideways left the panel about 60 px to scroll in. Now the 3D view and the panel sit side by side.</li><li>The New button fell onto a line of its own. Save now sits beside the name.</li><li>The last material swatch also fell onto a line of its own.</li><li>On a phone held upright the toolbar covered the top of the wardrobe. The camera now frames it below the toolbar.</li></ul>It also gave the panel more of the height on phones held upright, made sliders easier to touch, and stopped iOS Safari from zooming in on text fields. It checked by tapping each column in the 3D view at three sizes and with typecheck, lint, the tests and the build. The choices it made are in the AI log for my review. |

The session-by-session log and the table of decisions I reviewed are in [`docs/AI_LOG.md`](docs/AI_LOG.md).
