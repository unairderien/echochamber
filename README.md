# EchoChamber

An ambient audio mixer designed for focus, sleep, and deep work. Craft immersive soundscapes from carefully tuned procedurally-generated and sampled ambient sources, complete with real-time frequency visualization and sophisticated master effects.

---

## Project Concept

EchoChamber is a web-based ambient mixing studio that lets users layer multiple ambient soundscapes like rain, café ambience, vinyl, deep space, lo-fi beats and shape them in real-time with intuitive per-track and master-level controls. The application prioritizes **musical experience over feature bloat**, providing essential tools (volume, pan, frequency filtering, spatial effects) without overwhelming the user interface.

The design philosophy centers on what matters for ambient music: subtle, smooth interactions; responsive real-time feedback; and the auditory space to shift focus away from the interface itself.

---

## Live Demo

Experience EchoChamber now: **[https://echochamber-unairderien.vercel.app](https://echochamber-unairderien.vercel.app)**

---

## Architecture & Design Decisions

### Technology Stack

**EchoChamber is built entirely with Vanilla JavaScript and the Web Audio API**, deliberately avoiding frameworks. This choice yields a codebase that is:

- **Transparent**: No abstraction layers obscure how the browser's audio graph is wired or how state flows through the UI.
- **Performant**: Direct DOM manipulation and efficient event delegation eliminate overhead.
- **Maintainable**: All dependencies are explicit and few (only Vite for bundling/dev server).

### Module Organization

The project uses **ES6 Modules** to maintain clear separation of concerns:

- **`state.js:`** Centralized, single-source-of-truth state management. All mutations flow through `setState()`, `setTrackState()`, and `setMasterState()` helpers. A lightweight pub-sub system notifies subscribers (the render function) of changes, enabling predictable, testable state mutations and UI synchronization.

- **`audioEngine.js:`** Encapsulates the Web Audio API graph: per-track sources, gain nodes, stereo panners, a master gain stage, lowpass filter, and a parallel delay line with feedback. Manages audio loading, playback, parameter automation, and critically-procedural synthesis fallback.

- **`visualizer.js:`** A canvas-based frequency analyzer. Uses `AnalyserNode` to extract real-time frequency data, renders high-DPI aware bars, and intelligently pauses its animation loop when no audio is playing.

- **`app.js:`** The orchestrator. Constructs the DOM once (track cards, master controls), wires delegated event listeners on container elements, subscribes to state changes, and triggers the render cycle. Keeps the DOM layer thin and reactive.

### State Management Pattern

Rather than importing and mutating state directly, all components communicate state changes through named helpers:

```javascript
setTrackState("rain", { playing: true, volume: 0.75 });
setMasterState({ filterEnabled: true, db: -12.4 });
subscribe((newState) => render(newState));
```

This pattern ensures:

- **Auditability**: Every state mutation is explicit and traceable.
- **Decoupling**: UI components don't directly reach into state; they dispatch actions.
- **Scalability**: Adding new pieces of state requires only updating the initial state object and the corresponding helper function.

### Event Delegation

Rather than attaching listeners to dozens of input elements, the app uses a single delegated event listener on each major container (`tracks-panel`, `master-panel`). Event handlers inspect `event.target.dataset.action` to determine intent, keeping the DOM in sync with state by re-rendering on each state change.

---

## Features

### Five Curated Ambient Tracks

Each track offers **smooth, independent control** of volume and stereo pan, allowing users to build rich, asymmetrical soundscapes:

- **Rain:** Layered brown noise with subtle jitter, evoking gentle rainfall.
- **Café Noise:** Warmer, lower-frequency ambience approximating crowded café chatter.
- **Vinyl Crackle:** Sparse clicks and pops reminiscent of vinyl playback.
- **Deep Space:** Droning oscillators with sparse noise, evoking vast emptiness.
- **Lo-Fi Beat:** A subtle, looping rhythmic element for focus sessions.

### Per-Track Controls

- **Volume:** Smooth, exponential ramping (0–100).
- **Pan:** Stereo positioning from −100 (hard left) to +100 (hard right).
- **Status Indicator:** Visual feedback (Idle, Loading, Ready, Error, Fallback).

### Master Effects Panel

**Muffled (Lowpass Filter)**

- Toggle to darken the overall mix by cutting high frequencies.
- Cutoff frequency slider (200 Hz – 4 kHz) for fine control over the filtering curve.
- Smooth parameter ramping prevents audible clicks or zipper noise.

**Echo (Delay)**

- Parallel delay send with feedback, creating spatial depth.
- Adjustable delay time and feedback ratio for subtle or pronounced hall-like reflections.

### Real-Time Visualizer

A **high-performance Canvas-based frequency analyzer** renders the spectral content of the master output in real-time:

- **Frequency bars:** 55 bins of the AnalyserNode's FFT, scaled to the canvas height with smooth alpha blending.
- **Radial glow effect:** A subtle radial gradient backdrop that reacts to the current frequency content.
- **High-DPI awareness:** Automatically scales canvas pixels to device pixel ratio for crisp rendering on retina and ultra-wide displays.
- **Intelligent loop management:** The visualizer's animation loop pauses when no audio is playing, reducing CPU and GPU load.

### Session Monitoring

Live readouts in the header track:

- **Master dB:** Real-time RMS level metering of the output bus.
- **Active Tracks:** Count of currently playing sources (e.g., "2 / 5").
- **Session Timer:** Elapsed time since audio engine initialization.

---

## Technical Highlights: Procedural Audio Synthesis Fallback

### Problem

Real audio assets (MP3 files) may fail to load due to network errors, incorrect file paths, or server misconfiguration. A traditional app would display an error and become unusable.

### Solution: Sophisticated Procedural Synthesis

EchoChamber generates **convincing synthetic approximations on the fly** so the mixer remains fully functional and sonically coherent, even when assets are unavailable. Rather than silence, users hear procedurally-generated soundscapes that capture the character of each intended sound.

### Implementation

The `audioEngine.js` module includes five generator functions that construct loopable stereo buffers:

**`_fillRain()`:** Brown noise with low-pass smoothing and jitter

```javascript
// White noise passed through a low-pass filter (alpha-blending approach)
// produces the characteristic "whooshing" of rain without sampling real audio
```

**`_fillCafe()`:** Brownian motion with amplitude modulation

```javascript
// Brown noise (integrated white noise) with slow, organic sway patterns
// mimics the chaotic yet coherent nature of human conversation
```

**`_fillVinyl()`:** Sparse impulse noise

```javascript
// Mostly silent with rare, random clicks at high amplitude
// captures the aesthetic of aged vinyl without sampling actual crackle
```

**`_fillSpace()`:** Sine-wave oscillators + noise blend

```javascript
// Fundamental tones (55 Hz, 82.5 Hz) + smoothed white noise
// evokes the resonance of vast, empty space through harmonic content
```

**`_fillLofi()`:** Rhythm-modulated colored noise

```javascript
// Noise envelope shaped by low-frequency oscillators
// suggests the subtle pulse of lo-fi production without a traditional beat
```

### Quality & Musicality

These generators are not naive; they employ:

- **Frequency shaping** (brown noise, lowpass filtering) to avoid harsh high frequencies.
- **Amplitude modulation** to create organic variance and sustain listener interest.
- **Oscillator fundamentals** (sine waves) to anchor certain sounds in harmonic space.
- **Jitter and stochasticity** to break up artificial periodicity and aliasing.

The result is that users never experience complete failure. Even if assets fail to load, the UI remains responsive, and the soundscape is genuinely usable and musically coherent.

### User Feedback

When a fallback is activated, a subtle toast notification informs the user:

> "Rain" is using a generated soundscape (asset unavailable).

This transparency maintains trust and explains any subtle differences in sound character.

---

## Quick Start

### Prerequisites

- **Node.js** 16+ and npm (or yarn/pnpm)

### Setup & Development

1. **Clone or unzip the project:**

    ```bash
    cd echochamber
    ```

2. **Install dependencies:**

    ```bash
    npm install
    ```

3. **Start the dev server:**

    ```bash
    npm run dev
    ```

    The Vite dev server will print a local URL (typically `http://localhost:5173`). Open it in your browser.

4. **Build for production:**

    ```bash
    npm run build
    ```

    Outputs optimized, minified assets to the `dist/` directory.

5. **Preview the production build locally:**
    ```bash
    npm run preview
    ```

### Browser Support

EchoChamber requires:

- **Web Audio API** (Chrome, Edge, Firefox, Safari 14.1+)
- **Canvas API** for visualization
- **ResizeObserver** for DPI-aware canvas scaling (polyfills available if needed)

---

## Code Structure

```
echochamber/
├── index.html              # Entry point; unlock overlay, header, main layout
├── package.json            # Vite + project metadata
├── public/
│   └── audio/              # Ambient track files (optional; fallback synthesis ensures functionality)
├── src/
│   ├── style.css           # Responsive, minimalist UI styles
│   └── scripts/
│       ├── app.js          # Orchestrator; DOM construction & event delegation
│       ├── audioEngine.js  # Web Audio graph, synthesis, effects
│       ├── state.js        # Centralized state + pub-sub
│       └── visualizer.js   # Canvas frequency renderer
└── dist/                   # (Generated on build) Production assets
```

---

## Design Philosophy

**Clarity Over Cleverness:** The codebase prioritizes readability and directness. No decorators, proxies, or meta-programming tricks; just clear, linear code that explains itself.

**Graceful Degradation:** Audio assets fail silently; the UI fills in with procedural synthesis. Network hiccups don't break the experience.

**Minimal Dependencies:** Only Vite for tooling. Everything else is native browser APIs, ensuring the code remains understandable and maintainable for years.

**Audience-Centric Design:** Controls are discoverable, feedback is immediate, and the visual design recedes so users focus on listening, not the interface.

---

## Performance Notes

- **Event Delegation**: Single listener per container eliminates listener bloat.
- **Efficient Rendering**: The render cycle is only triggered on state changes, not on every frame.
- **Canvas Optimization**: ResizeObserver + requestAnimationFrame pauses when inactive.
- **Audio Parameter Ramping**: Exponential target-time ramping prevents audible artifacts and clicks.
- **Memory**: Audio sources are properly stopped and disconnected to prevent leaks.

---

## Future Enhancements (Possible)

- Preset saving/loading (localStorage-backed session management).
- Frequency-range-specific volume automation (EQ per track).
- Customizable fallback synthesis parameters.
- Keyboard shortcuts for accessibility.
- Theme persistence across sessions.
