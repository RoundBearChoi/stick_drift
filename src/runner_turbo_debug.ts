import { Actor, vec, ExcaliburGraphicsContext } from 'excalibur';
import { RunnerContext } from './runner_context';
import { SettingsContext } from './settings_context';
import { DraculaColorScheme } from './dracula_color_scheme';
import { assignZ } from './z_order';

/**
 * visual-only turbo indicator: 3 boxes slightly below the collider.
 * drawn only while current_turbo > 0.
 * orange for active steps, white for remaining.
 * rear-first fill: left side first when facing right, right side first when facing left.
 * counters parent scale.x so the boxes stay world-oriented.
 */
export class RunnerTurboDebug {
  private _actor: Actor | null = null;
  private _runnerCtx: RunnerContext | null = null;
  private _settings: SettingsContext | null = null;

  constructor(private readonly host: Actor) {}

  /** call once we have a RunnerContext + Settings */
  ensure(runnerCtx: RunnerContext, settings: SettingsContext): void {
    this._runnerCtx = runnerCtx;
    this._settings = settings;
    if (this._actor) return;

    const debug = new Actor({
      name: 'RunnerTurboDebug',
      // local origin stays at the runner’s pivot (bottom-center)
    });
    assignZ(debug, 'debug_graphics');

    debug.graphics.forceOnScreen = true;

    debug.graphics.onPostDraw = (ctx) => {
      this.draw(ctx);
    };

    // start un-mirrored (kept in sync by syncDebugRenderToFacing)
    debug.scale.x = this.host.scale.x;

    this.host.addChild(debug);
    this._actor = debug;
  }

  /**
   * keep the boxes un-mirrored when the runner faces left/right.
   * parent.scale.x * child.scale.x = +1 in both directions.
   */
  syncDebugRenderToFacing(parentScaleX: number): void {
    if (this._actor) {
      this._actor.scale.x = parentScaleX;
    }
  }

  private draw(ctx: ExcaliburGraphicsContext): void {
    const runnerCtx = this._runnerCtx;
    if (!runnerCtx) return;

    const turbo = runnerCtx.current_turbo;
    if (turbo <= 0) return;

    const max = runnerCtx.turbo_max; // 3
    const active = Math.min(turbo, max);

    const box = 4;
    const gap = 2;
    const totalW = max * box + (max - 1) * gap;
    const startX = -totalW / 2;

    // slightly below the collider bottom (pivot is at feet)
    const y = 4;

    // facing right → fill leftmost first; facing left → fill rightmost first
    const fillFromLeft = runnerCtx.is_facing_right_side;

    for (let i = 0; i < max; i++) {
      const filled = fillFromLeft ? i < active : i >= max - active;
      const color = filled
        ? DraculaColorScheme.orange
        : DraculaColorScheme.white;

      const x = startX + i * (box + gap);

      // solid square
      ctx.drawRectangle(vec(x, y), box, box, color);
    }
  }
}
