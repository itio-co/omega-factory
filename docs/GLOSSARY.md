# Glossary

- **Logic**: the game's rules and engine. Generic, omniscient, free and instant. Never a flow (decision 54).
- **Information**: an in-game flow kind (with Matter and Energy). Has carriers, cost, latency, loss and stocks. Defined in YAML.
- **Place**: the leaf of the World map (Factory, Port, Shop, Warehouse, Data center). Opens its **Place View** (site plot), which opens a **Floor Plan View** (one building level).
- **Route**: the default drawing of transport (a path with direction, thickness for volume, colour for congestion). A **Mover** (forklift, ship, plane) is drawn only at deep zoom and slow time.
- **Scope**: the filters shared by every view (places, System subtree, products, flow type, tags, time window). Everything outside is one **Outer** node with aggregate rates.
- **Scenario**: a named YAML object: a Scope plus optional parameter overrides and an optional view and metric. No overrides = a saved view; with overrides = a what-if you can compare. Replaces the word "scope preset".
- **Flame Profiling**: a view where bars are the nested System hierarchy and width is a metric (lead time, cost, energy, WIP).
- **Metric**: a YAML definition of what a Flame bar measures (name, unit, source).
- **Lot**: a counted cohort with attribute distributions; individual objects are never stored.
