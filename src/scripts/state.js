// state.js
// Single source of truth for EchoChamber. Every mutation goes through the
// setState helpers below, which merge the patch and notify subscribers so
// the UI can run a predictable render cycle.

const listeners = new Set();

export const TRACK_DEFS = [
    {
        id: "rain",
        label: "Rain",
        src: "/audio/rain.mp3",
        synth: "rain",
    },
    {
        id: "cafe",
        label: "Cafe Noise",
        src: "/audio/cafe.mp3",
        synth: "cafe",
    },
    {
        id: "vinyl",
        label: "Vinyl Crackle",
        src: "/audio/vinyl.mp3",
        synth: "vinyl",
    },
    {
        id: "space",
        label: "Deep Space",
        src: "/audio/space.mp3",
        synth: "space",
    },
    {
        id: "lofi",
        label: "Lo-Fi Beat",
        src: "/audio/lofi.mp3",
        synth: "lofi",
    },
];

function initialTrackState() {
    const tracks = {};
    TRACK_DEFS.forEach((t) => {
        tracks[t.id] = {
            id: t.id,
            label: t.label,
            playing: false,
            volume: 0.6,
            pan: 0,
            loadState: "idle", // idle | loading | ready | error
            usingFallback: false,
        };
    });
    return tracks;
}

export const state = {
    unlocked: false,
    tracks: initialTrackState(),
    master: {
        filterEnabled: false,
        filterFreq: 1200,
        delayEnabled: false,
        delayTime: 0.32,
        delayFeedback: 0.35,
        db: -Infinity,
        elapsedSeconds: 0,
    },
    visualizer: {
        theme: "lime", // 'lime' | 'cyan'
    },
    toasts: [],
};

export function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
}

export function setState(patch) {
    Object.assign(state, patch);
    emit();
}

export function setTrackState(trackId, patch) {
    if (!state.tracks[trackId]) return;
    Object.assign(state.tracks[trackId], patch);
    emit();
}

export function setMasterState(patch) {
    Object.assign(state.master, patch);
    emit();
}

let toastSeq = 0;
export function pushToast(message, type = "info") {
    const id = ++toastSeq;
    state.toasts = [...state.toasts, { id, message, type }];
    emit();
    return id;
}

export function removeToast(id) {
    state.toasts = state.toasts.filter((t) => t.id !== id);
    emit();
}

function emit() {
    listeners.forEach((fn) => fn(state));
}
