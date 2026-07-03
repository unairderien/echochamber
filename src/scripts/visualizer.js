// visualizer.js
// Canvas-based frequency visualizer driven by an AnalyserNode. Scales for
// high-DPI displays and stops its rAF loop whenever nothing is playing.

const THEMES = {
    lime: { accent: "#ccff00", accentSoft: "rgba(204, 255, 0, 0.15)" },
    cyan: { accent: "#00f0ff", accentSoft: "rgba(0, 240, 255, 0.15)" },
};

export class Visualizer {
    constructor(canvas) {
        this.canvas = canvas;
        this.ctx2d = canvas.getContext("2d");
        this.analyser = null;
        this.rafId = null;
        this.theme = "lime";
        this.freqData = null;
        this.width = 0;
        this.height = 0;

        this._resizeObserver = new ResizeObserver(() => this._resize());
        this._resizeObserver.observe(canvas);
        this._resize();
    }

    setAnalyser(analyser) {
        this.analyser = analyser;
        this.freqData = new Uint8Array(analyser.frequencyBinCount);
    }

    setTheme(theme) {
        this.theme = THEMES[theme] ? theme : "lime";
    }

    _resize() {
        const dpr = window.devicePixelRatio || 1;
        const rect = this.canvas.getBoundingClientRect();
        this.canvas.width = Math.max(1, Math.floor(rect.width * dpr));
        this.canvas.height = Math.max(1, Math.floor(rect.height * dpr));
        this.ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
        this.width = rect.width;
        this.height = rect.height;
        if (!this.rafId) this._drawIdle();
    }

    start() {
        if (this.rafId) return;
        const loop = () => {
            this._draw();
            this.rafId = requestAnimationFrame(loop);
        };
        this.rafId = requestAnimationFrame(loop);
    }

    stop() {
        if (this.rafId) {
            cancelAnimationFrame(this.rafId);
            this.rafId = null;
        }
        this._drawIdle();
    }

    _draw() {
        if (!this.analyser || !this.freqData) {
            this._drawIdle();
            return;
        }
        this.analyser.getByteFrequencyData(this.freqData);
        const { accent, accentSoft } = THEMES[this.theme];
        const ctx = this.ctx2d;
        const w = this.width;
        const h = this.height;

        ctx.clearRect(0, 0, w, h);

        const glow = ctx.createRadialGradient(
            w / 2,
            h / 2,
            0,
            w / 2,
            h / 2,
            Math.max(w, h) / 1.4,
        );
        glow.addColorStop(0, accentSoft);
        glow.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, w, h);

        const bins = this.freqData.length;
        const usable = Math.floor(bins * 0.55);
        const barWidth = w / usable;
        ctx.fillStyle = accent;
        for (let i = 0; i < usable; i++) {
            const v = this.freqData[i] / 255;
            const barHeight = v * h * 0.75;
            const x = i * barWidth;
            ctx.globalAlpha = 0.25 + v * 0.6;
            ctx.fillRect(
                x,
                h - barHeight,
                Math.max(1, barWidth - 1),
                barHeight,
            );
        }
        ctx.globalAlpha = 1;

        ctx.beginPath();
        ctx.strokeStyle = accent;
        ctx.lineWidth = 1.5;
        ctx.shadowColor = accent;
        ctx.shadowBlur = 8;
        for (let i = 0; i < usable; i++) {
            const v = this.freqData[i] / 255;
            const x = i * barWidth;
            const y = h * 0.22 - v * h * 0.18;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.shadowBlur = 0;
    }

    _drawIdle() {
        const ctx = this.ctx2d;
        const w = this.width;
        const h = this.height;
        ctx.clearRect(0, 0, w, h);
        ctx.fillStyle = "rgba(255,255,255,0.25)";
        ctx.font = "12px system-ui, -apple-system, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("ACTIVATE A TRACK TO VISUALIZE", w / 2, h / 2);
    }

    destroy() {
        this.stop();
        this._resizeObserver.disconnect();
    }
}
