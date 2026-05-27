# EXO

![EXO](assets/exo.png)

Coordinate interactive sections of an Astro page through declarative HTML attributes—with zero component trees and no shared mutable state.

Exo is that event bus, engineered with a clean, declarative HTML flight deck on top. 

It deploys at a razor-thin ~11 kB bundled—loaded exactly once, regardless of how many sectors utilize it.

## The Mission Brief: Overcoming Orbital Decay

Astro launches content flawlessly. But the moment two isolated sectors need to coordinate—a product matrix and a payload summary, or a filter telemetry panel and a results grid—current architectural solutions compromise the integrity of the mission. You are forced to reach for heavy, multi-ton frameworks just to bridge a micro-gap.

- **The Alpine Drift**: Alpine operates well for self-contained, isolated pods. But the moment those pods need to synchronize telemetry, you are forced to deploy $store—a chaotic, global, mutable void where any element can overwrite data at any time. It lacks named trajectories, unified action centers, or deterministic state.

- **The Island Isolation Trap**: Vue Islands offer localized structural integrity, but they are isolated by design—that is why they are fast. Forcing two deep-space islands to communicate means either building a heavy parent containment hull (destroying the island performance boundary entirely) or manually wiring fragile, ad-hoc custom DOM event tethers. Furthermore, booting duplicate runtime engines adds massive dead weight to the launch vehicle.

- **When neither configuration fits**: engineers end up building dangerous, ad-hoc singletons, volatile pub/sub modules, or unstable, custom-rolled event buses. 

## Flight Operations: What It Looks Like

Two sections, different DOM subtrees, zero direct wiring between them.

```html
<!-- Section A: product list. Knows nothing about the cart. -->
<button
  v-command="cartAdd"
  v-target='{"id": 1, "name": "Coffee", "price": 4}'
>Add to cart</button>

<!-- Section B: cart summary. Knows nothing about the products. -->
<p v-show="empty">Your cart is empty.</p>

<span v-bind-text="count">0</span> item(s) —
$<span v-bind-text="total">0.00</span>
```

```ts
import { bus, busState } from './directives';

busState.count = 0;
busState.total = '0.00';
busState.empty = true;

let runningTotal = 0;

bus.register('cartAdd', (cmd) => {
  busState.count  += 1;
  runningTotal    += cmd.target.price;
  busState.total   = runningTotal.toFixed(2);
  busState.empty   = false;
});
```

Sector A dispatches named commands into the void. Sector B reads reactive state from the atmosphere. Exo is the sole communications bridge. Neither sector imports, references, or recognizes the existence of the other.

## Why not Alpine

Alpine is the right vehicle when a single widget is the entire unit of interaction—when state belongs strictly to one element and the only thing writing to it is that local element itself.

When cross-sector coordination is required, Alpine's telemetry breaks down into $store: a global object with no named actions and no single home for side effects. Exo maintains the exact same attribute-level ergonomics—you write native HTML, not complex components—but the write path is fundamentally decoupled. Every mutation is a named command dispatched to a central bus. The handler is the explicit, single flight-deck center for "when this fires, update this state."

## Why not Vue islands

Vue islands are the correct choice when the UI is genuinely complex—deep nested form state, drag-and-drop operations, or components requiring Vue's heavy lifecycle hooks.

The structural seam fractures at coordination. Vue islands are isolated by design. Sharing state between two islands requires wrapping both in a parent island container (rebuilding a rigid component tree) or wiring manual custom DOM events (scattering coordination logic across the codebase). Either way, the island model isn't doing the coordination work—you are.

Exo is designed for missions where you want the HTML to stay as HTML, the sectors to remain fiercely independent, and the coordination logic to live in one explicit, centralized place.

## The CQRS constraint

The core value proposition of Exo is declarative coordination without a component tree. The underlying telemetry bus is what makes this flight path viable.

`v-scope` is read-only after binding. The only write path is `v-command`. Every mutation goes through a named command on a [vapor-chamber](https://github.com/lucianofedericopereira/vapor-chamber) bus. Because the bus is a real vapor-chamber instance — not a thin wrapper — you inherit its plugin system as-is: logging, validation, per-command throttling, and undo callbacks are available today without any extra wiring from this library. vapor-directives uses the bus for in-page coordination. Anything else the bus can do — HTTP transport, WebSocket bridges, cross-tab sync — works through the same bus instance, but those are vapor-chamber's surface, not this library's concern.

The moment you allow direct scope writes, the bus becomes decorative and that inheritance breaks. Some writes go around it; middleware stops applying universally; the handler is no longer the single home for an action's effects.

If you want to handle a click by directly mutating a local reactive variable, Alpine or a thin Vue island is the right tool. The CQRS constraint is the mechanism that makes the coordination model work — it is not negotiable in v0.1, and probably not in v1 either.

---

## When This Mission Tool Stops Fitting

This covers pages with a bounded set of named user actions and reactive sections that listen to state. It is not a general-purpose reactive framework.

You'll know you've outgrown it when handlers start needing to dispatch other commands, when you find yourself reaching for `bus.use(retry(...))` or `bus.use(circuitBreaker(...))` on specific actions, or when a single user action needs to await a network call before updating state. At that point, work directly with vapor-chamber — the bus instance is already there, nothing needs to be replaced.

If the coordination logic itself is the complex part rather than the rendering, a full state library — Pinia, Zustand, XState — will scale further. The right answer at that point is a different tool, not more directives.

---

## Mission Specifications: v0.1

Four directives: `v-scope`, `v-command` (with optional `v-target` / `v-payload`), `v-bind-text`, `v-show`.

Dot-paths only. No expression parser, no `===`, no ternaries. Click events only via `v-command`. No `v-if`, `v-for`, `v-model`. No view transition support. Scopes are seeded from inline JSON and are read-only at runtime.

~150 lines of runtime. ~11 kB bundled including vapor-chamber.

The npm package ships when two or three real projects have used this directive set without the API needing to change. That's the stabilisation criterion, not a calendar.

---

## Launch Parameters & Installation

v0.1 is a single-file drop-in; the npm package is coming when the API stabilises. Copy [`src/directives/index.ts`](src/directives/index.ts) into your project and install the one runtime dependency:

```bash
npm install vapor-chamber
```

In your Astro page's `<script>`:

```ts
import { bus, busState } from '../directives/index.ts';

// Initialise state before DOMContentLoaded fires.
busState.count = 0;
busState.empty = true;

bus.register('cartAdd', (cmd) => {
  busState.count += 1;
  busState.empty  = false;
});
```

The runtime scans the DOM on `DOMContentLoaded` and binds all `v-*` attributes. No configuration, no plugin required.

---

## Author

**Luciano Federico Pereira**

## License

[GNU Lesser General Public License v2.1](LICENSE)
