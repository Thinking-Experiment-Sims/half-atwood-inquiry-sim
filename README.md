# Half-Atwood Machine Discovery Simulation

A no-build browser simulation for on-level physics classes studying unbalanced forces.

Students can:
- vary table mass and hanging mass,
- toggle friction on/off and change coefficient `mu`,
- run motion with custom initial velocity,
- view acceleration, tension, friction, and net force live,
- estimate time-to-distance from rest, and
- record comparison trials for class discussion.

The interface is styled strictly in The Thinking Experiment design system (Teal `#0f7e9b` headers, Amber `#d67b19` accents, pure white `#ffffff` background, light mode only) and includes guided discovery prompts aligned to Unit 6 dynamics and AP Physics curricula.

## Features
- **Extended Precision Track:** An extended 3.50 m dynamics track with laser-etched metric markings allowing significant horizontal displacement across the apparatus.
- **Interactive Dragging:** Click and drag the cart directly on the track to set initial position $x_0$.
- **Real-Time Kinematic Vectors:** Live velocity ($\vec{v}$) and acceleration ($\vec{a}$) vector arrows atop the cart to observe magnitude and direction.
- **Free-Body Diagrams:** High-contrast, clean vector force panels for both the table cart and hanging mass with exact magnitudes and subscripts ($F_N$, $F_g$, $F_T$, $F_f$).
- **Opposing Velocity Analysis:** Directly test exam-style claims where velocity and acceleration point in opposite directions.

## Run locally

```bash
python3 -m http.server 8000
```

Open [http://localhost:8000](http://localhost:8000).

## Tests

```bash
npm test
```

## Main files

- `index.html` - simulation UI, KaTeX math integration, and guided discovery tabs
- `styles.css` - The Thinking Experiment light-mode design system and responsive layout
- `src/halfAtwoodApp.js` - UI state, animation loop, canvas rendering, interactive dragging, table records
- `src/halfAtwoodPhysics.js` - frictionless/friction force and motion helpers
- `tests/halfAtwoodPhysics.test.js` - equation and friction behavior checks
