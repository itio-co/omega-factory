# Omega Factory YAML (omega: 1)

A model is one or more YAML files; each top-level section may live in any file and a later file replaces a
section of the same name. Load another file on top of the bundled ones with `?yaml=<url>`. Validation reports
`file:line:col`. Machine-readable schema: [omega.schema.json](omega.schema.json).

## Sections

| section       | what                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `flowKinds`   | the three roots **matter, energy, information** (no order, no precedence) and their subtypes, each with a unit and a conservation rule: `mass`, `lossy`, `copy`, `ledger` (money)                                                                                                                                                                                                           |
| `cargo`       | items. Matter needs `phase` (solid-discrete, solid-bulk, liquid, gas); `spec` (dims L×W×H m, volume m³, unitMass kg, density kg/m³, gas `basis`); `packaging` levels (`per` parent); `lot`, `moq`; `hazmat`, `tempClass`, `pressureClass`; `lhv` MJ/kg for fuels. Energy: `form` (electric, thermal, mechanical, chemical). Information: `carrier` (paper, radio, optical, electric, media) |
| `externals`   | outside sources/sinks (power grid)                                                                                                                                                                                                                                                                                                                                                          |
| `systems`     | System = boundary + interfaces + scope + granularity + KPIs + horizon; nested systems collapse to black boxes                                                                                                                                                                                                                                                                               |
| `factory`     | board: wall, sections, components, flows. Components may declare `node` (assembler, merger, separator, splitter, melt, freeze, evaporate, condense, liquefy, regasify, combust, pack, unpack), `ratios`, `loss`, `container`, `capacity {mass, volume}`, `custody`, `meter {kind, accuracy, calibrateDays}`, `demand` (power), `source`, `store`, `efficiency`, `pack {from, to}`           |
| `world`       | sites, flows (`data` rate and `via` for heavy information), hubs, routes (leg modes road, sea, rail, air, pipeline), `infra` (data-center, fiber, subsea-cable, cell-tower with bandwidth, storage, demand), `infoThreshold`                                                                                                                                                                |
| `infoSystems` | IS boards hosted in a data centre: components (client, lb, app, cache, db-primary, db-replica, queue, cdn, worker, object-storage, rate-limiter, pubsub, erp, wms, mes), request links (qps, payload, latency, error rate), goals (nines, budget, peak rps, p99), failures, controls over factory sites                                                                                     |
| `bom`         | product BOMs (parts with qty and scrap, by-products)                                                                                                                                                                                                                                                                                                                                        |

## Rules the validator enforces

- **Units:** every quantity has a dimension (mass, volume, length, area, energy, power, time, count, money, data, and rates). Mixing dimensions is an error; mass↔volume needs a density, count↔mass a unit mass.
- **Nested channels:** valid flow bundles are I, E+I and M+E+I. Matter carries energy and information, energy carries information; missing channels are derived (spec as I, embodied energy as E). Any flow projects to its information view.
- **Matter:** mass is conserved (outputs include waste and by-products) and never copied. Phase must fit the container and the transport mode (gas: pipeline or LNG carrier).
- **Energy:** adds and splits with a loss factor; conversions have an efficiency; combustion turns fuel into heat plus CO₂/ash. Every process declares its power demand; supply short of demand throttles it.
- **Information:** may be copied, except money (ledger), which conserves. It always rides a carrier; above `infoThreshold` it needs infrastructure with enough bandwidth, and that infrastructure draws power.
- **Fan-in/out:** assembler (different types → a new type), merger (same type adds), separator (main + by-products by ratio), splitter (same type by ratio); ratios sum to 1.
- **Measurement:** meters observe without changing the flow and must be able to read its dimension; custody points need a meter, and the measured (not actual) quantity drives payment.
- **Size:** capacity is a mass and a volume limit; the one that binds first wins, and overflowing stores are flagged.
- **Layout:** grid snapping, no overlaps, belts don't cross walls, the flow chain connects.

- **Void and origin:** conservation is checked inside the System; Void crossings are imports/exports. Inner/outer origin is derived per System (flows may override with `origin`/`destination`). Rates convert across time scales; declared `leadTime` is checked with Little's law.

## Logic and content

- **Game Logic is code; everything else is YAML.** The engine (TypeScript) holds generic rules only: morphism semantics, conservation, flow/stock and time math, unit and phase rules. Items, phases, units, BOMs, recipes, node kinds and their parameters, factories, Systems, regions and map placement, Void interfaces and prices, information systems, layouts and default view settings are content in these packs. `contentGuard.test.ts` fails when a pack id shows up as a literal in engine or UI code.
- **Game Logic is not Information.** The engine is omniscient, free and instant and is never a flow. In-game Information is a flow kind (carrier, cost, latency, loss, stocks); in-world actors (ERP/WMS/MES, ledgers) only know messages that reached them. Packs define message types (information cargo); message instances (sender, receiver, carrier, size, sent/arrive time, loss) exist only at runtime. Information never changes the world directly; its effects are rules the engine applies (e.g. an IS `controls` outage stopping a site).
- **Views show ground truth.** Map, board and Tree View are projections of engine state, not in-game Information. A view through an actor's IS comes later.
- `parts.yaml` loads before `core.yaml`: BOMs (`bom`) and the bought-in hardware market (`void`). A later pack replaces a whole section.
