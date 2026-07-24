/**
 * Lightweight per-stage latency tracer.
 *
 * Used to MEASURE runtime pipelines (AI turn, WhatsApp send, login) without
 * changing their behavior. Records wall-clock deltas between named stages and
 * emits a single structured log line so each stage's cost is observable in
 * production logs (and can later be surfaced via Server-Timing / metrics).
 *
 * Non-breaking: only adds logs; never mutates control flow or return values.
 */
import { getChildLogger } from '../logger';

const traceLogger = getChildLogger('trace');

export class StageTimer {
  private marks: Array<{ stage: string; ms: number }> = [];
  private readonly t0 = Date.now();
  private last = this.t0;

  /** Mark the end of a named stage and record its duration from the previous mark. */
  stage(name: string): void {
    const now = Date.now();
    this.marks.push({ stage: name, ms: now - this.last });
    this.last = now;
  }

  get totalMs(): number {
    return Date.now() - this.t0;
  }

  get stages(): Array<{ stage: string; ms: number }> {
    return this.marks;
  }

  /** Emit a structured trace log. `meta` carries pipeline-specific facts (counts, scores, model). */
  log(type: string, meta: Record<string, unknown> = {}): void {
    traceLogger.info(
      {
        type,
        totalMs: this.totalMs,
        stages: this.marks,
        ...meta,
      },
      `[TRACE] ${type} completed in ${this.totalMs}ms`
    );

    // Best-effort: mirror the trace into Sentry (only when configured). Fire-and-forget
    // so observability can never block or throw into the calling pipeline. Sentry is
    // already initialized in instrumentation.ts when SENTRY_DSN is set.
    if (process.env.SENTRY_DSN || process.env.NEXT_PUBLIC_SENTRY_DSN) {
      void this.flushToSentry(type, meta);
    }
  }

  /**
   * Emits the trace into Sentry, reusing the existing @sentry/nextjs integration
   * (initialized in instrumentation.ts). Uses whatever span API the installed
   * Sentry version exposes (startSpan / startInactiveSpan) and always falls back
   * to captureMessage with the full timing in extra. Never re-initializes Sentry.
   */
  private async flushToSentry(type: string, meta: Record<string, unknown>): Promise<void> {
    try {
      const Sentry = (await import('@sentry/nextjs')) as any;

      const startSpan = Sentry.startSpan || Sentry.startInactiveSpan;
      if (typeof startSpan === 'function') {
        startSpan(
          { name: `trace:${type}`, op: 'ai.trace' },
          (span: any) => {
            if (span && typeof span.setAttribute === 'function') {
              span.setAttribute('total_ms', this.totalMs);
              for (const stage of this.marks) {
                span.setAttribute(`stage.${stage.stage}_ms`, stage.ms);
              }
            }
            return span;
          }
        );
      }

      if (typeof Sentry.captureMessage === 'function') {
        Sentry.captureMessage(`[TRACE] ${type} completed in ${this.totalMs}ms`, {
          level: 'info',
          extra: { ...meta, totalMs: this.totalMs, stages: this.marks },
        });
      }
    } catch {
      // Observability must never break the primary flow.
    }
  }
}
