# Glossary

- **Logic**: the game's rules and engine. Generic, omniscient, free and instant. Never a flow (decision 54).
- **Information**: an in-game flow kind (with Matter and Energy). Has carriers, cost, latency, loss and stocks. Defined in YAML.
- **Place**: the leaf of the World map (Factory, Port, Shop, Warehouse, Data center). Opens its **Place View** (site plot), which opens a **Floor Plan View** (one building level).
- **Route**: the default drawing of transport (a path with direction, thickness for volume, colour for congestion). A **Mover** (forklift, ship, plane) is drawn only at deep zoom and slow time.
- **Scope**: the filters shared by every view (places, System subtree, products, flow type, tags, time window). Everything outside is one **Outer** node with aggregate rates.
- **Scenario**: the entry to a game: a start state (Scope, optional parameter overrides, optional view and metric) plus its **Quests**, which are its goals. **Scenario = start state + its Quests (goals); the player enters only via Scenarios.** A Scenario with no quests is free play. The player starts on the full-screen Scenario page; Start opens the Scenario's one Floor Plan. A Scenario without the game kind is a saved view or a what-if (non-game), listed in a separate Views section, not a start.
- **Quest**: a goal owned by one Scenario (scenarios[].quests: id, title, description, objectives, reward). Completion is recorded in the same claimed list as the older quests. Extra condition types for lines: metric (throughput or station count >= / <= a value, optionally held for a duration) and bottleneck (the bottleneck is one of the named stations).
- **Flame Profiling**: a view where bars are the nested System hierarchy and width is a metric (lead time, cost, energy, WIP).
- **Metric**: a YAML definition of what a Flame bar measures (name, unit, source).
- **Lot**: a counted cohort with attribute distributions; individual objects are never stored.
- **Edit (player edit)**: a change the player makes to a Scenario while playing: the number of machines in a station group (a count override) or a station's cell (a move). Saved per Scenario, behind the factory3d flag. Counts are statistics; only station positions are per-object.
- **Tree scope**: the Tree shows only what lies inside the current view (Floor Plan, Place View or World map) and the active Scope.
- **Build palette**: the strip of station icons shown in Build, one per station type of the pack, with a count badge and Reset my changes.
- **Ghost**: a translucent copy of a machine shown while placing or moving it; green when the spot is free and on the floor, red when it is not. Nothing changes until Accept.
- **Placement**: putting a new station of a type on a free tile (one more machine of that type, wired like it) or moving and turning an existing one. Saved as Scenario edits.
- **Accept / Reject**: the two buttons next to a ghost. Accept (off while the ghost is red) writes the placement; Reject drops it and puts a moved station back.
