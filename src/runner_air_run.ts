import { InputAction, InputInterpreter } from './input_interpreter';
import { RunnerContext } from './runner_context';

/**
 * sole responsibility: signed horizontal momentum while airborne.
 * opposite input brakes at 2x that amount and does not cross 0 in that step.
 * wall-jump away-lock treats input as holding away and does not flip facing.
 */

export function seedJumpRunMomentumFromRunAccel(runnerCtx: RunnerContext): void {
  const dir = runnerCtx.is_facing_right_side ? 1 : -1;
  runnerCtx.current_air_run_accel =
    dir * Math.min(runnerCtx.current_run_accel, runnerCtx.max_run_speed);
}

export function seedJumpRunMomentumFromStandstill(runnerCtx: RunnerContext): void {
  runnerCtx.current_air_run_accel = 0;
}

/**
 * allow runner to wall jump even after a few ticks coming off a wall.
 * remember the wall side so a later fall jump still kicks away from it.
 * call before applyAirRun on the leave-slide tick — air-run may flip facing.
 */
export function armWallJumpCoyote(runnerCtx: RunnerContext): void {
  runnerCtx.wall_jump_coyote_from_right = runnerCtx.is_facing_right_side;
  runnerCtx.wall_jump_coyote_ticks_remaining = runnerCtx.wall_jump_coyote_ticks;
}

export function clearWallJumpCoyote(runnerCtx: RunnerContext): void {
  runnerCtx.wall_jump_coyote_ticks_remaining = 0;
}

export function tickWallJumpCoyote(runnerCtx: RunnerContext): void {
  if (runnerCtx.wall_jump_coyote_ticks_remaining > 0) {
    runnerCtx.wall_jump_coyote_ticks_remaining--;
  }
}

/**
 * call from wall slide on jump press, or from fall during coyote,
 * before queueing RunnerJump('wall').
 * jump into the other dir and write the buffer.
 */
export function seedWallJumpFromSlide(runnerCtx: RunnerContext): void {
  const facingWallRight =
    runnerCtx.wall_jump_coyote_ticks_remaining > 0
      ? runnerCtx.wall_jump_coyote_from_right
      : runnerCtx.is_facing_right_side;
  const awayDir = facingWallRight ? -1 : 1;
  runnerCtx.is_facing_right_side = awayDir > 0;

  // wall jump start kick is NOT allowed to exceed max run speed
  const speed = Math.min(
    runnerCtx.wall_jump_start_accel,
    runnerCtx.max_run_speed
  );
  runnerCtx.current_air_run_accel = awayDir * speed;
  runnerCtx.horizontal_move_buffer = runnerCtx.current_air_run_accel;
  runnerCtx.air_run_update_count = 0;
  runnerCtx.wall_jump_coyote_ticks_remaining = 0;
}

export function updateTurbo(
  input: InputInterpreter,
  runnerCtx: RunnerContext
): void {
  if (input.isHeld(InputAction.TURBO)) {
    runnerCtx.turbo_hold_count++;
    if (runnerCtx.turbo_hold_count >= runnerCtx.turbo_frames_per_step) {
      runnerCtx.turbo_hold_count = 0;
      runnerCtx.current_turbo = Math.min(
        runnerCtx.current_turbo + runnerCtx.turbo_speed_per_step,
        runnerCtx.turbo_max
      );
    }
  } else {
    runnerCtx.turbo_hold_count = 0;
    runnerCtx.current_turbo = Math.max(
      0,
      runnerCtx.current_turbo - runnerCtx.turbo_decay_amount
    );
  }
}

/**
 * Air-only turbo update: builds only while both a direction and TURBO are held.
 * Releasing the direction key (even if TURBO stays held) starts decaying turbo.
 */
export function updateTurboInAir(
  input: InputInterpreter,
  runnerCtx: RunnerContext
): void {
  const left = input.isHeld(InputAction.MOVE_LEFT);
  const right = input.isHeld(InputAction.MOVE_RIGHT);
  const hasDirection = left !== right; // exactly one direction held
  const holdingTurbo = input.isHeld(InputAction.TURBO);

  if (holdingTurbo && hasDirection) {
    // both required to build
    runnerCtx.turbo_hold_count++;
    if (runnerCtx.turbo_hold_count >= runnerCtx.turbo_frames_per_step) {
      runnerCtx.turbo_hold_count = 0;
      runnerCtx.current_turbo = Math.min(
        runnerCtx.current_turbo + runnerCtx.turbo_speed_per_step,
        runnerCtx.turbo_max
      );
    }
  } else {
    // release direction (or turbo) → decay
    runnerCtx.turbo_hold_count = 0;
    runnerCtx.current_turbo = Math.max(
      0,
      runnerCtx.current_turbo - runnerCtx.turbo_decay_amount
    );
  }
}

export function resetTurbo(runnerCtx: RunnerContext): void {
  runnerCtx.turbo_hold_count = 0;
  runnerCtx.current_turbo = 0;
}

function shouldApplyAirRunStep(runnerCtx: RunnerContext): boolean {
  const interval = Math.max(1, runnerCtx.jump_run_accel_interval);
  if (interval <= 1) return true;
  // count is checked before increment so a fresh airborne period (count = 0) applies immediately
  return runnerCtx.air_run_update_count % interval === 0;
}

function steerJumpRunMomentum(
  runnerCtx: RunnerContext,
  target: number,
  step: number
): void {
  const max = runnerCtx.max_run_speed;
  const clampedTarget = Math.max(-max, Math.min(max, target));

  if (runnerCtx.current_air_run_accel < clampedTarget) {
    runnerCtx.current_air_run_accel = Math.min(
      clampedTarget,
      runnerCtx.current_air_run_accel + step
    );
  } else if (runnerCtx.current_air_run_accel > clampedTarget) {
    runnerCtx.current_air_run_accel = Math.max(
      clampedTarget,
      runnerCtx.current_air_run_accel - step
    );
  }
}

function decayJumpRunMomentum(runnerCtx: RunnerContext, step: number): void {
  if (runnerCtx.current_air_run_accel > 0) {
    runnerCtx.current_air_run_accel = Math.max(
      0,
      runnerCtx.current_air_run_accel - step
    );
  } else if (runnerCtx.current_air_run_accel < 0) {
    runnerCtx.current_air_run_accel = Math.min(
      0,
      runnerCtx.current_air_run_accel + step
    );
  }
}

function isOpposingCurrentMomentum(
  runnerCtx: RunnerContext,
  desiredDir: number
): boolean {
  return runnerCtx.current_air_run_accel * desiredDir < 0;
}

/**
 * call once per airborne fixed update after vertical / hang logic.
 * facing flips on input immediately unless wall-jump away-lock is live.
 * always writes horizontal_move_buffer from current_air_run_accel + turbo.
 */
export function applyAirRun(
  input: InputInterpreter,
  runnerCtx: RunnerContext
): void {
  
  // boolean flag that is true while runner is still inside the short “pushed-away-from-wall” window after a wall jump
  const awayLock = runnerCtx.wall_jump_away_ticks_remaining > 0;
  
  const left = input.isHeld(InputAction.MOVE_LEFT);
  const right = input.isHeld(InputAction.MOVE_RIGHT);
  const applyStep = shouldApplyAirRunStep(runnerCtx);
  runnerCtx.air_run_update_count++;

  const base = runnerCtx.jump_run_accel_amount;
  const brake = base * 2;

  let desiredDir = 0;
  if (awayLock) {
    desiredDir = runnerCtx.is_facing_right_side ? 1 : -1;
  } else if (right && !left) {
    desiredDir = 1;
  } else if (left && !right) {
    desiredDir = -1;
  }

  if (!awayLock) {
    if (desiredDir > 0) {
      runnerCtx.is_facing_right_side = true;
    } else if (desiredDir < 0) {
      runnerCtx.is_facing_right_side = false;
    }
  }

  if (desiredDir !== 0) {
    if (applyStep) {
      if (isOpposingCurrentMomentum(runnerCtx, desiredDir)) {
        decayJumpRunMomentum(runnerCtx, brake);
      } else {
        steerJumpRunMomentum(
          runnerCtx,
          desiredDir * runnerCtx.max_run_speed,
          base
        );
      }
    }
  } else if (applyStep) {
    decayJumpRunMomentum(runnerCtx, base);
  }

  if (runnerCtx.wall_jump_away_ticks_remaining > 0) {
    runnerCtx.wall_jump_away_ticks_remaining--;
  }

  updateTurboInAir(input, runnerCtx);

  const dir = runnerCtx.is_facing_right_side ? 1 : -1;
  runnerCtx.horizontal_move_buffer =
    runnerCtx.current_air_run_accel + dir * runnerCtx.current_turbo;
}
