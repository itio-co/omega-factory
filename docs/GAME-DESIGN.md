# Omega Factory: game design

Status: living document, written 2026-12-13 from the decisions agreed with Sanguansak Petchmeesri up to that date. Nothing here is invented: each rule comes from a recorded decision (see the [Decisions log](#decisions-log)). Where a point is not decided, it is listed under [Open questions](#open-questions).

## How to read the status tags

- **Shipped**: on `main` today (the original "First Light" game, described in [the README](../README.md) and [the backlog](BACKLOG.md)).
- **In review**: built in the draft PR stack [#13](https://github.com/itio-co/omega-factory/pull/13), [#14](https://github.com/itio-co/omega-factory/pull/14), [#15](https://github.com/itio-co/omega-factory/pull/15), [#17](https://github.com/itio-co/omega-factory/pull/17), [#18](https://github.com/itio-co/omega-factory/pull/18), [#19](https://github.com/itio-co/omega-factory/pull/19), [#20](https://github.com/itio-co/omega-factory/pull/20), [#21](https://github.com/itio-co/omega-factory/pull/21), behind the runtime flag `factory3d` (default off). Not on `main`, not merged.
- **Planned**: agreed in design, no code yet.

Related documents. Some of them live on the review stack and reach `main` when it merges ([#21](https://github.com/itio-co/omega-factory/pull/21) carries the glossary and the ADR):

- Terms: `docs/GLOSSARY.md` (on the review stack). This document uses those terms and does not repeat the definitions.
- [ADR 0001: runtime Information and statistical lots](adr/0001-runtime-information.md) (draft, on the review stack). It also holds the sections on electronics and device design, Place View and Floor Plan View, simulation export, line analysis, movers, Scenarios and the circuits starter.
- YAML schema: `src/lib/game/packs/SCHEMA.md` and `omega.schema.json` (on the review stack).
- Earlier docs on `main`: [Planes and scopes](SCOPES.md), [Cross-factory transport](TRANSPORT.md), [Wishes](WISHES.md), [Backlog](BACKLOG.md), and the [First Light design spec](superpowers/specs/2026-10-07-omega-factory-design.md).

## 1. Overview and pillars

Omega Factory is a game about managing **flow in every category**: materials, energy, information (money included), people. The player designs and runs systems of flows, from a floor plan up to the world map, and reads them at different scales of space and time.

The pillars:

1. **Flow is the model.** Components are objects, flows are typed arrows between them, and every zoom level is an aggregation of the same model. Physical and Logical views are two projections of one model.
2. **Logic is separate from Information.** The engine knows the truth for free. Anything an in-game actor knows must have travelled as a flow.
3. **Content is YAML.** Engine code holds generic rules only. Items, recipes, factories, scenarios and scenes are data.
4. **Statistics, not individual objects.** The game tracks counts and distributions. Single objects appear only as a drawing at deep zoom.
5. **Lightweight 3D, mobile first.** A readable diorama, not a physics simulator. Details open on demand.
6. **A simulator you start from a Scenario.** One entry, one Floor Plan, goals as quests.

The original game ("First Light": a node-graph factory with contracts, Logic Lab and quests) stays as it is when the flag is off. The new design below is the `factory3d` mode.

## 2. Core architecture

### 2.1 Logic and Information (the most important rule) — in review

- **Game Logic** is the rules and the engine: morphisms, conservation, flow, stock and time math, the validator, the bridge. It is omniscient, free and instant, and it is never a flow.
- **In-game Information** is a flow kind with a carrier, cost, latency, loss and stocks. In-world actors (ERP, WMS, MES, ledgers, the player's company) only know what reached them.
- Engine state is never typed as an Information flow. Information never calls or changes the engine; its effects are rules that the engine applies.
- Views are projections of engine ground truth. For now the player sees the truth. A "view through the IS" (what an actor's information system knows) is planned for slice 6.
- The runtime design (messages, meters, queues, actor knowledge, outages, money as a ledger) is in ADR 0001. It is a **planned** runtime; only the types exist today (`model/knowledge.ts`), with an import-boundary test.

### 2.2 Everything that is not Logic is YAML — in review

Items, phases, units, BOMs, recipes, node kinds, factories, Systems, regions, Void interfaces and prices, information systems, Scenarios and board layouts are content in YAML packs (versioned, `omega: 1`, validated with a schema, errors with file, line and column). A test fails when a pack content id appears as a literal in engine or UI code; the known leftovers are listed in that test. Geographic data stays JSON and is referenced from YAML.

Phase 1 uses YAML. **Phase 2** is Yai Lang (itio-co/yailang): the schema does not depend on the parser, loading goes through a `ModelFrontend` interface, and a Yai frontend must depend on the pinned release YaiLang Core 0.1.0, not a local checkout. A spike showed Core 0.1.0 is usable with gaps (rules are checked only at runtime; the wasm/FFI layer has bugs), so the plan is to keep YAML plus the TypeScript validator for now.

### 2.3 Flows — in review

- There are exactly **three root flow kinds**: Matter, Energy and Information. Money, orders, water, emissions and similar are YAML-declared subtypes. **Money is conserved Information** (a ledger: it cannot be copied).
- The three are **nested, not co-equal**: Matter always carries Energy and Information; Energy always carries Information; Information can exist alone. Valid bundles are I, E+I and M+E+I (forgetful functors M → E → I). Each channel keeps its own rules.
- Conservation: Matter conserves mass (minus declared by-products and waste) and is never copied. Energy adds and splits with losses. Information may be copied, except money.
- Information always needs a **carrier**. Below a threshold (default 1 MB/s) the carrier cost is about zero. Above it, flows must route through information infrastructure (data centers, fiber, subsea cables, towers) with bandwidth or storage, and that infrastructure draws Energy.
- Energy is modelled as fully as Matter: forms, sources, storage and transmission with losses, conversions with efficiency. A process's power demand is its Energy input; a shortfall throttles it (under 25% it stops).
- Every Matter item has a **phase** (solid-discrete, solid-bulk, liquid, gas). The phase sets its unit, the containers and transport modes it can use, and a phase change is a morphism that consumes or releases Energy.
- **Measurement and size**: quantities carry dimensioned units (mass to volume needs a density). Meters turn Matter or Energy into Information without changing the flow, with a tolerance. Custody-transfer points need a meter and the measured quantity drives money. Items have dimensions, mass or density and a packaging hierarchy (unit, case, pallet, container). Capacity is both mass and volume; whichever binds first applies.

### 2.4 The six structural categories — in review

The model behind the flows has six categories: **Space, Production, Transport, Market, Organization and Time**. Grouping is a containment hierarchy. Each zoom level is a quotient (aggregation) functor: it collapses groups and merges parallel flows with summed volume. Tests check the functor laws, volume conservation and that partitions cover every object once.

### 2.5 The decision layer — planned

Decisions are rules evaluated on an actor's knowledge, never on engine truth. Stale or lost information leads to wrong decisions (bullwhip effect, stockouts with stock on hand), and that is intended gameplay. See ADR 0001, section 4.

### 2.6 Systems — in review

A YAML **System** has a boundary, interfaces (ports), a scope of interest, a granularity, KPIs and a time horizon. Systems nest, and a nested System can collapse to a black box. **Views are projections (functors) of a System**, not of the whole model. The factory's inlet and outlet are the factory System's interface.

Everything outside a System boundary is the **Void**: both a source and a sink, through interfaces. Imports and exports can be priced, capped or free. Conservation is checked only inside the System. Items can be `opaque` (no BOM yet). A Void endpoint can later be replaced by an in-system producer or consumer, so play moves from trading with the Void to producing in-house.

**Inner and Outer** origin is not stored. Flows keep their real endpoints, and inner or outer is derived relative to the System being viewed (a flow can be inner to a country and outer to the factory that receives it). A YAML override exists. It drives provenance, import-dependency KPIs and colouring.

### 2.7 Node kinds — in review

Four fan-in and fan-out kinds:

| Node          | Rule                                                                        |
| ------------- | --------------------------------------------------------------------------- |
| **Assembler** | Different types become a new type through a BOM recipe.                     |
| **Merger**    | Same type; quantities add.                                                  |
| **Separator** | One input becomes a main product plus by-products or waste by fixed ratios. |
| **Splitter**  | Same type split by ratio or rule.                                           |

Per root: Matter conserves mass and cannot be copied; Energy splits and adds with a loss factor; Information can be copied; Money is Information under ledger rules (not copyable, conserved). The validator checks balance within 1% and that ratios sum to 1. A recipe has one primary output plus by-products, and one industry's by-product can be another's input, so cross-industry flows are first-class.

## 3. Statistics, not individual objects

Decided 2026-12-12: the game does not track individual items.

- **Lots and cohorts** carry an integer count (conserved exactly) plus attribute distributions. Merging pools counts and moments; splitting divides counts.
- **Flows** have stochastic rates (arrivals are Poisson; processing and lead times are distributions with YAML parameters).
- **Yield** is a binomial split. The defect part feeds by-products and waste, so mass still balances.
- **Measurements** are noisy samples of the lot distribution.
- **Default mode** is mean plus variance (deterministic, cheap, reproducible). **Monte Carlo** is an optional mode for risk questions such as the probability of a stockout, using N seeded runs.
- **Physical zoom** generates individual items from a seed (lot id plus time bucket), never stores them, and drops them when you zoom out.
- A YAML `traceable: true` flag promotes a type (for example serial-numbered devices) to individually tracked objects. This is the exception.

Status: the engine for lots, yield and variance is **planned** (ADR 0001, section 8). Today the circuits starter computes steady-state rates only, with no yield or variance.

## 4. Space and time

- **Space-Time (in review).** The flow rate (quantity per time) is the invariant across time scales. Stocks are integrals of inflow minus outflow, linked by Little's law (stock = rate × time in the system). Rates convert automatically (kg/s to t/month).
- **Time zooms like space.** In the Logical view time is discrete buckets (second, minute, hour, shift, day, month, year): quantities sum, rates average, stocks sample at the end of the period. In the Physical view time is a continuous scrubber. A process or System may declare a characteristic time scale. A view is addressed by space level × time level. The default level is day.
- **Zoom.** The Physical view zooms continuously (no snapping; detail and labels fade by altitude). The Logical view steps through the System hierarchy, collapsing and expanding clusters.
- **Movers are routes** (see section 6).

## 5. The World and the views

### 5.1 The view chain — in review (Place View and Floor Plan editors are planned)

**World → Place → Place View → Floor Plan View**

- The **World map** zooms World → region → area → **Place** and stops there. Place kinds (Factory, Port, Shop, Warehouse, Data center, and so on) are YAML. Selecting a Place with an inside opens its Place View.
- The **Place View** is the site plot: buildings, yards, docks, walkways and vehicle paths with capacity. The fence is the System boundary and gates are its interfaces. People and vehicles are statistical cohorts, drawn individually only at deep zoom. Path distances feed transport time and cost. Layouts are YAML. Today it is a placeholder; the editor and the site plot are **planned**.
- The **Floor Plan View** is a separate view: one level of one building, with rooms, zones, racks, lines, machines and indoor paths on a grid. Each module or section has its own grid plane. Things enter only through the inlet (the Unload Port) and leave only through the outlet (the Load Port).
- All views share the time bar, the flow-kind chips and the System picker.

### 5.2 World map views — in review (Logistics is planned)

Three views over one model: **Physical** (a globe with real geography, six semantic zoom levels, real road, rail, sea and air routes), **Logical** (a flow network graph) and **Logistics** (shipments in transit, fleets, capacity, schedules, lead times, congestion; **planned**, slice 5). The sea lanes are a hand-made graph that is tested never to cross land.

### 5.3 Tree View — in review

The Tree always shows only the objects inside the **current view's scope**: the Floor Plan shows its own stations, a Place View shows that Place, the World map shows the world, each intersected with the active Scope. It can be grouped by Place, stage, role (Produce, Distribute, Consume), transport mode, inner or outer, and Industry. A Component Tree per item gives a multi-level BOM explosion with a reverse where-used toggle that includes by-products.

### 5.4 Scope and the Outer node — in review

One shared **Scope** filters every view (map, routes, Flame, Yamazumi, Tree) by place, System subtree, product, flow type, tags and time window. Everything outside the scope collapses into **one Outer boundary node** with aggregate in and out rates per cargo, so totals stay consistent (the partition is exact and tested). Scopes are saved as YAML. Known gap: places, products, tags and the time window do not yet filter the three.js scenes (the System and flow chips do).

### 5.5 Flame Profiling — in review

Bars are the nested System hierarchy (world, place, building, line, station, task). Width is a share of a selectable **metric**: lead time (default), cost, energy, WIP, or station utilization. Metrics are YAML. The default is an aggregated flame graph; an optional flame chart mode puts real time on the x axis. It respects the Scope and the active Scenario's overrides.

### 5.6 Line analysis — partly planned

Adopted from Teruki Obara's LINESIM and LINECRAFT article (data and analysis only, not the 3D): a **Yamazumi chart** of element tasks against takt time in the Floor Plan View, station parameters (variability, buffers, defects, MTBF and MTTR), station states (working, blocked, starved, down), and outputs (throughput, WIP, utilization, worker load). The schema fields (`factory.takt`, `components[].tasks`) exist in review. Scenario **compare**, **parameter sweeps** and **CSV export** are **planned**. Changeovers are a future setup cost.

### 5.7 Reference ideas

A warehouse view (the WareTrack idea) is another view over the same model; clicking any object opens a live inspector; warehouse KPIs are what the in-game WMS knows, so they belong to the slice 6 "view through the IS".

## 6. Movers and routes — in review

- Transport (forklifts, trucks, AGVs, people, conveyor packets, ships, trains, planes) is drawn **as routes** by default. **Line thickness = rate; colour = utilization or congestion.** Direction is shown with arrows.
- A route is a **rate with aggregated units**. The in-transit stock on it is rate × transit time (Little's law), and unit counts are conserved across nodes and routes.
- A vehicle's position is **not stored**. `pos(t)` is computed on demand from the route, departure time, speed profile and seeded noise, when zoomed in or inspected. The engine knows the true position; in-game actors learn it only through tracking messages (with latency and loss).
- Individual movers appear only in the Physical view, at deep zoom and slow time (at most 5% of the route per frame, fading between 60% and 100% of that limit). Coarse time levels (shift, day, month, year) show routes and averages only.
- Known gaps: belt thickness does not yet follow the rate (congestion colour comes from station load), intersection bottleneck highlights and average numbers at coarse levels are missing.

## 7. Scenarios and Quests — in review

- **One entry.** The game starts on the **Scenario start page**. You pick a Scenario, press Start, and land on its Floor Plan. There is no other way in. A reload returns to the page unless the URL names a Scenario.
- **A Scenario is a start state plus optional goals.** The start state is a pack, a scope, optional parameter overrides (what-if), and an optional view and metric. The goals reuse the **Quest** schema and evaluator (id, title, description, objectives, reward). **Free play** is a Scenario with no goals.
- A **game Scenario uses exactly one Floor Plan** (one Place, one building, one level). The validator rejects anything else.
- **While a game Scenario is active, the World map and Place View are disabled**, so the player stays on its Floor Plan. Free play and non-game views keep them.
- **In-game chrome.** The Scenario shows as a chip with its name (choosing it, after a confirm, returns to the start page). Quests open from the chip row and show only the active Scenario's quests. The old floating scope bar is gone. The dock (Quests, Discover, Journal, Guide) is hidden in game Scenarios to give the map more room.
- **Views and what-ifs** (Scenarios that are not game Scenarios) are tools, not a start. They live in a separate "Views and what-ifs" section of the start page and in the in-game Views menu.
- Packs ship Scenarios; players can save their own (YAML in local storage).
- **Quest conditions** added for lines: a metric condition (throughput or station count, at least or at most a value, optionally held for a duration) and a bottleneck condition (the bottleneck is one of the named stations).

### 7.1 First starter Scenario: electronic circuits (Factorio-style)

Inspired by Factorio's early game (credit comment in the pack; generic names, no Factorio art or brand assets). One Place, one building, one level. Ore enters at the floor edge; circuits leave through the outlet.

| Recipe                     | Input                  | Output    | Time  |
| -------------------------- | ---------------------- | --------- | ----- |
| Cable                      | 1 copper plate         | 2 cable   | 0.5 s |
| Electronic circuit (green) | 1 iron plate + 3 cable | 1 circuit | 0.5 s |

- Capacity per station = count / cycle time × output per craft. A cable assembler makes 4 cable/s; a circuit assembler uses 6 cable/s and makes 2 circuits/s.
- The optimal ratio is **3 cable assemblers : 2 circuit assemblers**: 12 cable/s feeds 4 circuits/s = **240 circuits/min**.
- Supporting stations (furnaces at 3.2 s per plate: 13 iron and 20 copper; drills at 0.5 ore/s: 8 iron and 12 copper) are in the pack.
- Scenarios: `circuits-balanced` (240/min), `circuits-cable-starved` (2 cable assemblers, **160/min**, cable is the bottleneck at 150% load; the quest is to add the missing assembler) and `circuits-upgrade` (assemblers 1.5× faster; still 240/min because the furnaces now limit).

## 8. Build mode — in review

The player changes the Floor Plan with a drag-and-drop flow.

1. **Palette**: one icon per station type of the pack, with a count badge and "Reset my changes". It never covers the map.
2. **Drag** an icon onto the Floor Plan. A **translucent ghost** follows the pointer and **snaps to the grid**. It is **green** where it fits and **red** where it overlaps a station or leaves the floor planes, with the reason shown.
3. **Move and rotate** the ghost; rotation is in 90° steps.
4. **Accept** (disabled while red) writes the placement; **Reject** drops it. Nothing changes before Accept.
5. **Moving an existing station** uses the same flow: tap it in Build and it becomes a ghost; Reject puts it back.

A placed station counts as one more machine of its type (wired like it; belts re-route around footprints), so throughput, quests and Flame read one number. **Edits are Scenario state**: `counts` per station group (statistics), `moves`, `rots` and `added` stations (the only per-position data), saved per Scenario in local storage as `omega.edits`. Save is local only for now.

**Belts (2026-12-13).** The palette also has a **Belt** icon. The player drags from a station's output to another station's input; a translucent ghost belt routes along the grid around station footprints, green when valid and red when invalid with a reason (no matching item between the two stations, no path around stations or off the floor, a belt already there). Accept and Reject work as for stations. In Build, tapping a belt selects it: **Remove** takes it off, or the player drags an end to another station and Accepts. Belt edits are Scenario state too: drawn belts and removed belts, saved in the same local storage with the other edits; older saves load. A drawn belt for a link overrides the automatic routing of that link. **The flow follows the belts**: a station that needs an item but has no input belt for it gets none, so a removed belt starves everything downstream and the output drops. When a group's supply splits between several stations, it splits by the number of machines each station stands for.

**Flow rates (2026-12-13).** Every belt shows a compact label with the rate it actually carries (for example 720/min; per second or per hour when the time scale is seconds or hours, per minute otherwise). Belt thickness grows with the rate, and a belt that carries nothing looks idle. Tapping a belt outside Build opens its detail: item, actual rate, capacity and utilization. The ghost belt shows no rate; its bar shows only the valid or invalid state (and the reason when invalid), and the rate label appears only after the belt is built with Accept (owner, 2026-12-13). Rate labels take part in the same overlap hiding as station labels.

## 9. Game chrome and mobile — in review

- Mobile first: design for a phone about 390 px wide in portrait. Panels are bottom sheets, closed by default; the top bar is icon-only on small screens; no permanent paragraphs of text. Details open only on a tap (the ⓘ button or the object), and close on a tap outside.
- One column of opaque chrome, never overlapping: flow chips, model checks, the Scenario chip with Flame, Build and Views at the top; Flame, dock and time bar at the bottom. Only one bottom sheet is open at a time (Tree, a station sheet or Flame).
- The **time bar is one button** showing the current value (for example "day · 1×"). It opens a sub-menu with the time scales (second to year), the speed and Save, and closes on a choice or a tap outside.
- Performance targets: 60 fps on a Galaxy S24 Ultra, at least 45 fps on a Galaxy Tab S8; one shared Canvas; render on demand when idle; reduced motion respected.

## 10. 3D and visuals

- **Three.js with Threlte**, one shared Canvas. The look follows a "fivenines-style" scene (rounded blocks, sun and hemisphere light, tone mapping, pop-in, slow camera, DOM labels). It is **our own work, from ideas only**: no fivenines code, assets or name. The theme is named "Sky Lab".
- **The 3D UI is the real app, not a demo.** It is built in `src` behind `factory3d`: model in `src/lib/game/model`, packs in `src/lib/game/packs`, 3D UI in `src/lib/components/factory3d`, geo data in `public/geo`. The board and the globe are combined; the demo layout is the app's main page behind the flag.
- **No camera animation (2026-12-13).** Camera zoom, view rotation, reset view, focus on a station or place, fly-to on the World map, the intro moves and the switch between the physical and logical World views all snap instantly. Dragging and pinching still move the camera directly, but without damping or inertia, and there is no idle auto-rotation. Page changes between views do not fade. Animations of machines, stock and movers are unchanged.
- **No full 3D physics in the game.** No animated workers, articulated robots or real physics. Visuals stay lightweight; full 3D happens in external tools through an export.
- **Export-ready data (schema in review, exporter planned).** YAML can carry, per placed object: uid, semantic class, asset references (OpenUSD, glTF, URDF), pose in a stage frame with an explicit up axis, SI units, physics (mass, dimensions, collision, joints) and a logic binding. The primary target is OpenUSD for NVIDIA Omniverse / Isaac Sim (UsdPhysics, semantic labels); glTF, URDF and the Asset Administration Shell are optional. The exporter will be a later adapter that reads the validated model, never engine state. The asset URIs in the example `v8-line` pack are placeholders.

## 11. Information Systems and devices — planned

- **Information System design mode** (slice 6, after the Logistics View), modelled on the fivenines.fun idea: a data center node opens into an IS board (load balancer, servers, cache, database, queue, CDN) with request flows, latency, capacity and an availability-versus-cost goal, with failure injection. Components draw Energy. ERP, WMS and MES systems send control information to factories, so an outage degrades or stops production. Slice 2 added only the YAML and its validation.
- **Electronics factories**: an analog and digital electronics pack (slice 3): yield and binning as statistical Separators, test stations as meters, firmware flashing as embedding Information into Matter. A device's inside is a System (analog is continuous Information on an Energy carrier; digital is discrete and clocked).
- **Device design** (slice 4, Blueprint mode): typed ports (electrical, mechanical, fluid, thermal, signals), connections only between compatible ports, a design is a System whose boundary ports are the device interface, and its BOM is derived. Validation covers port compatibility, power budget, energy conservation and tolerance statistics (design yield). Game-level fidelity, not SPICE or CAD; KiCad export later.
- **Produce and consume**: major cities as demand nodes sized by population; Store and Mall nodes as enterable interiors; orders and money flow back to close the loop. Industrial estates, seaports and distribution hubs are enterable node types.
- **Blueprints and BOMs**: reusable parameterised layouts with typed interfaces, composed into factories; product BOMs with yield and co-products, build BOMs for blueprints, explode and where-used.
- **Industry packs**: content split by Industry in YAML; factory and world files declare which packs they use.

## 12. Releases and delivery

- **Versions start at 0.1.0** (`package.json` is at 0.1.0). Semantic versioning with a changelog and a tag-driven release workflow are proposed in [#16](https://github.com/itio-co/omega-factory/pull/16) (`CHANGELOG.md`, `RELEASING.md`), which is still in review.
- **New features ship behind runtime flags that default to off** (`public/config.json`, same pattern as `wishes` and `maximizeOnLaunch`). `factory3d` follows this rule. Only Sanguansak turns a flag on.
- **Dev runs only code merged to `main`**, never feature-branch builds. Branch work is shown on a separate preview Worker.
- Only Sanguansak merges. Agents open draft PRs and never merge.
- Production is the Cloudflare Worker `omega-factory` at https://itio.space/factory/, deployed from `main`.

## Decisions log

Dates are when the decision was recorded. The number in brackets is the decision number in the story's decision log (the kido brain), where one exists.

| Date       | Decision                                                                                                                                                                   | Reason                                                                     |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| 2026-10-08 | New features ship behind a default-off runtime flag; dev deploys only `main`                                                                                               | Sanguansak keeps the off switch and reviews before anything is on          |
| 2026-10-08 | Only Sanguansak approves and merges                                                                                                                                        | Ownership of the release                                                   |
| 2026-12-12 | 3D UI behind `factory3d`, one shared Canvas [1, 2]                                                                                                                         | Same flag pattern; fewer WebGL contexts on tablet and phone                |
| 2026-12-12 | fivenines is a look only: own palette and props ("Sky Lab"), no code or assets [5, 8]                                                                                      | No licence found for fivenines.fun                                         |
| 2026-12-12 | Minimal text in 3D; details open on tap; mobile first [11, 12, 14]                                                                                                         | Explanations eat screen space, especially on phones                        |
| 2026-12-12 | Factory board is interior only; one inlet (Unload Port), one outlet (Load Port) [16, 20]                                                                                   | Keeps the board a clean System boundary                                    |
| 2026-12-12 | Everything snaps to a grid; one grid plane per section [17]                                                                                                                | Predictable layout and collision rules                                     |
| 2026-12-12 | World map is a globe with real routes; sea lanes never cross land [18, 22–24]                                                                                              | Real geography is the point of the Physical view                           |
| 2026-12-12 | Physical and Logical views over the same data [19]                                                                                                                         | Two projections of one model                                               |
| 2026-12-12 | Three root flow kinds; money is conserved Information [29]                                                                                                                 | One small, uniform set of rules                                            |
| 2026-12-12 | Six structural categories; each zoom is a quotient functor [30]                                                                                                            | Aggregation must keep totals                                               |
| 2026-12-12 | Factory structure and industry packs are versioned YAML with a schema [31]                                                                                                 | Data-driven content, editor autocomplete                                   |
| 2026-12-12 | By-products are first-class cargo [32]                                                                                                                                     | Cross-industry flows (slag to cement)                                      |
| 2026-12-12 | Blueprints and BOMs [33], Logistics view [34], consumption side [35], estates, ports, hubs [36]                                                                            | Close the produce-distribute-consume loop                                  |
| 2026-12-12 | Build order is incremental slices, each deployed when green [37]                                                                                                           | Small reviewable steps                                                     |
| 2026-12-12 | Logical zoom is discrete, Physical zoom is continuous [38]                                                                                                                 | Clusters need steps; geography is continuous                               |
| 2026-12-12 | Four node kinds: Assembler, Merger, Separator, Splitter [39]                                                                                                               | Cover all fan-in and fan-out cases with clear conservation                 |
| 2026-12-12 | Every Matter item has a phase [40]                                                                                                                                         | Containers and transport must fit the item                                 |
| 2026-12-12 | Dimensioned quantities, meters and custody points [41]                                                                                                                     | Measured, not actual, quantities drive money                               |
| 2026-12-12 | Size, packaging and dual mass/volume capacity [42]                                                                                                                         | Light bulky goods cube out before they weigh out                           |
| 2026-12-12 | Energy modelled fully [43]                                                                                                                                                 | Power demand must be a real constraint                                     |
| 2026-12-12 | Channels are nested I ⊂ E ⊂ M, replacing the earlier "co-equal" and "no order" readings [44, 45]                                                                           | Matter always carries energy and information                               |
| 2026-12-12 | Information always needs a carrier; heavy traffic needs infrastructure [46]                                                                                                | Landauer: information is physical                                          |
| 2026-12-12 | Information System design mode is slice 6 [47]                                                                                                                             | Models ERP/WMS/MES outages stopping production                             |
| 2026-12-12 | The work becomes the real app, not a demo [48]                                                                                                                             | The demo's job (choosing a look) was done                                  |
| 2026-12-12 | Parser-independent model; Yai Lang is phase 2, on the pinned Core 0.1.0 [49]                                                                                               | Keep YAML working, avoid a local checkout dependency                       |
| 2026-12-12 | Space-Time: rate is the invariant; Little's law [50]                                                                                                                       | Same system readable at any time scale                                     |
| 2026-12-12 | The Void is source and sink outside the System [52]                                                                                                                        | Start by trading, then internalise production                              |
| 2026-12-12 | Inner or Outer is derived, not stored [53]                                                                                                                                 | Systems nest, so it depends on the viewpoint                               |
| 2026-12-12 | Logic is separate from in-game Information [54]                                                                                                                            | Most important rule: actors only know what reached them                    |
| 2026-12-12 | Everything that is not Logic is YAML [55]                                                                                                                                  | Content must be swappable (Yai in phase 2)                                 |
| 2026-12-12 | Demo layout becomes the app's main page behind `factory3d` [56]                                                                                                            | Combine the globe and the board; current app UI unsuitable                 |
| 2026-12-12 | The World map ends at a Place [57]                                                                                                                                         | Inside views belong to Place View                                          |
| 2026-12-12 | Floor Plan is its own view below Place View [58]                                                                                                                           | A site plot and a floor are different scales                               |
| 2026-12-12 | Export-ready interop data [59]; no full 3D in-game [60]                                                                                                                    | Port to Omniverse/Isaac Sim without a physics engine in the game           |
| 2026-12-12 | Adopt line-analysis ideas (Yamazumi, states, compare) [60]                                                                                                                 | Useful analysis without the 3D                                             |
| 2026-12-12 | Movers are routes by default [61]                                                                                                                                          | Sped-up vehicles look like they are everywhere                             |
| 2026-12-12 | Positions computed on demand [62]; a route is a rate [63]                                                                                                                  | No per-vehicle state; Little's law gives in-transit stock                  |
| 2026-12-12 | Statistics instead of individual objects                                                                                                                                   | Scale, and realism through distributions                                   |
| 2026-12-12 | Runtime Information flow gets its own design (ADR 0001)                                                                                                                    | Needs messages, meters and actor knowledge, separate from YAML definitions |
| 2026-12-12 | Electronics and device design planned on slices 3 and 4                                                                                                                    | Analog and digital factories, circuit boards                               |
| 2026-12-12 | One shared Scope with an Outer node [64]                                                                                                                                   | Large systems have a lot of data                                           |
| 2026-12-12 | Saved scopes are called Scenarios [65]                                                                                                                                     | One concept for saved views and what-ifs                                   |
| 2026-12-12 | Flame Profiling over the System hierarchy [66]                                                                                                                             | See where time, cost, energy and WIP go                                    |
| 2026-12-12 | A Scenario is the same mechanism as a Quest: start state plus goals; Free play has no goals                                                                                | One schema and evaluator                                                   |
| 2026-12-12 | Single entry: the Scenario start page; Quests belong to a Scenario                                                                                                         | A simulator begins by choosing a Scenario                                  |
| 2026-12-12 | A game Scenario uses exactly one Floor Plan; first starter is Factorio-style circuits                                                                                      | Keep the first game small and readable                                     |
| 2026-12-12 | The Tree shows only the current view's scope; World and Place views are disabled in a game Scenario; the Floor Plan allows moving stations and adding or removing machines | Focus; the player needs to edit the layout                                 |
| 2026-12-13 | Build is an icon palette, a translucent ghost, move and rotate, then Accept or Reject                                                                                      | Direct, touch-friendly placement; nothing changes before Accept            |
| 2026-12-13 | The dock is hidden in game Scenarios                                                                                                                                       | More room for the map                                                      |
| 2026-12-13 | The time bar is one button with a sub-menu                                                                                                                                 | Less clutter on phones                                                     |
| 2026-12-13 | No camera animation for zoom or rotate view; camera changes snap instantly                                                                                                 | Sanguansak: no animation for zoom or rotate view                           |
| 2026-12-13 | Belts can be dragged from a station output to a station input, with a ghost, Accept or Reject; belts can be removed or re-dragged; the flow follows the belts              | Sanguansak asked to drag-place belts too                                   |
| 2026-12-13 | Every belt shows its flow rate, belt thickness follows the rate, and a tapped belt shows item, rate, capacity and utilization                                              | Sanguansak asked for flow rates                                            |
| 2026-12-13 | This design is written down in `docs/GAME-DESIGN.md`                                                                                                                       | Sanguansak asked for the whole design in English under `docs/`             |

### Where earlier decisions were changed

- Decision 6 (keep the 2D editor as a "classic" fallback) was replaced by decision 9: no 2D classic mode, only a WebGL-failure message.
- Decision 44 ("no order among Matter, Energy, Information") was refined by decision 45 (nested channels).
- Decision 15 (pause and ship a 1–2 page demo first) was replaced by decision 48 (the work moves into the real app).
- The first Scenario-page decision said Quests have a dock button and the in-game chrome is only a chip. The later chrome work hides the dock in game Scenarios and opens Quests from the chip row. The later rule is used above.
- A saved scope was first called a "scope preset", then renamed Scenario.
- The Build mode started as a list with counts; it was replaced by the icon palette and ghost.

## Open questions

- **Money as a root flow.** The brief for this document listed Money beside Matter, Energy and Information. The locked decision (29) has three roots and treats money as conserved Information. This document follows the locked decision. Confirm if Money should become a fourth root.
- Runtime Information: a fixed tick per time level or an event-driven design for messages; how much Monte Carlo runs in the browser versus a worker; whether the player's own knowledge is just another actor (fog of war) in a harder mode.
- Yield and variance in the circuits Scenario (the starter uses steady-state rates only).
- Scenario compare, parameter sweeps and CSV export.
- Save is local storage only; there is no cloud or account save yet.
- Place View: how it shows a site plot; how floors stack on the board grid planes; whether a path network is its own category; how a building's levels connect (stairs, lifts).
- Device design: whether the port type catalogue is an extensible pack section or a closed list; how designs are versioned when stock was built from an older revision.
- Scope filters for places, products, tags and the time window do not yet filter the 3D scenes. Overrides are limited to cost, demand, rate, lead time, tags, count and cycle time.
- The circuits pack is duplicated in the codebase (known gap on the review stack).
- Build mode polish: the ghost looks faint, especially when red; on a 360 px phone the Accept and Reject bar overlaps machine labels and cuts the reason text; icon names are truncated; Flame bottom-row labels collide on phones; station labels are cut at screen edges.
- Changeovers (setup time and cost per product switch) are not modelled.
- Modelling Omega Factory's own production pipeline inside the game is parked, not planned.
- "Airsup" (named in the V8 line post) is unverified and nothing depends on it.
- The `contentGuard` leftovers (node-kind catalogs, route waypoints, level definitions) still hold content in code and should move into packs.
