/**
 * Game Logic vs in-game Information (decision 54).
 *
 * Game Logic is the engine and its rules (morphisms, conservation checks, time stepping, the load.ts validator).
 * It is omniscient, free and instant, and it is never modelled as a flow.
 *
 * In-game Information is a flow kind like Matter and Energy: it has a carrier, cost, latency, loss and stocks.
 * In-world actors (ERP/WMS/MES, ledgers, money) only hold Known values: what reached them, by which flow, and when.
 * Information never calls or mutates the engine; its effects are rules the engine applies (InfoRule).
 * UI views are projections of engine state (ground truth), not in-game Information.
 */

/**
 * Runtime message instance (design: docs/adr, runtime Information). Message *types* are YAML content (cargo of
 * the information root); instances only exist at runtime, never in engine ground truth.
 */
export type Message<T = unknown> = {
  readonly type: string;
  readonly sender: string;
  readonly receiver: string;
  readonly carrier: string;
  /** Size in bytes. */
  readonly size: number;
  readonly tSent: number;
  readonly tArrive: number;
  readonly lost?: boolean;
  readonly body: T;
};
/** A value an in-world actor knows because a message delivered it. */
export type Known<T> = {
  readonly value: T;
  /** The information flow or message type that carried it. */
  readonly via: string;
  /** Game time the value was true at the source, and the time it arrived (seconds). */
  readonly sentAt: number;
  readonly at: number;
};
/** Deliver a value over an information flow with a latency; lost messages are simply never delivered. */
export const deliver = <T>(value: T, via: string, sentAt: number, latency = 0): Known<T> => ({
  value,
  via,
  sentAt,
  at: sentAt + latency,
});
/** What a received message tells its receiver; null when it was lost. */
export const knownFrom = <T>(m: Message<T>): Known<T> | null =>
  m.lost ? null : { value: m.body, via: m.type, sentAt: m.tSent, at: m.tArrive };
/** An actor's information stock: keeps the newest delivery per key that has arrived by now. */
export function remember<T>(stock: Map<string, Known<T>>, key: string, k: Known<T>, now: number) {
  if (k.at > now) return stock;
  const old = stock.get(key);
  if (!old || old.sentAt <= k.sentAt) stock.set(key, k);
  return stock;
}
/** An actor's knowledge, built only from the messages addressed to it that have arrived by now. */
export function knowledgeOf<T>(
  actor: string,
  inbox: Iterable<Message<T>>,
  now: number,
  key: (m: Message<T>) => string = (m) => m.type,
) {
  const stock = new Map<string, Known<T>>();
  for (const m of inbox) {
    if (m.receiver !== actor) continue;
    const kn = knownFrom(m);
    if (kn) remember(stock, key(m), kn, now);
  }
  return stock;
}
/** How old the actor's knowledge is: what it does not know yet. */
export const staleness = (k: Known<unknown>, now: number) => Math.max(0, now - k.sentAt);
/** The only way Information affects the world: a rule the engine runs, returning a change for the engine to apply. */
export type InfoRule<S, T> = (known: Known<T>, state: Readonly<S>) => Partial<S> | null;
