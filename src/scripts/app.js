// app.js
// Orchestrator. Builds the track/master DOM once, wires delegated event
// listeners on the parent containers, and re-renders whenever state changes.

import { audioEngine } from "./audioEngine.js";
import {
    removeToast,
    setMasterState,
    setState,
    setTrackState,
    state,
    subscribe,
    TRACK_DEFS,
} from "./state.js";
import { Visualizer } from "./visualizer.js";

const els = {
    overlay: document.getElementById("unlock-overlay"),
    enterBtn: document.getElementById("enter-btn"),
    tracksPanel: document.getElementById("tracks-panel"),
    masterPanel: document.getElementById("master-panel"),
    toastContainer: document.getElementById("toast-container"),
    dbReadout: document.getElementById("db-readout"),
    timeReadout: document.getElementById("time-readout"),
    activeReadout: document.getElementById("active-readout"),
    canvas: document.getElementById("visualizer-canvas"),
};

const visualizer = new Visualizer(els.canvas);
const trackCardRefs = new Map(); // trackId -> { root, volumeInput, panInput, toggleBtn, statusEl }

buildTrackCards();
buildMasterControls();
wireEvents();
subscribe(render);
render(state);

// --- DOM construction -------------------------------------------------------

function buildTrackCards() {
    const frag = document.createDocumentFragment();
    TRACK_DEFS.forEach((def) => {
        const card = document.createElement("article");
        card.className = "track-card";
        card.dataset.trackId = def.id;
        card.dataset.loadState = "idle";

        card.innerHTML = `
      <div class="track-card__skeleton" aria-hidden="true"></div>
      <div class="track-card__body">
        <div class="track-card__header">
          <h3 class="track-card__title">${def.label}</h3>
          <button class="track-toggle" type="button" data-action="toggle-track" aria-pressed="false" aria-label="Toggle ${def.label}">
            <span class="track-toggle__dot"></span>
          </button>
        </div>
        <label class="control-row">
          <span class="control-row__label">Volume</span>
          <input type="range" min="0" max="100" value="60" data-action="set-volume" class="slider" aria-label="${def.label} volume" />
        </label>
        <label class="control-row">
          <span class="control-row__label">Pan</span>
          <input type="range" min="-100" max="100" value="0" data-action="set-pan" class="slider slider--pan" aria-label="${def.label} pan" />
        </label>
        <p class="track-card__status" data-role="status">Idle</p>
      </div>
    `;

        frag.appendChild(card);
        trackCardRefs.set(def.id, {
            root: card,
            volumeInput: card.querySelector('[data-action="set-volume"]'),
            panInput: card.querySelector('[data-action="set-pan"]'),
            toggleBtn: card.querySelector('[data-action="toggle-track"]'),
            statusEl: card.querySelector('[data-role="status"]'),
        });
    });
    els.tracksPanel.appendChild(frag);
}

function buildMasterControls() {
    els.masterPanel.innerHTML = `
    <div class="master-effect">
      <div class="master-effect__header">
        <span class="control-row__label">Muffled (Lowpass)</span>
        <button class="track-toggle" type="button" data-action="toggle-filter" aria-pressed="false" aria-label="Toggle lowpass filter">
          <span class="track-toggle__dot"></span>
        </button>
      </div>
      <label class="control-row">
        <span class="control-row__label">Cutoff</span>
        <input type="range" min="200" max="4000" value="1200" data-action="set-filter-freq" class="slider" aria-label="Filter cutoff frequency" />
      </label>
    </div>
    <div class="master-effect">
      <div class="master-effect__header">
        <span class="control-row__label">Echo (Delay)</span>
        <button class="track-toggle" type="button" data-action="toggle-delay" aria-pressed="false" aria-label="Toggle delay effect">
          <span class="track-toggle__dot"></span>
        </button>
      </div>
      <label class="control-row">
        <span class="control-row__label">Feedback</span>
        <input type="range" min="0" max="80" value="35" data-action="set-delay-feedback" class="slider" aria-label="Delay feedback amount" />
      </label>
    </div>
    <div class="master-effect master-effect--theme">
      <span class="control-row__label">Visualizer Theme</span>
      <div class="theme-switch">
        <button type="button" data-action="set-theme" data-theme="lime" class="theme-switch__btn is-active">Lime</button>
        <button type="button" data-action="set-theme" data-theme="cyan" class="theme-switch__btn">Cyan</button>
      </div>
    </div>
  `;
}

// --- Event wiring (delegated on parent containers) --------------------------

function wireEvents() {
    els.enterBtn.addEventListener("click", onEnter);

    els.tracksPanel.addEventListener("click", (e) => {
        const btn = e.target.closest('[data-action="toggle-track"]');
        if (!btn) return;
        const card = e.target.closest("[data-track-id]");
        onToggleTrack(card.dataset.trackId);
    });

    els.tracksPanel.addEventListener("input", (e) => {
        const card = e.target.closest("[data-track-id]");
        if (!card) return;
        const trackId = card.dataset.trackId;
        if (e.target.dataset.action === "set-volume") {
            const volume = Number(e.target.value) / 100;
            setTrackState(trackId, { volume });
            audioEngine.setVolume(trackId, volume);
        } else if (e.target.dataset.action === "set-pan") {
            const pan = Number(e.target.value) / 100;
            setTrackState(trackId, { pan });
            audioEngine.setPan(trackId, pan);
        }
    });

    els.masterPanel.addEventListener("click", (e) => {
        const themeBtn = e.target.closest('[data-action="set-theme"]');
        if (themeBtn) {
            setState({
                visualizer: {
                    ...state.visualizer,
                    theme: themeBtn.dataset.theme,
                },
            });
            return;
        }
        const filterBtn = e.target.closest('[data-action="toggle-filter"]');
        if (filterBtn) {
            const enabled = !state.master.filterEnabled;
            setMasterState({ filterEnabled: enabled });
            audioEngine.setFilterEnabled(enabled);
            return;
        }
        const delayBtn = e.target.closest('[data-action="toggle-delay"]');
        if (delayBtn) {
            const enabled = !state.master.delayEnabled;
            setMasterState({ delayEnabled: enabled });
            audioEngine.setDelayEnabled(enabled);
        }
    });

    els.masterPanel.addEventListener("input", (e) => {
        if (e.target.dataset.action === "set-filter-freq") {
            const freq = Number(e.target.value);
            setMasterState({ filterFreq: freq });
            if (state.master.filterEnabled) audioEngine.setFilterFreq(freq);
        } else if (e.target.dataset.action === "set-delay-feedback") {
            const fb = Number(e.target.value) / 100;
            setMasterState({ delayFeedback: fb });
            audioEngine.setDelayFeedback(fb);
        }
    });

    window.addEventListener("beforeunload", () => {
        audioEngine.destroy();
        visualizer.destroy();
    });
}

// --- Actions ------------------------------------------------------------

async function onEnter() {
    els.enterBtn.disabled = true;
    els.enterBtn.textContent = "Initializing…";
    try {
        await audioEngine.init();
        visualizer.setAnalyser(audioEngine.getAnalyser());
        setState({ unlocked: true });
        els.overlay.classList.add("is-hidden");
        setTimeout(() => els.overlay.remove(), 500);

        TRACK_DEFS.forEach((def) => audioEngine.loadTrack(def.id));
    } catch (err) {
        els.enterBtn.disabled = false;
        els.enterBtn.textContent = "Enter Soundscape";
    }
}

async function onToggleTrack(trackId) {
    const track = state.tracks[trackId];
    if (!track) return;

    if (track.loadState === "idle" || track.loadState === "error") {
        await audioEngine.loadTrack(trackId);
    }

    const current = state.tracks[trackId];
    if (current.loadState !== "ready") return;

    const willPlay = !current.playing;
    if (willPlay) {
        audioEngine.playTrack(trackId, current.volume, current.pan);
    } else {
        audioEngine.stopTrackSource(trackId);
    }
    setTrackState(trackId, { playing: willPlay });
    syncVisualizerActivity();
}

function syncVisualizerActivity() {
    const anyPlaying = Object.values(state.tracks).some((t) => t.playing);
    if (anyPlaying) visualizer.start();
    else visualizer.stop();
}

// --- Render ---------------------------------------------------------------

function render(s) {
    TRACK_DEFS.forEach((def) => {
        const refs = trackCardRefs.get(def.id);
        const t = s.tracks[def.id];
        if (!refs || !t) return;

        refs.root.dataset.loadState = t.loadState;
        refs.root.classList.toggle("is-playing", t.playing);
        refs.toggleBtn.setAttribute("aria-pressed", String(t.playing));

        if (document.activeElement !== refs.volumeInput) {
            refs.volumeInput.value = String(Math.round(t.volume * 100));
        }
        if (document.activeElement !== refs.panInput) {
            refs.panInput.value = String(Math.round(t.pan * 100));
        }

        let statusText = "Idle — tap to load";
        if (t.loadState === "loading") statusText = "Loading…";
        else if (t.loadState === "error")
            statusText = "Failed to load — tap to retry";
        else if (t.loadState === "ready")
            statusText = t.playing ? "Playing" : "Ready";
        if (t.loadState === "ready" && t.usingFallback)
            statusText += " (generated)";
        refs.statusEl.textContent = statusText;
    });

    const filterBtn = els.masterPanel.querySelector(
        '[data-action="toggle-filter"]',
    );
    const delayBtn = els.masterPanel.querySelector(
        '[data-action="toggle-delay"]',
    );
    filterBtn.setAttribute("aria-pressed", String(s.master.filterEnabled));
    delayBtn.setAttribute("aria-pressed", String(s.master.delayEnabled));
    els.masterPanel
        .querySelectorAll('[data-action="set-theme"]')
        .forEach((btn) =>
            btn.classList.toggle(
                "is-active",
                btn.dataset.theme === s.visualizer.theme,
            ),
        );

    visualizer.setTheme(s.visualizer.theme);

    els.dbReadout.textContent =
        s.master.db === -Infinity ? "−∞ dB" : `${s.master.db.toFixed(1)} dB`;
    els.timeReadout.textContent = formatTime(s.master.elapsedSeconds);
    const activeCount = Object.values(s.tracks).filter((t) => t.playing).length;
    els.activeReadout.textContent = `${activeCount} / ${TRACK_DEFS.length}`;

    renderToasts(s.toasts);
}

function renderToasts(toasts) {
    const existingIds = new Set(
        Array.from(els.toastContainer.children).map((el) =>
            Number(el.dataset.toastId),
        ),
    );
    const currentIds = new Set(toasts.map((t) => t.id));

    Array.from(els.toastContainer.children).forEach((el) => {
        if (!currentIds.has(Number(el.dataset.toastId))) el.remove();
    });

    toasts.forEach((t) => {
        if (existingIds.has(t.id)) return;
        const el = document.createElement("div");
        el.className = `toast toast--${t.type}`;
        el.dataset.toastId = String(t.id);
        el.textContent = t.message;
        els.toastContainer.appendChild(el);
        setTimeout(() => {
            el.classList.add("is-leaving");
            setTimeout(() => removeToast(t.id), 300);
        }, 4000);
    });
}

function formatTime(totalSeconds) {
    const m = Math.floor(totalSeconds / 60)
        .toString()
        .padStart(2, "0");
    const s = Math.floor(totalSeconds % 60)
        .toString()
        .padStart(2, "0");
    return `${m}:${s}`;
}
