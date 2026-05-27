/**
 * exo — declarative HTML bindings backed by vapor-chamber.
 * No Vue, no Vue islands. The bus is the only mutation source.
 *
 * Supported directives:
 *   v-scope="{...}"       reactive local scope (JSON object, no expressions)
 *   v-command="name"      dispatch named command on click
 *   v-target='{...}'      command target JSON  (companion to v-command)
 *   v-payload='{...}'     command payload JSON (companion to v-command)
 *   v-bind-text="path"    set textContent reactively via dot-path
 *   v-show="path"         toggle display:none reactively via dot-path
 *
 * Naming: kept as v-* rather than data-v-* or vc-*.
 *   • .astro files are not processed by Volar/Vue Language Tools, so there
 *     are no LSP warnings about unknown v-* attributes in this context.
 *   • data-v-* is actually used by Vue's own scoped-CSS hash injector —
 *     a worse collision. vc-* just looks odd. v-* stays.
 */

import { createCommandBus } from 'vapor-chamber';

// ─── Reactive layer ───────────────────────────────────────────────────────────
//
// We don't pull in alien-signals because we don't need a tracked-computation
// graph. State changes only happen inside bus handlers — no concurrent writers,
// no computed chains. A simple Proxy that runs all registered effects whenever
// any property is set is sufficient for the prototype.
//
// Subscription model: each reactive store has an effect list in a WeakMap.
// When a property is written through the Proxy, the store runs a snapshot
// copy of its effect list synchronously. addEffect registers a callback and
// fires it immediately to seed the DOM with the initial value.

type AnyObj = Record<string, any>;
type Effect = () => void;

const _fx = new WeakMap<AnyObj, Effect[]>();

export function reactive<T extends AnyObj>(initial: T): T {
  const effects: Effect[] = [];
  const proxy = new Proxy(initial, {
    set(target, key, value) {
      (target as AnyObj)[key as string] = value;
      // Snapshot before iterating so that mutations inside an effect
      // (e.g. the flash-reset timeout) don't cause mid-loop splices.
      [...effects].forEach(fn => fn());
      return true;
    },
  }) as T;
  _fx.set(proxy, effects);
  return proxy;
}

/** Register an effect on a reactive store. Runs fn() immediately to seed DOM. */
export function addEffect(store: AnyObj, fn: Effect): () => void {
  const list = _fx.get(store);
  if (!list) throw new Error('[exo] addEffect: target is not a reactive store');
  list.push(fn);
  fn(); // initial run
  return () => { const i = list.indexOf(fn); if (i !== -1) list.splice(i, 1); };
}

// ─── Dot-path reader ──────────────────────────────────────────────────────────
// Resolves "a.b.c" against a plain object. Returns undefined if any key
// in the chain is absent — callers treat undefined as falsy / empty string.

function getPath(obj: AnyObj, path: string): any {
  return path.split('.').reduce((acc: any, key) => acc?.[key], obj);
}

// ─── Global bus state ─────────────────────────────────────────────────────────
//
// busState is a reactive object that lives outside any v-scope tree.
// v-bind-text and v-show fall back to it when no enclosing v-scope covers
// the element. The page script initialises properties and wires handlers
// by importing busState and bus from this module.
//
// Also exposed on window so browser devtools can inspect state and so that
// handler code that can't import the module (e.g. inline scripts) can still
// reach the bus.

export const busState: AnyObj = reactive<AnyObj>({});
export const bus = createCommandBus();

declare global {
  interface Window {
    __exoBus: typeof bus;
    __exoState: typeof busState;
  }
}
window.__exoBus  = bus;
window.__exoState = busState;

// ─── Named scope registry ─────────────────────────────────────────────────────
// Stores element-id → reactive scope so that bus handlers can write to a
// specific section's local state (e.g. trigger a flash animation on the cart
// when an item is added, without coupling Section A to Section B's DOM).
// This is intentionally opt-in: only elements that carry both v-scope and id
// land here.

export const namedScopes = new Map<string, AnyObj>();

// ─── Scope map ────────────────────────────────────────────────────────────────
// Maps element → its own reactive scope. Populated by processScope().
// getScopeFor() walks the DOM upward to find the nearest ancestor scope,
// mirroring how Vue resolves the nearest enclosing component's data.
// Falls back to busState when no v-scope ancestor exists — this means
// bus-managed paths and local scope paths are distinct namespaces.
// A scope-chain fallback (try local → try parent → try bus) would be
// more Vue-like but requires knowing whether a path "belongs" to a scope;
// defer that to v1 when an expression layer makes the binding explicit.

const scopeMap = new WeakMap<Element, AnyObj>();

function getScopeFor(el: Element): AnyObj {
  let node: Element | null = el.parentElement;
  while (node) {
    const store = scopeMap.get(node);
    if (store) return store;
    node = node.parentElement;
  }
  return busState;
}

// ─── Directive processors ─────────────────────────────────────────────────────

function processScope(el: Element): void {
  const raw = el.getAttribute('v-scope');
  if (!raw) return;
  try {
    const store = reactive(JSON.parse(raw) as AnyObj);
    scopeMap.set(el, store);
    if (el.id) namedScopes.set(el.id, store);
  } catch {
    console.warn('[exo] v-scope parse error on', el, '→', raw);
  }
}

function processBindText(el: Element): void {
  const path = el.getAttribute('v-bind-text');
  if (!path) return;
  // If el itself carries v-scope, bind against its own scope;
  // otherwise walk up to the nearest ancestor scope (or busState).
  const store = scopeMap.get(el) ?? getScopeFor(el);
  addEffect(store, () => {
    const val = getPath(store, path);
    el.textContent = val == null ? '' : String(val);
  });
}

function processShow(el: Element): void {
  const path = el.getAttribute('v-show');
  if (!path) return;
  const store = scopeMap.get(el) ?? getScopeFor(el);
  addEffect(store, () => {
    const val = getPath(store, path);
    (el as HTMLElement).style.display = val ? '' : 'none';
  });
}

function processCommand(el: Element): void {
  const action = el.getAttribute('v-command');
  if (!action) return;
  el.addEventListener('click', () => {
    const targetRaw  = el.getAttribute('v-target');
    const payloadRaw = el.getAttribute('v-payload');
    try {
      const target  = targetRaw  ? JSON.parse(targetRaw)  : undefined;
      const payload = payloadRaw ? JSON.parse(payloadRaw) : undefined;
      bus.dispatch(action, target, payload);
    } catch (e) {
      console.error('[exo] dispatch error for action:', action, e);
    }
  });
}

// ─── Scanner ──────────────────────────────────────────────────────────────────
// Walks the DOM once. querySelectorAll returns elements in document order
// (pre-order depth-first), so parent v-scopes are always processed before
// their children — ancestor lookup in getScopeFor is always valid.
//
// Exposed as scan() so callers can re-scan dynamically injected markup,
// though the prototype only uses the DOMContentLoaded trigger.

export function scan(root: Document | Element = document): void {
  root.querySelectorAll('[v-scope]').forEach(el => processScope(el));
  root.querySelectorAll('[v-bind-text]').forEach(el => processBindText(el));
  root.querySelectorAll('[v-show]').forEach(el => processShow(el));
  root.querySelectorAll('[v-command]').forEach(el => processCommand(el));
}

// Module scripts are deferred: they execute after HTML parsing but before
// DOMContentLoaded, so this listener is always registered in time.
document.addEventListener('DOMContentLoaded', () => scan());
