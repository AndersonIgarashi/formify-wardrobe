import type * as THREE from "three";
import { GpuTimer } from "./GpuTimer";

const ROLLING = 120;

export interface Timing {
  mean: number;
  p95: number;
}

export interface BenchmarkResult {
  canvas: [number, number];
  frames: number;
  cpu: Timing;
  gpu: Timing | null;
  drawCalls: number;
  triangles: number;
  rebuild: Timing;
}

export function timing(samples: readonly number[]): Timing {
  if (samples.length === 0) return { mean: 0, p95: 0 };
  const sorted = [...samples].sort((a, b) => a - b);
  return {
    mean: sorted.reduce((sum, value) => sum + value, 0) / sorted.length,
    p95: sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))],
  };
}

const ms = (value: number) => `${value.toFixed(2)} ms`;
const both = ({ mean, p95 }: Timing) => `${ms(mean)} mean, ${ms(p95)} p95`;
const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

/**
 * Frame times, renderer counters and a benchmark over the 3D view, shown when the page is
 * opened with `?stats`. CPU is the main thread's time to render a frame (three.js and the
 * dimension labels). GPU comes from a timer query and includes the shadow pass.
 */
export class ViewerStats {
  readonly element = document.createElement("details");

  private readonly text = document.createElement("pre");
  private readonly button = document.createElement("button");
  private readonly gpu: GpuTimer;
  private readonly parallelCompile: boolean;
  private readonly interval: number;

  private readonly cpuTimes: number[] = [];
  private readonly gpuTimes: number[] = [];
  private readonly rebuildTimes: number[] = [];
  private recording: { cpu: number[]; gpu: number[] } | null = null;
  private frameStart = 0;
  private firstFrame: { at: number; took: number } | null = null;
  private startup = 0;
  private readyAt = 0;
  private result: BenchmarkResult | null = null;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    runBenchmark: () => Promise<BenchmarkResult>,
    open: boolean,
  ) {
    this.gpu = new GpuTimer(renderer.getContext() as WebGL2RenderingContext);
    this.parallelCompile = renderer.extensions.has("KHR_parallel_shader_compile");
    this.element.className = "viewer-stats";
    this.button.type = "button";
    this.button.addEventListener("click", async () => {
      this.setRunning(true);
      this.result = await runBenchmark();
      this.element.dataset.result = JSON.stringify(this.result);
      this.setRunning(false);
      this.refresh();
    });
    this.setRunning(false);
    const summary = document.createElement("summary");
    summary.textContent = "Stats";
    const body = document.createElement("div");
    body.append(this.text, this.button);
    this.element.open = open;
    this.element.append(summary, body);
    this.interval = window.setInterval(() => this.refresh(), 500);
  }

  beginFrame(): void {
    this.collectGpu();
    this.frameStart = performance.now();
    this.gpu.begin();
  }

  endFrame(): void {
    this.gpu.end();
    const now = performance.now();
    const took = now - this.frameStart;
    if (!this.firstFrame) {
      this.firstFrame = { at: now, took };
      this.element.dataset.firstFrame = JSON.stringify(this.firstFrame);
    }
    push(this.cpuTimes, took);
    this.recording?.cpu.push(took);
  }

  /** How long the viewer's constructor held the main thread. */
  recordStartup(took: number): void {
    this.startup = took;
    this.element.dataset.startup = String(took);
  }

  /** When the environment and the shaders were ready for the first frame. */
  recordReady(): void {
    this.readyAt = performance.now();
    this.element.dataset.ready = String(this.readyAt);
  }

  recordRebuild(took: number): void {
    push(this.rebuildTimes, took);
  }

  startRecording(): void {
    this.collectGpu();
    this.recording = { cpu: [], gpu: [] };
  }

  /** Waits for the GPU results of the recorded frames, up to a second. */
  async stopRecording(): Promise<{ cpu: number[]; gpu: number[] }> {
    for (let frame = 0; this.gpu.waiting && frame < 60; frame++) {
      await nextFrame();
      this.collectGpu();
    }
    const recorded = this.recording ?? { cpu: [], gpu: [] };
    this.recording = null;
    return recorded;
  }

  get gpuSupported(): boolean {
    return this.gpu.supported;
  }

  dispose(): void {
    window.clearInterval(this.interval);
    this.gpu.dispose();
    this.element.remove();
  }

  private collectGpu(): void {
    for (const took of this.gpu.collect()) {
      push(this.gpuTimes, took);
      this.recording?.gpu.push(took);
    }
  }

  private setRunning(running: boolean): void {
    this.button.disabled = running;
    this.button.textContent = running ? "Running…" : "Run benchmark";
  }

  private refresh(): void {
    this.collectGpu();
    const { info } = this.renderer;
    const canvas = this.renderer.domElement;
    const lines = [
      `CPU      ${both(timing(this.cpuTimes))}`,
      `GPU      ${this.gpu.supported ? both(timing(this.gpuTimes)) : "no timer query in this browser"}`,
      `Draws    ${info.render.calls} calls, ${info.render.triangles.toLocaleString("en-GB")} triangles`,
      `Memory   ${info.memory.geometries} geometries, ${info.memory.textures} textures, ${info.programs?.length ?? 0} programs`,
      `Canvas   ${canvas.width} × ${canvas.height} px at pixel ratio ${this.renderer.getPixelRatio()}`,
      `Shaders  ${this.parallelCompile ? "compiled in parallel" : "no parallel compile in this browser"}`,
      `Rebuild  ${both(timing(this.rebuildTimes))}`,
    ];
    lines.push(`Start    viewer set up in ${ms(this.startup)}, shaders ready at ${Math.round(this.readyAt)} ms`);
    if (this.firstFrame) {
      lines.push(`First    frame at ${Math.round(this.firstFrame.at)} ms, rendered in ${ms(this.firstFrame.took)}`);
    }
    if (this.result) {
      const { frames, cpu, gpu, rebuild } = this.result;
      lines.push(
        "",
        `Benchmark, ${frames} frames of camera swing:`,
        `  CPU      ${both(cpu)}`,
        `  GPU      ${gpu ? both(gpu) : "n/a"}`,
        `  Rebuild  ${both(rebuild)}`,
      );
    }
    this.text.textContent = lines.join("\n");
  }
}

function push(samples: number[], value: number): void {
  samples.push(value);
  if (samples.length > ROLLING) samples.shift();
}
