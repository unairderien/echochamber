// audioEngine.js
// Owns the Web Audio graph: per-track source -> gain -> stereo panner -> master bus,
// then master bus -> lowpass filter -> analyser -> destination, with a parallel
// delay (echo) send. Also generates procedural fallback buffers so the app is
// fully functional even when the placeholder /assets/audio/*.mp3 files 404.

import {
    TRACK_DEFS,
    pushToast,
    setMasterState,
    setTrackState,
} from "./state.js";

class AudioEngine {
    constructor() {
        this.ctx = null;
        this.masterGain = null;
        this.filterNode = null;
        this.delayNode = null;
        this.delayFeedbackGain = null;
        this.delayWetGain = null;
        this.analyser = null;
        this.tracks = new Map(); // id -> { source, gain, panner, buffer }
        this._dbInterval = null;
        this._clockInterval = null;
        this._startTime = 0;
    }

    isReady() {
        return !!this.ctx;
    }

    async init() {
        if (this.ctx) return;
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) {
            pushToast(
                "Web Audio API is not supported in this browser.",
                "error",
            );
            throw new Error("no-audio-context");
        }

        this.ctx = new Ctx();

        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = 0.9;

        this.filterNode = this.ctx.createBiquadFilter();
        this.filterNode.type = "lowpass";
        this.filterNode.frequency.value = 18000; // effectively bypassed until enabled
        this.filterNode.Q.value = 0.7;

        this.delayNode = this.ctx.createDelay(2.0);
        this.delayNode.delayTime.value = 0.32;
        this.delayFeedbackGain = this.ctx.createGain();
        this.delayFeedbackGain.gain.value = 0.35;
        this.delayWetGain = this.ctx.createGain();
        this.delayWetGain.gain.value = 0; // starts disabled

        this.analyser = this.ctx.createAnalyser();
        this.analyser.fftSize = 1024;
        this.analyser.smoothingTimeConstant = 0.82;

        try {
            this.masterGain.connect(this.filterNode);
            this.filterNode.connect(this.analyser);
            this.filterNode.connect(this.delayNode);
            this.delayNode.connect(this.delayFeedbackGain);
            this.delayFeedbackGain.connect(this.delayNode);
            this.delayNode.connect(this.delayWetGain);
            this.delayWetGain.connect(this.analyser);
            this.analyser.connect(this.ctx.destination);
        } catch (err) {
            pushToast("Audio routing failed to initialize.", "error");
            throw err;
        }

        this._startTime = this.ctx.currentTime;
        this._startClock();
        this._startDbMeter();
    }

    _startClock() {
        clearInterval(this._clockInterval);
        this._clockInterval = setInterval(() => {
            if (!this.ctx) return;
            const elapsed = Math.floor(this.ctx.currentTime - this._startTime);
            setMasterState({ elapsedSeconds: elapsed });
        }, 1000);
    }

    _startDbMeter() {
        const data = new Uint8Array(this.analyser.fftSize);
        clearInterval(this._dbInterval);
        this._dbInterval = setInterval(() => {
            if (!this.analyser) return;
            this.analyser.getByteTimeDomainData(data);
            let sumSquares = 0;
            for (let i = 0; i < data.length; i++) {
                const v = (data[i] - 128) / 128;
                sumSquares += v * v;
            }
            const rms = Math.sqrt(sumSquares / data.length);
            const db = rms > 0 ? 20 * Math.log10(rms) : -Infinity;
            setMasterState({ db: Number.isFinite(db) ? db : -60 });
        }, 200);
    }

    getAnalyser() {
        return this.analyser;
    }

    async loadTrack(trackId) {
        const def = TRACK_DEFS.find((t) => t.id === trackId);
        if (!def || !this.ctx) return;
        setTrackState(trackId, { loadState: "loading" });

        let buffer = null;
        let usingFallback = false;

        try {
            const res = await fetch(def.src);
            if (!res.ok) throw new Error("network");
            const arrayBuffer = await res.arrayBuffer();
            buffer = await this.ctx.decodeAudioData(arrayBuffer);
        } catch (err) {
            usingFallback = true;
            try {
                buffer = this._generateFallbackBuffer(def.synth);
            } catch (genErr) {
                buffer = null;
            }
        }

        if (!buffer) {
            setTrackState(trackId, { loadState: "error" });
            pushToast(`Couldn't load audio for "${def.label}".`, "error");
            return;
        }

        const entry = this.tracks.get(trackId) || {};
        entry.buffer = buffer;
        this.tracks.set(trackId, entry);

        setTrackState(trackId, { loadState: "ready", usingFallback });
        if (usingFallback) {
            pushToast(
                `"${def.label}" is using a generated soundscape (asset unavailable).`,
                "info",
            );
        }
    }

    _ensureTrackNodes(trackId) {
        const entry = this.tracks.get(trackId);
        if (!entry) return null;
        if (!entry.gain) {
            entry.gain = this.ctx.createGain();
            entry.gain.gain.value = 0.6;
            entry.panner = this.ctx.createStereoPanner
                ? this.ctx.createStereoPanner()
                : null;
            if (entry.panner) {
                entry.gain.connect(entry.panner);
                entry.panner.connect(this.masterGain);
            } else {
                entry.gain.connect(this.masterGain);
            }
        }
        return entry;
    }

    playTrack(trackId, volume, pan) {
        const entry = this._ensureTrackNodes(trackId);
        if (!entry || !entry.buffer) return;
        this.stopTrackSource(trackId);

        const source = this.ctx.createBufferSource();
        source.buffer = entry.buffer;
        source.loop = true;
        source.connect(entry.gain);
        entry.gain.gain.setTargetAtTime(volume, this.ctx.currentTime, 0.05);
        if (entry.panner)
            entry.panner.pan.setTargetAtTime(pan, this.ctx.currentTime, 0.05);
        source.start();
        entry.source = source;
    }

    stopTrackSource(trackId) {
        const entry = this.tracks.get(trackId);
        if (entry && entry.source) {
            try {
                entry.source.stop();
            } catch (err) {
                // already stopped, nothing to clean up
            }
            entry.source.disconnect();
            entry.source = null;
        }
    }

    setVolume(trackId, volume) {
        const entry = this.tracks.get(trackId);
        if (entry && entry.gain) {
            entry.gain.gain.setTargetAtTime(volume, this.ctx.currentTime, 0.05);
        }
    }

    setPan(trackId, pan) {
        const entry = this.tracks.get(trackId);
        if (entry && entry.panner) {
            entry.panner.pan.setTargetAtTime(pan, this.ctx.currentTime, 0.05);
        }
    }

    setFilterEnabled(enabled) {
        if (!this.filterNode) return;
        const target = enabled ? 1200 : 18000;
        this.filterNode.frequency.setTargetAtTime(
            target,
            this.ctx.currentTime,
            0.15,
        );
    }

    setFilterFreq(freq) {
        if (!this.filterNode) return;
        this.filterNode.frequency.setTargetAtTime(
            freq,
            this.ctx.currentTime,
            0.05,
        );
    }

    setDelayEnabled(enabled) {
        if (!this.delayWetGain) return;
        this.delayWetGain.gain.setTargetAtTime(
            enabled ? 0.35 : 0,
            this.ctx.currentTime,
            0.15,
        );
    }

    setDelayFeedback(value) {
        if (!this.delayFeedbackGain) return;
        this.delayFeedbackGain.gain.setTargetAtTime(
            value,
            this.ctx.currentTime,
            0.05,
        );
    }

    setDelayTime(value) {
        if (!this.delayNode) return;
        this.delayNode.delayTime.setTargetAtTime(
            value,
            this.ctx.currentTime,
            0.05,
        );
    }

    destroy() {
        clearInterval(this._dbInterval);
        clearInterval(this._clockInterval);
        this.tracks.forEach((_, id) => this.stopTrackSource(id));
    }

    // --- Procedural fallback synthesis --------------------------------------
    // Produces short, loopable stereo buffers approximating each ambient sound
    // so the mixer is fully audible without shipping real audio assets.

    _generateFallbackBuffer(kind) {
        const duration = kind === "lofi" ? 2 : 6;
        const sampleRate = this.ctx.sampleRate;
        const length = Math.floor(sampleRate * duration);
        const buffer = this.ctx.createBuffer(2, length, sampleRate);

        for (let ch = 0; ch < 2; ch++) {
            const data = buffer.getChannelData(ch);
            switch (kind) {
                case "rain":
                    this._fillRain(data, sampleRate);
                    break;
                case "cafe":
                    this._fillCafe(data, sampleRate);
                    break;
                case "vinyl":
                    this._fillVinyl(data, sampleRate);
                    break;
                case "space":
                    this._fillSpace(data, sampleRate);
                    break;
                case "lofi":
                    this._fillLofi(data, sampleRate);
                    break;
                default:
                    this._fillRain(data, sampleRate);
            }
        }
        return buffer;
    }

    _fillRain(data, sampleRate) {
        let lp = 0;
        for (let i = 0; i < data.length; i++) {
            const white = Math.random() * 2 - 1;
            lp += (white - lp) * 0.18;
            const jitter =
                0.85 + 0.15 * Math.sin(i * 0.0007) + Math.random() * 0.06;
            data[i] = lp * 0.6 * jitter;
        }
    }

    _fillCafe(data, sampleRate) {
        let brown = 0;
        for (let i = 0; i < data.length; i++) {
            const white = Math.random() * 2 - 1;
            brown = (brown + 0.02 * white) / 1.02;
            const sway =
                0.6 +
                0.4 *
                    Math.sin(
                        (i / sampleRate) * 0.5 +
                            Math.sin((i / sampleRate) * 0.13),
                    );
            data[i] = brown * 3.2 * sway * 0.5;
        }
    }

    _fillVinyl(data, sampleRate) {
        for (let i = 0; i < data.length; i++) {
            let sample = (Math.random() * 2 - 1) * 0.02;
            if (Math.random() < 0.0009) {
                sample += (Math.random() * 2 - 1) * 0.7;
            }
            data[i] = sample;
        }
    }

    _fillSpace(data, sampleRate) {
        let smooth = 0;
        for (let i = 0; i < data.length; i++) {
            const t = i / sampleRate;
            const drone =
                Math.sin(2 * Math.PI * 55 * t) * 0.18 +
                Math.sin(2 * Math.PI * 82.5 * t) * 0.08;
            const white = Math.random() * 2 - 1;
            smooth += (white - smooth) * 0.005;
            data[i] = drone + smooth * 0.5;
        }
    }

    _fillLofi(data, sampleRate) {
        const bpm = 78;
        const beatLen = (60 / bpm) * sampleRate;
        const halfBeat = beatLen / 2;
        for (let i = 0; i < data.length; i++) {
            let sample = 0;
            const posInBeat = i % Math.floor(beatLen);
            if (posInBeat < sampleRate * 0.12) {
                const t = posInBeat / sampleRate;
                const env = Math.exp(-t * 22);
                sample += Math.sin(2 * Math.PI * 60 * t) * env * 0.9;
            }
            const posInHalf = i % Math.floor(halfBeat);
            if (posInHalf < sampleRate * 0.02) {
                const t = posInHalf / sampleRate;
                const env = Math.exp(-t * 90);
                sample += (Math.random() * 2 - 1) * env * 0.25;
            }
            data[i] = sample * 0.7;
        }
    }
}

export const audioEngine = new AudioEngine();
