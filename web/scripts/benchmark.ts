import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import type { BenchmarkResult, Timing } from "../lib/three/ViewerStats";

/*
 * Runs the viewer's benchmark in a fresh Chrome profile, with no extensions and no
 * throttling of background windows, and prints the numbers the README quotes.
 *
 *   npm run build && npm start                     serve the production build on :3000
 *   npm run bench                                  desktop, 1600 × 900 at pixel ratio 1
 *   npm run bench -- --device phone --runs 5       412 × 915 at pixel ratio 2.625
 *   npm run bench -- --url https://formify-wardrobe.vercel.app/?stats
 *
 * The first load of a fresh profile has no shader cache, so its first frame is what a
 * first-time visitor waits for. CHROME_PATH points at another Chrome or Edge.
 */

const DEVICES = {
  desktop: { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false },
  laptop: { width: 1440, height: 900, deviceScaleFactor: 2, mobile: false },
  phone: { width: 412, height: 915, deviceScaleFactor: 2.625, mobile: true },
} as const;

type Device = keyof typeof DEVICES;

function option(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? undefined : process.argv[index + 1];
}

const url = option("url") ?? "http://localhost:3000/?stats";
const runs = Number(option("runs") ?? 3);
const deviceName = (option("device") ?? "desktop") as Device;
const device = DEVICES[deviceName];
if (!device) throw new Error(`--device is one of ${Object.keys(DEVICES).join(", ")}`);
const chromePath = process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";

class DevTools {
  private nextId = 0;
  private readonly pending = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>();
  private readonly listeners = new Set<(message: { method: string; params: unknown }) => void>();

  constructor(private readonly socket: WebSocket) {
    socket.addEventListener("message", (event) => {
      const message = JSON.parse(String(event.data));
      const request = this.pending.get(message.id);
      if (request) {
        this.pending.delete(message.id);
        if (message.error) request.reject(new Error(message.error.message));
        else request.resolve(message.result);
      } else {
        this.listeners.forEach((listener) => listener(message));
      }
    });
  }

  send<T = unknown>(method: string, params: object = {}): Promise<T> {
    const id = ++this.nextId;
    this.socket.send(JSON.stringify({ id, method, params }));
    return new Promise<T>((resolve, reject) =>
      this.pending.set(id, { resolve: resolve as (value: unknown) => void, reject }),
    );
  }

  once(method: string): Promise<void> {
    return new Promise((resolve) => {
      const listener = (message: { method: string }) => {
        if (message.method !== method) return;
        this.listeners.delete(listener);
        resolve();
      };
      this.listeners.add(listener);
    });
  }

  async evaluate<T>(expression: string): Promise<T> {
    const { result, exceptionDetails } = await this.send<{
      result: { value: T };
      exceptionDetails?: { text: string; exception?: { description?: string } };
    }>("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  }
}

async function launch(profile: string) {
  const chrome = spawn(
    chromePath,
    [
      "--headless=new",
      `--user-data-dir=${profile}`,
      "--remote-debugging-port=0",
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-extensions",
      "--disable-background-timer-throttling",
      "--disable-renderer-backgrounding",
      "--disable-backgrounding-occluded-windows",
      "about:blank",
    ],
    { stdio: "ignore" },
  );
  let port: string | undefined;
  for (let attempt = 0; attempt < 100 && !port; attempt++) {
    port = await readFile(join(profile, "DevToolsActivePort"), "utf8").then(
      (text) => text.split("\n")[0],
      () => sleep(100).then(() => undefined),
    );
  }
  if (!port) throw new Error(`Chrome did not start: ${chromePath}`);
  const targets: { type: string; webSocketDebuggerUrl: string }[] = await (
    await fetch(`http://127.0.0.1:${port}/json/list`)
  ).json();
  const socket = new WebSocket(targets.find((target) => target.type === "page")!.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve);
    socket.addEventListener("error", reject);
  });
  return { chrome, socket, devTools: new DevTools(socket) };
}

const WAIT_FOR_PANEL = `new Promise((resolve, reject) => {
  const start = performance.now();
  const poll = () => {
    const panel = document.querySelector(".viewer-stats");
    if (panel?.dataset.firstFrame) resolve({ ...JSON.parse(panel.dataset.firstFrame), startup: Number(panel.dataset.startup) });
    else if (performance.now() - start > 30000) reject(new Error("No stats panel: open the page with ?stats"));
    else setTimeout(poll, 100);
  };
  poll();
})`;

const RUN = `new Promise((resolve) => {
  const panel = document.querySelector(".viewer-stats");
  delete panel.dataset.result;
  panel.querySelector("button").click();
  const poll = () => (panel.dataset.result ? resolve(JSON.parse(panel.dataset.result)) : setTimeout(poll, 200));
  poll();
})`;

const LONG_TASKS = `new Promise((resolve) => {
  const tasks = [];
  new PerformanceObserver((list) => tasks.push(...list.getEntries())).observe({ type: "longtask", buffered: true });
  setTimeout(() => resolve(tasks.map((task) => task.duration)), 100);
})`;

const GPU_NAME = `(() => {
  const gl = document.createElement("canvas").getContext("webgl2");
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
})()`;

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const ms = (value: number) => value.toFixed(2);
const timingText = (timing: Timing | null) => (timing ? `${ms(timing.mean)} / ${ms(timing.p95)}` : "n/a");

async function main() {
  const profile = await mkdtemp(join(tmpdir(), "wardrobe-bench-"));
  const { chrome, socket, devTools } = await launch(profile);
  try {
    await devTools.send("Emulation.setDeviceMetricsOverride", device);
    await devTools.send("Page.enable");
    const loaded = devTools.once("Page.loadEventFired");
    await devTools.send("Page.navigate", { url });
    await loaded;
    const firstFrame = await devTools.evaluate<{ at: number; took: number; startup: number }>(WAIT_FOR_PANEL);
    const longTasks = await devTools.evaluate<number[]>(LONG_TASKS);

    console.log(`GPU     ${await devTools.evaluate<string>(GPU_NAME)}`);
    console.log(`Device  ${deviceName}, ${device.width} × ${device.height} at pixel ratio ${device.deviceScaleFactor}`);
    console.log(
      `Start   viewer set up in ${ms(firstFrame.startup)} ms, first frame at ${Math.round(firstFrame.at)} ms, rendered in ${ms(firstFrame.took)} ms (empty shader cache)`,
    );
    console.log(
      `Load    longest main-thread task ${Math.round(Math.max(0, ...longTasks))} ms, blocking time ${Math.round(longTasks.reduce((sum, task) => sum + task - 50, 0))} ms`,
    );
    console.log("\nrun  canvas       draws  CPU mean/p95  GPU mean/p95  rebuild mean/p95  (ms)");

    const results: BenchmarkResult[] = [];
    for (let run = 1; run <= runs; run++) {
      const result = await devTools.evaluate<BenchmarkResult>(RUN);
      results.push(result);
      const canvas = `${result.canvas[0]} × ${result.canvas[1]}`.padEnd(11);
      console.log(
        `${String(run).padEnd(4)} ${canvas}  ${String(result.drawCalls).padEnd(5)}  ${timingText(result.cpu).padEnd(12)}  ${timingText(result.gpu).padEnd(12)}  ${timingText(result.rebuild)}`,
      );
    }
    const gpu = results.flatMap((result) => (result.gpu ? [result.gpu.mean] : []));
    console.log(
      `\nmedian  CPU ${ms(median(results.map((result) => result.cpu.mean)))} ms, GPU ${gpu.length ? `${ms(median(gpu))} ms` : "n/a"}, rebuild ${ms(median(results.map((result) => result.rebuild.mean)))} ms`,
    );
  } finally {
    socket.close();
    chrome.kill();
    await sleep(500);
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
