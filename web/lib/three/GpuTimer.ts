interface TimerQueryExtension {
  readonly TIME_ELAPSED_EXT: number;
  readonly GPU_DISJOINT_EXT: number;
}

/**
 * GPU time of each frame, through EXT_disjoint_timer_query_webgl2 where the browser offers
 * it (desktop Chrome and Edge, most Android phones; not Safari). A result is ready a few
 * frames after its frame, and frames the driver marks as disjoint are dropped.
 */
export class GpuTimer {
  private readonly extension: TimerQueryExtension | null;
  private readonly pending: WebGLQuery[] = [];
  private running: WebGLQuery | null = null;

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.extension = gl.getExtension("EXT_disjoint_timer_query_webgl2") as TimerQueryExtension | null;
  }

  get supported(): boolean {
    return this.extension !== null;
  }

  get waiting(): boolean {
    return this.pending.length > 0;
  }

  begin(): void {
    if (!this.extension || this.running) return;
    this.running = this.gl.createQuery();
    this.gl.beginQuery(this.extension.TIME_ELAPSED_EXT, this.running);
  }

  end(): void {
    if (!this.extension || !this.running) return;
    this.gl.endQuery(this.extension.TIME_ELAPSED_EXT);
    this.pending.push(this.running);
    this.running = null;
  }

  /** Milliseconds of the frames whose results arrived since the last call, oldest first. */
  collect(): number[] {
    const { gl, extension, pending } = this;
    if (!extension) return [];
    const disjoint = gl.getParameter(extension.GPU_DISJOINT_EXT) as boolean;
    const results: number[] = [];
    while (pending.length > 0 && gl.getQueryParameter(pending[0], gl.QUERY_RESULT_AVAILABLE)) {
      const query = pending.shift()!;
      if (!disjoint) results.push((gl.getQueryParameter(query, gl.QUERY_RESULT) as number) / 1e6);
      gl.deleteQuery(query);
    }
    return results;
  }

  dispose(): void {
    if (this.running) this.end();
    this.pending.forEach((query) => this.gl.deleteQuery(query));
    this.pending.length = 0;
  }
}
