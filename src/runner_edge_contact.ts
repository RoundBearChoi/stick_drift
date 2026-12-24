import { Tickable } from './tickable';
import { GameContext } from './game_context';
import { StickRunner } from './stick_runner';
import { RunnerContext } from './runner_context';

/**
 * true if any part of the runner collider is outside the level bounds.
 * level is [0, widthPx) x [0, heightPx).
 */
export function checkEdgeContact(
  runnerX: number,
  runnerY: number,
  runnerCtx: RunnerContext,
  levelWidthPx: number,
  levelHeightPx: number
): boolean {
  const halfW = runnerCtx.collider_width / 2;
  const left = runnerX - halfW;
  const right = runnerX + halfW;
  const top = runnerY - runnerCtx.collider_height;
  const bottom = runnerY;

  return left < 0 || right > levelWidthPx || top < 0 || bottom > levelHeightPx;
}

/**
 * kills the runner when the collider touches or crosses a level edge.
 * uses the same death flags / momentum clear as spike contact so the existing
 * OnRunnerDeath + VFX path handles the rest.
 */
export class RunnerEdgeContactCheck implements Tickable {
  constructor(
    private readonly runner: StickRunner,
    private readonly gameCtx: GameContext
  ) {}

  fixedUpdate(_dt: number): void {
    const ctx = this.gameCtx.runner_ctx;
    if (ctx.is_dead) return;

    const level = this.gameCtx.level_ctx;
    if (
      !checkEdgeContact(
        this.runner.pos.x,
        this.runner.pos.y,
        ctx,
        level.width_px,
        level.height_px
      )
    ) {
      return;
    }

    ctx.is_dead = true;
    ctx.horizontal_move_buffer = 0;
    ctx.move_down_buffer = 0;
    ctx.current_fall_accel = 0;
    ctx.current_wall_slide_down_accel = 0;
    ctx.cancelUpwardMomentum();
  }
}
