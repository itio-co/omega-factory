# ADR 0001 (draft): Runtime Information flow and statistical lots

Status: proposed (draft, 2026-12-12). Not implemented. Follows decisions 54 (game Logic vs in-game Information) and 55 (everything that is not Logic is YAML content) in the kido brain for factory-3d-ui-fivenines-scene.

## Context

The model (src/lib/game/model) has three root flow kinds: matter, energy and information. Game Logic (the engine, its rules, the validator) is omniscient, free and instant and is never a flow. In-game Information is a flow with a carrier, cost, latency, loss and stocks, and in-world actors only know what reached them. PR B added the types that leave room for this (`model/knowledge.ts`: `Message`, `Known<T>`, `knowledgeOf`, `InfoRule`). This ADR designs the runtime.

The user also decided that the game does not track individual objects. It tracks lots and cohorts with statistics, so Information is about estimates, not exact counts.

## Decision

### 1. Message kinds (YAML) and message instances (runtime)

- Packs define message **types** as information cargo (kind under the information root: orders, money, reports, telemetry, control, documents). Each type declares its carrier options, typical size, schema of its body (fields only, no code) and the conservation class (`copy` for data, `ledger` for money).
- The runtime holds **instances** only: `Message { type, sender, receiver, carrier, size, tSent, tArrive, lost, body }`. Instances are never part of engine ground truth and never part of the packs.
- Latency = carrier/route latency + queueing at infrastructure; loss = carrier loss rate × outage state, drawn from the seeded RNG.

### 2. Measurement nodes are the sources of Information

- Meters (scale, weighbridge, flow meter, tank gauge, power meter, sensors) are the only way physical state becomes Information. A meter samples the lot or flow it sits on and emits a message.
- Readings are **noisy**: value = true value + error within the meter's tolerance (accuracy and calibration drift from YAML), sampled from the lot distribution. Actors only ever get estimates; custody and payment use the measured quantity (as the validator already says).

### 3. Information stocks: databases and queues

- A DB or ledger holds the latest Known value per key (`remember`); a queue holds messages waiting to be processed.
- Queues obey Little's law in expectation: L = λ·W (messages in queue = arrival rate × waiting time). Queue capacity, service rate and retention come from YAML (infoSystems components: queue, db-primary, worker). Overflow drops messages (loss) or blocks senders, per YAML policy.

### 4. Actor knowledge states

- Every actor (ERP, WMS, MES, a planner, a ledger, the player's company) has a knowledge state built **only** from messages it received: `knowledgeOf(actor, inbox, now)`.
- Decisions (reorder, schedule, price, dispatch) are rules evaluated on the actor's knowledge, never on engine truth. Stale or lost information leads to wrong decisions: that is gameplay (bullwhip, stockouts with stock on hand, double orders).
- Rules return changes that the engine applies (`InfoRule`): Information never mutates the world directly.
- Views: the default player view shows ground truth (a projection of engine state). "View through the IS" (slice 6) renders an actor's knowledge state instead, with staleness and confidence shown.

### 5. Carrier, energy and infrastructure costs

- Each message rides a carrier (paper, radio, optical, electric, media). Small traffic below `infoThreshold` costs ~0; heavy traffic must route via infrastructure (data centres, fibre, subsea cables, towers) with bandwidth limits.
- Infrastructure draws energy (Landauer floor plus real equipment demand from YAML) and has running cost; data volume per second is aggregated per link and checked against bandwidth (already validated statically; the runtime adds congestion delay and loss).

### 6. Outages that stop production

- An IS `controls` link (ERP/WMS/MES → site) declares an effect (degrade or stop). When the controlling system is down, or its control messages stop arriving within a timeout, a Logic rule throttles or stops the site. The outage is an engine state change; the missing messages are how actors notice it.
- Failure rates, repair times and redundancy (replica, failover) come from YAML, so availability (nines) is computed, not declared.

### 7. Money as a balanced ledger

- Money is information with `ledger` conservation: every transfer is a pair of entries that sum to zero, never copied. Payment messages can be delayed or lost, but the ledger stays balanced: in-flight money is a receivable/payable until it arrives.
- Prices come from YAML (Void buy/sell/dispose, contracts); custody meters set billed quantities.

### 8. Statistical lots instead of individual objects

- **Lots/cohorts:** the engine tracks lots, each an integer count (conserved exactly) plus attribute distributions: mean and variance per attribute (mass, dimension, grade) and a defect fraction. Merging lots combines counts and pools moments; splitting divides counts.
- **Stochastic flows:** arrivals are Poisson with rate λ; processing and lead times are distributions (exponential, gamma, lognormal, fixed) with parameters from YAML.
- **Little's law** holds in expectation (E[L] = λ·E[W]); buffers use queueing theory (M/M/c, M/G/1 approximations) for expected queue length, waiting time and P(full).
- **Yield and defects** are binomial splits: good ~ Binomial(n, yield); the defect part feeds the by-product and waste outputs, so mass still conserves.
- **Measurement** samples the lot distribution with meter noise, so actors know estimates with confidence intervals (feeds section 2).
- **Physical zoom:** individual objects are generated procedurally from the lot distribution with a seeded RNG (seed = lot id + time bucket), deterministically, and never stored. Zooming out drops them.
- **Content vs Logic:** distribution parameters live in YAML; the engine has only generic statistics math (moment propagation, binomial/Poisson, queue formulas, seeded RNG).
- **Modes:** default is mean + variance propagation (deterministic, cheap, reproducible). Monte Carlo is an optional mode for risk questions such as P(stockout) or P(late delivery), using N seeded runs.

## Consequences

- Types already in PR B fit: `Known<T>` can hold an estimate (`{ mean, variance }`), `Message.size` and times are runtime numbers, engine truth stays in the engine.
- New modules (later, separate PRs): `model/stats.ts` (moments, binomial, Poisson, queues, seeded RNG), `runtime/messages.ts` (send, route, deliver, lose), `runtime/actors.ts` (knowledge, decision rules), plus YAML sections for message types, distributions and failure models.
- The content guard (`contentGuard.test.ts`) keeps all parameters out of code.

## Electronics and device design (slices 3 and 4)

Doc only; nothing here is implemented. Branch note: added on `feat/factory3d-board` (PR B, local commit, not yet pushed).

### Electronics factory pack (slice 3)

- An analog/digital electronics pack in YAML: wafer yield and chip binning are **statistical Separators** (the lot distribution of speed/leakage splits into grades by threshold; the binomial/normal split feeds the by-product and waste outputs). Test stations are **meters** with tolerance and noisy sampling. Firmware flashing is **embedding Information into Matter**: the lot's information channel gains a firmware version, and the item's type changes through a rule.
- **Traceable types.** A YAML `traceable: true` flag on a type (serial-numbered devices) promotes it from a lot to individually tracked objects with serial numbers. Everything else stays a statistical lot. Promotion is per type, so the lot machinery stays the default.
- **A device's inside is a System.** Zoom into a device and its parts are nodes, signals and power are flows.
  - **Analog** signals are continuous Information riding on an Energy carrier, with noise and tolerance.
  - **Digital** signals are discrete and clocked on the Space-Time axis, with the clock as a time scale.

## Device design: Blueprint mode (slice 4, extended)

The player designs circuit boards and connects components into electrical devices, engines and machines. This is the slice 4 Blueprint mode extended from BOMs to wiring.

### Ports

- Components (YAML) declare **typed ports**: electrical (voltage, current), analog signal, digital signal, mechanical (torque, rpm, shaft), fluid, thermal. Each port type is a Matter, Energy or Information flow kind (electrical, mechanical and thermal are Energy; fluid is Matter; signals are Information on a carrier), so ports reuse the existing flow kinds, units and conservation rules.
- A port has a direction (source, sink, bidirectional), rated ranges (for example 3.0 to 3.6 V, at most 200 mA) and the dimensions of its quantities.

### Connections

- Only compatible ports connect: same flow kind and dimension, opposite directions, overlapping ranges. On a PCB a connection is a **net** (several ports on one node); in machines it is a **joint** or **shaft** (mechanical coupling with a ratio).
- Formally a design is a **wiring diagram**: components are objects with their ports as boundary, connections are morphisms between ports, and a design composes them. This is the same category the model already uses (objects, morphisms, composition), one level inside a device.

### A design is a System

- A design is a System. Its **exposed boundary ports** (connector pins, shaft output, intake) become the device's interface, so the device can sit inside a bigger design or a factory as one black box.
- A finished design becomes a **producible item**: a cargo type that appears in packs. Its **BOM is derived automatically** from the components and connectors in the design, plus assembly steps and labour/energy from YAML. Opaque parts stay opaque.

### Validation

- **Port compatibility:** every connection joins compatible ports; unconnected required ports are errors.
- **Power budget:** the sum of loads on each supply net stays within the source rating (with margin from YAML); a device draws what its loads need.
- **Energy conservation:** energy in = energy out + losses + stored; every conversion (regulator, motor, engine) has an efficiency and the rest leaves as heat on the thermal ports.
- **Tolerance statistics:** component tolerances are distributions (YAML). Propagating means and variances through the design gives the probability that it meets its spec, i.e. the **design yield**, which feeds the statistical lots of the factory that builds it.

### Data and engine split

- Components, designs and their parameters live in YAML. The engine (code) holds only the generic **connection rules** (port compatibility, net and joint composition) and **compute rules** (budget, conservation, moment propagation).

### Fidelity

- Game-level: rates, power budgets, ratios and tolerance statistics. Not SPICE or CAD. Transient behaviour, signal integrity and mechanical stress are out of scope. **KiCad / CAD export** comes later as a one-way export of the netlist and BOM.

### Scenario page: the single entry; Quests are a Scenario's goals

Decision (t151u): **Scenario = start state + its Quests (goals); the player enters only via Scenarios.** For a simulator game the player begins by choosing a Scenario, and a quest is a goal inside that Scenario, so there is no separate quest entry.

- **Scenario page.** Full-screen start page before the game. It lists Scenario cards (name, description, Floor Plan, its quests as a list with completion marks) and a **Free play** card, which is a Scenario with no quests. Start enters the Scenario's one Floor Plan. The last choice is remembered in local storage, but a reload always returns to the Scenario page unless the URL has a scenario id parameter.
- **Quests.** A Scenario owns its quests in YAML under scenarios[].quests, each with the Quest shape (id, title, description, objectives, reward). Completion is recorded in the same claimed list the quest board uses. Two generic line conditions are added: metric (throughput per minute or station count, at least or at most a value, optionally held for a duration) and bottleneck (the line's bottleneck is one of the named stations).
- **Quests dock button.** Shows only the active Scenario's quests and their progress. It is not an entry point.
- **In-game chip.** Shows the active Scenario name; choosing it (after a confirm) returns to the Scenario page. The Flame toggle sits in the toolbar.
- **Views and what-ifs.** Saved views and what-ifs (Scenarios that are not game Scenarios) are non-game tools. They are listed only in a separate "Views and what-ifs (not a game)" section on the Scenario page and in the in-game Views menu. Place filter, Save as... and the Outer line moved from the removed floating scope bar to the Scenario page.
- **Content.** Descriptions and facts on the cards are YAML (description, facts).

## Building on the Floor Plan, the view-scoped Tree and the layout stack (behind factory3d)

- **Edits are Scenario state.** The player's changes live in `Edits` (`src/lib/game/model/placement.ts`): `counts` per station group (statistics, not individual machines) and `moves` (cell overrides per station, the only per-position data). They are saved per Scenario in local storage (`omega.edits`) with Save, and "Reset my changes" drops them. Counts become overrides on top of the Scenario's own, so throughput, quests, labels (`withCount`) and the Flame all read one number.
- **Adding a machine** adds one unit to a station group (the Build panel lists the pack's groups; count 1 to 99). The cable-starved quest is solved by adding the missing cable assembler (160 to 240 a minute). Removing is the same control.
- **Moving a station** is touch first: tap to select, drag the selected station. The drop snaps to the grid, must keep its footprint inside one floor plane and off other footprints, and belts are re-routed around solid footprints (`canPlace`, `moveStation`, `routeBelt`, then `layoutIssues` must report no new error). A refused drop reverts with a reason.
- **Labels** come from the count: one label per station, "Name (N)". Overlapping labels are hidden, stations first.
- **One column of chrome.** Top: flow chips, model checks, Scenario chip and its Flame, Build and Views row. Bottom: Flame, dock, time bar, all opaque and stacked (never overlapping). The Tree and station sheets sit above the bottom column (`--bottom-h`) and are opaque. Only one bottom sheet is open at a time: the Tree, a station sheet or the Flame.
- **The Tree is scoped to the view** (`scene/treeScope.ts`): the Floor Plan shows that plan only, a Place View that Place, the World map the world, each intersected with the active Scope. The System list offers only Systems wholly inside the view.
- **A game Scenario stays on its one Floor Plan**: the Place View and World map buttons are not offered (Free play and non-game Views keep them).

### Build mode: icons, a ghost, Accept or Reject (replaces the Build list)

- **Palette**: Build shows one icon per station type of the pack (from the layout, generic) in a strip above the time button, with a count badge (machines for counted groups, stations otherwise) and Reset my changes. It never covers the map.
- **Ghost**: dragging an icon onto the Floor Plan (touch or mouse pointer events) shows a translucent copy of the machine that snaps to the grid: green when it fits, red when it overlaps a station or leaves the floor planes (the reason is shown). The player drags it, turns it in quarter turns (the turn button or R), then Accept (off while red) or Reject. Nothing is written before Accept. In Build, tapping a station makes it a ghost the same way; Reject puts it back.
- **Placement edits** (`placement.ts`, Information kept apart from the logic): `Edits` gains `rots` (quarter turns of existing stations) and `added` (placed stations: id `type~n`, type, cell, turn). A placed station counts as one more machine of its type (one count override = own count + placed ones), so throughput, quests and the Flame read one number; it is wired like its type (belts re-routed around footprints). Saved per Scenario in `omega.edits`; older saves load as is.
- **Game chrome**: in a game Scenario the dock is gone (more map); Quests open from the Scenario chip row. The time bar is one button ("day · 1×") in every Scenario; it opens the time scales, the slider, the speed and Save, and closes on a choice or a tap outside.

## Open questions

- Port type catalogue as a pack section (extensible) vs a closed enum.
- How designs version when items already in stock were built from an older revision.

## Views, Place View and Floor Plan View (placeholders, editors are a later slice)

Doc only, plus placeholder types in `src/lib/game/model/place.ts` and placeholder routing in the shell. The World map ends at a Place (World, region, area, Place; place kinds such as Factory, Port, Shop, Warehouse and Data center are YAML `world.placeKinds`). The views form a hierarchy:

**World map → Place View → Floor Plan View**

- **Place View** (site plot): buildings, yards, parking, docks, and the **paths between buildings** (pedestrian, vehicle/forklift, conveyor). The **fence is the System boundary** of the Place; gates are its interfaces. Selecting a Place on the map opens its Place View. From it you pick a **building and a level**.
- **Floor Plan View** is its own view, separate from the Place View: one level of one building with **rooms, zones, racks, lines and machines on a grid**, plus the **indoor paths**. In PR C the factory board is the Floor Plan View of the factory's single building and level.
- All views share the **time bar, flow-kind chips and System picker** (the shared store in the shell), so the same (space × time) view coordinate and filters apply everywhere. Shell routing: `world.html` → `place.html?site=…` → `index.html?site=…&building=…&level=…` (page names kept from the standalone scenes; the in-app mode names are world, place, floor). Each level has a back link to the one above.

Layers across the two views:

1. **Site plot** (Place View): buildings, yards, parking, docks, fence.
2. **Floor plans** per building and level (Floor Plan View): rooms, zones, racks, lines and machines on a grid; the board's grid planes generalise to floors.
3. **Paths:** pedestrian, vehicle/forklift and conveyor, each with a width, a direction and a capacity; outdoor ones belong to the Place View, indoor ones to the Floor Plan. Intersections can become **bottlenecks** (capacity shared, queueing as in the statistical lots section).
4. **People and vehicles are statistical cohorts:** shift headcount, walking rates, vehicle trips (integer counts with rate distributions). They are drawn individually only in Physical zoom, generated from a seeded RNG, never stored.
5. **Path distances feed transport time and cost:** length and speed along paths (including the hop through a building entrance) give move time and energy for internal transport, which flows into the Space-Time model and costs.
6. **Layouts are YAML.** The engine holds only generic rules: collision (grid overlap), capacity (flow per width) and pathfinding (shortest or least-congested route).

Open questions: how floors stack on the board grid planes; whether a path network is a category of its own (nodes = junctions, morphisms = path segments) so transport reuses the same composition rules; how a building's levels connect (stairs, lifts) as paths.

## Simulation export (interop data now, exporter later)

Doc and schema only; there is no exporter code yet. The user does not want full 3D now, but the data must be rich enough to port a factory to **NVIDIA Omniverse / Isaac Sim (OpenUSD)** or other systems later. Inspiration: a V8 engine production line built from free NVIDIA SimReady 3D models plus a tool the post calls "Airsup" (what that is has not been verified; nothing here depends on it), with robots, conveyors and forklifts that have physics and logic. Credit: @konstantinsaifo.

### Scope: no full 3D in the game

**Omega Factory itself will never do full 3D like those demos.** That means no animated worker postures, no articulated robot motion and no real physics in the game. Visuals stay lightweight (the diorama board, the globe, simple blocks). We adopt only the **data and analysis**; full 3D happens in external tools through the export below.

### Data (schema)

Optional `interop` on a placed object (Floor Plan level, `factory.components[]`), plus `factory.stage` and `factory.paths`:

- **Identity:** `uid` (stable, becomes the prim name or AAS id) and a semantic `class` (robot, conveyor, forklift, engine_block...).
- **Assets:** `assets.usd` (OpenUSD / SimReady URI), `assets.gltf` (web), `assets.urdf` (robots).
- **Pose:** position (m) and rotation quaternion in the stage frame. `factory.stage` declares the **up axis** (Y or Z) and metres per grid cell; interop data is rejected without it.
- **Physics:** mass, dimensions, collision shape, joints (type, axis, limits, max speed, max force), max speed and force.
- **Logic:** binds the object to our model: the process (a component id), cycle time, inputs and outputs (cargo ids) and a small state machine (states and transitions).
- **Paths:** forklift, conveyor and pedestrian paths with width, direction, capacity and speed.

The validator checks stage presence, unique uids, cargo and component references, cycle time as a time quantity, declared states and paths inside the interior. The engine stays statistical and never reads these fields. Example: `packs/v8-line.yaml` (asset URIs are PLACEHOLDERS, not verified SimReady paths).

### OpenUSD (primary target)

- **Stage:** one stage per Place or Floor Plan; `/World/<place>/<building>/<level>/<uid>` prims. Units: `metersPerUnit = 1` after scaling grid cells by `metersPerCell`; `upAxis` from `factory.stage`, with a conversion when the target stage differs (Y-up to Z-up swaps axes, rotation conjugated).
- **Assets:** `assets.usd` becomes a reference or payload on the prim; our `class` becomes a **semantic label** (Semantics / SimReady labels) and a USD `kind`.
- **Physics:** map to the UsdPhysics schemas: `PhysicsRigidBodyAPI` with `PhysicsMassAPI` (mass), `PhysicsCollisionAPI` with the collision shape, `PhysicsJoint` prims for joints (revolute, prismatic, fixed, spherical, with limits and drives from max speed and force).
- **Logic and paths:** our logic block becomes custom attributes (or a custom schema) on the prim; conveyor and forklift paths become `BasisCurves` plus attributes for width, speed and capacity.

### glTF, URDF and AAS

- **glTF** for the web view: node tree and transforms from pose, `extras` carry uid, class and logic.
- **URDF** for robots: links from dimensions, mass and collision; joints from the joint list (type, axis, limit, effort = max force, velocity = max speed).
- **Asset Administration Shell** (optional, industrial digital twin): one shell per object with submodels for identification (uid, class), technical data (physics), and our logic as an operational submodel.

### Exporter

A later **adapter**: reads the validated model (never the engine's runtime state) and writes the target format; one adapter per target, each tested against round-trip fixtures. It is not part of the engine.

### HUD ideas (from the screenshot)

- **Line card** top left ("V8 LINE 01") with KPI cards on top (rate, count, time).
- **Station strip** along the bottom, in line order (Cell packs, Alternator, Front drive, Flywheel, Oil fill, Cold test, Final inspection), each with status (idle, working, blocked, fault from the state machine) and rate.
- **Bottleneck card** naming the slowest station (here Front drive), derived from cycle times and Little's law, not hardcoded.
- **Event log** on the right: forklift dispatch, "V8-00xx passed inspection". Events are projections of engine state (ground truth), not in-game Information.

## Line analysis and scenarios (doc, with optional schema fields)

Credit: Teruki Obara (テルえもん), https://note.com/teruemon/n/nac9910988346 (LINESIM and LINECRAFT). We adopt their analysis ideas as data and charts, not their 3D.

- **Yamazumi chart in the Floor Plan View:** each station's element tasks stacked against the **takt-time line**, colour-coded main / auxiliary / robot / walking, with an optional ergonomic load class (low, medium, high). Schema: `factory.takt` and `components[].tasks[]` (id, kind, time, ergo); the validator checks times and flags a station whose tasks exceed takt as the bottleneck (a warning). `packs/v8-line.yaml` gives its stations element tasks; Front drive is over takt on purpose.
- **Station parameters** (later, same shape as the task fields): work-time variability (a distribution, see statistical lots), equipment count, workers, buffers, defect rate, MTBF and MTTR.
- **Station states:** working, blocked, starved, down. These extend the interop state machine (idle, working, blocked, fault) with starved and down, derived from buffers and failures.
- **Outputs:** throughput, WIP, utilisation and worker load (task time over takt, weighted by ergonomic class). Little's law links WIP, throughput and lead time.
- **Scenario compare:** a scenario is a **YAML overlay of a System** (the Scenario of decision 65, which also carries a scope, a view and a metric) (for example I-shaped vs U-shaped layout, humans vs mixed vs robots, worker count). Results are shown side by side, with floor area, conveyor length and power recomputed from the overlaid layout.
- **Parameter sweeps** over a scenario field (for example workers 4 to 10) and **CSV export** of results.
- **Gaps in their tools that our model already covers:** travel time (paths and distances), branching (fan-in/fan-out nodes), breaks (calendar and Space-Time model). **Changeovers** are a future setup cost on a station (time and cost per product switch), not modelled yet.

## Movers vs routes

When time is sped up, a forklift (or a ship, truck, train or plane) would look like it is everywhere at once. The user prefers the route (t137u, t138u).

- **Default rendering is the route.** Every mover (forklifts, trucks, AGVs, people, conveyor packets, cargo ships, trains, planes, globe shipments) is drawn by default as its route: a path line with direction arrows. Line thickness is trips or items per time, colour is utilisation or congestion, and intersections, ports and chokepoints that bottleneck are highlighted.
- **Individual movers only when it reads well.** They render only in the Physical view, at deep zoom, and when time is slow enough that a mover travels at most `MOVER_MAX_FRACTION` (0.05) of its route per frame. Crossing the threshold fades the movers out and only routes remain (opacity fades between 60% and 100% of the limit).
- **Coarse time levels** (shift, day, month, year): routes plus average numbers, no movers.
- **All transport modes** follow the rule, on the globe (shipping lanes, roads, rail, air) and in the Place View and Floor Plan (paths, belts).
- **Data:** routes come from YAML paths (`factory.paths`, world routes and links). Movers are samples generated from the rate with a seeded RNG, per the statistical-lots rule; they are never stored.
- **Exception, items on belts (owner, 2026-12-13, round 4; overrides this rule for conveyor items only):** every built belt on the Floor Plan shows its items moving, at every time level, including the default (day). One low-poly model per item shape (cargo `shape:` in the YAML: chunk, slab, coil, board, crate). The belt runs at one visual speed, faster with the sim speed (×2, ×4, ×8) but capped so items stay readable; the gap between items follows the belt's rate, so a starved belt is nearly empty; a belt into the bottleneck ends in a still, touching queue at the input port; paused, items stand still. A ghost belt has no items until it is accepted. Forklifts and every other mover still follow the rule above (`data-movers`); belt items report as `data-belt-items`. Code: `beltItems.ts`.

### Position on demand

A transporter's position at any instant is computable, so no per-vehicle state is stored: `pos(t) = f(route, departure time, speed profile, seeded noise)` (`distanceAt`, `posAt` in `movers.ts`), evaluated lazily when zoomed in, slowed down, or when the user inspects or clicks a mover. Otherwise routes are rendered. **The engine (Logic) knows the true `pos(t)`.** In-game actors learn it only through Information messages (tracking pings with latency and loss), so the Logic / Information boundary (decision 54) holds for positions too: the UI is a projection of engine state, the WMS sees pings.

### A route is a rate

A route is a **rate with aggregated units**. The in-transit stock on a route is rate × transit time (Little's law), and unit counts are conserved across nodes and routes (`inTransit`). Per-vehicle positions are only a derived view of that rate.

## Warehouse views (WareTrack reference)

Reference: Reddit r/TopologyAI, "Opus 5.5 built a 3D warehouse app that looks like a game" (WareTrack).

- **The 3D view is just another view over the same data model** (sites, trucks, docks, inventory, shipments); changing the look does not change the structure. This matches views as projections of one model.
- **Click any object for a live status inspector,** in all views (World map, Place View, Floor Plan).
- **Warehouse KPIs, as what the in-game WMS knows:** stock levels, shipment timeline, dock availability, truck and forklift status, on-time delivery, across several sites. Because these are what the WMS _knows_, they are built from Information that reached it (tracking messages), not from engine truth, and belong to the slice 6 "view through the IS".

## Scope, Scenarios and Flame Profiling

Large systems have a lot of data, so every view plays only inside a **Scope** (t141u, t142u). The user named the saved scope a **Scenario** (t144u), the same word as the what-if overlay in line analysis. There is one concept.

### Scope (the filters)

One Scope object is shared by all views (World map, Place View, Floor Plan, Tree, Yamazumi, Flame), like the time bar, flow chips and System picker. Filters: **places**, a **System** subtree, **products**, **flow type** (matter, energy, information), **tags** and a **time window**. Everything outside the scope collapses into **one Outer node** with the aggregate in and out rate per cargo. The partition is exact: internal + inbound + outbound + excluded equals the total, per cargo (tested in `scopeBalance`). This reuses Inner/Outer from decision 53.

### Scenario (a saved scope, optionally a what-if)

A Scenario is a named YAML object: a **scope**, optional parameter **overrides**, and an optional **view** (world, place, floor, flame) and **metric**. With no overrides it is a saved view. With overrides it is a what-if: the override is applied to a copy of the board (`applyOverrides`, the model is untouched) so results compare side by side. Example: `v8-fast-frontdrive` sets Front drive to 12 s and opens Flame on lead time. Packs ship Scenarios (`views.yaml`, `v8-line.yaml`); players save their own from the scope bar (`Save as…`, YAML in local storage). Overrides are limited to a few component fields for now (cost, demand, rate, leadTime, tags); the validator checks that scopes, products, systems, metrics and override targets exist.

A Scenario is **content**, not Logic: the code only has the generic filter and override rules (decision 55). The scope bar has a Scenario picker, a Place filter, Save and the Flame toggle, and shows the Outer aggregate.

### Flame Profiling view

Bars are the nested System hierarchy (world, place, building, line, station, task). Width is a selectable **metric** (lead time, cost, energy, WIP). Metrics are YAML content (`metrics`: id, name, unit, source, default); only the aggregation is code. Default is the aggregated **flame graph** (children side by side, width = share). Optional **flame chart** mode for the time metric puts time on x: place and building levels run in parallel, line, station and task levels in sequence. Click a bar to zoom, click the top bar to zoom out. It respects the Scope (out-of-scope bars become Outer, the total is unchanged) and the active Scenario's overrides. Fixture: `packs/v8-line.yaml` (Front drive is the widest station).

Decisions: **64** one shared Scope with Outer collapse; **65** Scenario = scope + overrides + view + metric (one concept, YAML); **66** Flame Profiling over the System hierarchy with YAML metrics.

## Game Scenarios on one Floor Plan (electronic circuits starter)

Inspired by Factorio's early electronic circuit chain (credit comment in the pack; generic names, no Factorio art or brand assets).

- **One Floor Plan per game Scenario.** A Scenario marked `kind: game` (or with `floorPlan: <place>/<building>/<level>`) is played on exactly one Floor Plan: its scope names one Place, one building and one level. The validator rejects a game Scenario with zero or several Places, no building, no level, or a `floorPlan` that does not match its scope. The whole chain (drills, furnaces, cable and circuit assemblers, output chest) sits on that one Floor Plan. Selecting a game Scenario opens that Floor Plan View directly, with no World or Place navigation.
- **Edges.** Ore enters at the floor edge (the inlet gate, fed by Void sources in the ground). Circuits leave through the outlet, across the Outer boundary.
- **Rates and lots.** Throughput is a steady-state rate over lots, never individual items. Belts are routes. Station capacity = count / cycle time x output per craft, from the BOM recipes (`makes`, `parts`, `madeAt`). `model/line.ts` propagates supply limits downstream and demand limits upstream.
- **Balance.** Cable: 1 copper plate -> 2 cable in 0.5 s (4/s each). Circuit: 1 iron plate + 3 cable -> 1 circuit in 0.5 s (2/s each). So 3 cable assemblers : 2 circuit assemblers = 12 cable/s = 4 circuits/s = 240/min. Furnaces at 3.2 s per plate: 13 iron and 20 copper. Drills at 0.5 ore/s: 8 iron and 12 copper.
- **Scenarios.** `circuits-balanced` (240/min), `circuits-cable-starved` (cable assemblers count 3 -> 2: 160/min, cable is the bottleneck, its load is 150%), `circuits-upgrade` (assemblers 1.5x faster: still 240/min, because the furnaces now limit). They are listed in the default Scenario picker and load `packs/electronic-circuits.yaml` (served from `public/packs/`). The default model itself is unchanged.
- **Utilization.** New Flame metric source `utilization` (YAML metric): a station's load against what its consumers would take at full capacity, in %. A belt whose supplier is loaded over 100% is drawn red.

### No camera animation (2026-12-13)

Camera changes snap instantly: reset view, focus on a station or plane from the Tree, the board intro, the World map fly-to, zoom-level changes and the physical/logical switch. OrbitControls damping is off, there is no idle auto-rotation, the globe has no drag inertia or zoom easing, and view changes do not fade. Drag and pinch still move the camera directly.

### Belts and flow rates (2026-12-13)

- **Belt palette icon**: arms belt drawing. Drag from a station output to a station input; the ghost belt is routed by the same router as the layout belts, green or red with a reason. Accept or Reject as for stations. In Build, tapping a belt (labels let taps through in Build) selects it: Remove, or drag an end to another station.
- **Edits**: the Scenario edits gain the drawn belts and the removed belts ('from>to'). They are applied after station placement, so belts follow moved and placed stations.
- **Connectivity**: the line is computed from the unconstrained steady state, then supply flows only along the belts on the plan, split by the machines each receiving station stands for. The outlet's inflow is the output. Quests read this line, so a removed belt can drop the output.
- **Rates**: each belt carries its rate and capacity; labels use the time scale unit (s, h, otherwise min), thickness grows with the square root of the rate share, and the belt detail shows item, rate, capacity and utilization.

## Open questions

- Time step: fixed tick per time level vs event-driven for messages.
- How much of Monte Carlo runs in the browser vs a worker.
- Whether the player's own knowledge is just another actor (fog of war) in a later difficulty mode.
