# Formify Wardrobe Configurator

Parametric wardrobe configurator built with Next.js and Three.js, with a procedural wood material that is also reproduced in Unity.

**Live demo: [formify-wardrobe.vercel.app](https://formify-wardrobe.vercel.app)**, hosted on Vercel, with saved designs in a Turso database.

> **Status: work in progress.** The sections on performance and trade-offs are written as those parts land.

## What works today

- **Parametric wardrobe.** Overall size in millimetres, columns with their own width, shelves, drawers, doors, hanging rail and base. A layout engine turns the configuration into real boards and hardware.
- **Workshop checks.** Rules such as the maximum shelf span raise alerts with a one-click fix instead of silently changing the design.
- **Procedural veneer.** A PBR wood shader (colour, roughness and normal) with seven presets, applied per face along the grain of each part, with edge banding on the edges.
- **Dimensions in the 3D view.** Dimension lines with arrowheads on the exact extremities they measure, in mm or cm, plus on-demand dimensions the user opens with a click. Lines switch between a navy blue and white with the background behind them, with filled arrowheads in a lighter blue and an outline only where that background varies too much for either ink.
- **Column selection.** Clicking a column in the 3D view or in the list selects it: the scene outlines it and the panel opens its editor, with that column's alerts and clear heights. Hovering a column on either side highlights it on the other.
- **Price and cut list.** The Price tab lists every board cut to size, with its material and price, plus the edge banding, the hardware and the sheets of board to buy. The total stays pinned under the panel and follows every change. The server prices saved designs with the same function, so the saved designs list shows a price, and `GET /api/configurations/:id/quote` returns the full quote. See [How the price is calculated](#how-the-price-is-calculated).
- **Panel tabs.** Edit, Price, Alerts and Designs, with the design's name and Save above them. Selecting a column anywhere (the 3D view, the list or an alert) opens it in the Edit tab.
- **Save, open and share.** Designs are stored in SQLite through Next.js API routes. A saved design gets a link (`/?id=…`) that reopens it, and the panel lists every saved design with its size and price.
- **The same wood in Unity.** The shader is ported to a hand-written URP shader and measured against the original: the two engines' base colour, roughness and normal differ by at most 1/255. See [The wood material in Unity](#the-wood-material-in-unity).

Still to come: a 2D front view of the design and performance figures.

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

- `web/lib/domain` holds the wardrobe model as pure, unit-tested functions: the configuration schema (Zod), sizing, the layout engine, the workshop alerts, the dimension rules, the ray test that picks a column and the price with its cut list. Nothing in it imports React or Three.js, so the server validates and prices a design with the exact code the client edits it with.
- `web/lib/state` is one Zustand store per page and the single source of truth. Every change goes through an action that recomputes the layout, the alerts and the price. Saving and opening are actions too: the store knows the design's name, whether it has unsaved changes, and the list of saved designs. The API client is injected, so the store is tested without a network.
- `web/lib/three` is an imperative viewer that subscribes to the store. React never re-renders the canvas, and opening a saved design reaches it the same way a slider does: the store replaces the configuration and the viewer rebuilds. A click on the canvas travels the other way without a shortcut: the viewer turns the pointer into a ray in wardrobe millimetres, a domain function tests it against the same boards the layout engine produced, and the viewer only calls a store action. The outline it draws afterwards comes from its subscription, exactly as when the selection is made in the list.
- `web/lib/server` is the back end: a repository with the SQL, and request handlers that take a standard `Request` and return a standard `Response`. The files under `web/app/api` only forward to them, which keeps the HTTP behaviour testable against an in-memory database.
- The page itself is a server component. For the first paint it reads the repository directly, so a shared link opens on the right wardrobe without a loading step. Everything the user does after that goes through the API routes.

## How the price is calculated

`web/lib/domain/pricing.ts` turns the same layout the 3D view draws into a quote, so every board on screen is a line of the cut list and nothing is priced that is not drawn.

- **Boards.** Identical parts are grouped into one line, with the length measured along the grain. A line costs its area at the material's price per m², divided by the 85% of a 2440 × 1220 mm sheet that ends up in parts. The back panel and the drawer bottoms are 8 mm HDF at a fixed price. The sheet count per material is shown for buying, but the price follows the area.
- **Edge banding.** On the front edge of the carcass parts and shelves, and all round the doors and drawer fronts, priced per metre.
- **Hardware.** Hinges, drawer runners, handles or knobs, hanging rails (per metre) and legs, counted from the hardware the layout places.
- **Labour and margin.** One markup on the materials, +80%.

Money is kept in whole cents, each line is rounded once, and every subtotal is the sum of the lines shown, so the list always adds up to the total. Prices are in euros, without VAT, and illustrative: the per-m² prices live in the material catalog, the rest in one `DEFAULT_PRICE_LIST` a workshop would replace with its own. The saved designs list is priced at today's prices, not frozen at the time of saving.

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

The session-by-session log and the table of decisions I reviewed are in [`docs/AI_LOG.md`](docs/AI_LOG.md).
