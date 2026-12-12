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

## Open questions

- Time step: fixed tick per time level vs event-driven for messages.
- How much of Monte Carlo runs in the browser vs a worker.
- Whether the player's own knowledge is just another actor (fog of war) in a later difficulty mode.
