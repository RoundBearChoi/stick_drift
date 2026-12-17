import { InputAction, InputInterpreter } from '../input_interpreter';
import { StickRunner } from '../stick_runner';
import { RunnerContext } from '../runner_context';
import { RunnerState, RunnerStateName } from './runner_state';
import { RunnerFall } from './runner_fall';
import { RunnerJump } from './runner_jump';
import { RunnerRun } from './runner_run';
import { seedJumpRunMomentumFromRunAccel } from '../runner_air_run';
import { RunnerDecel, shouldEnterGroundDecel } from './runner_decel';

export class RunnerRunAccel implements RunnerState {
  readonly state_name = RunnerStateName.RUN_ACCEL;

  // frames spent in this state (starts at 0)
  private _framesInState = 0;

  constructor(private readonly _initial_run_accel = 0) {}

  onEnter(runner: StickRunner, runnerCtx: RunnerContext): void {
    this._framesInState = 0;
    // console.log(`RUN_ACCEL enter, frame ${this._framesInState}`);

    runner.playAnimationForState(
      this.state_name,
      runnerCtx.run_accel_animation_tick_per_frames
    );

    // idle → accel still starts at 0. fall → accel can pass jump_run_momentum in.
    runnerCtx.current_run_accel = Math.min(
      Math.max(0, this._initial_run_accel),
      runnerCtx.max_run_speed
    );

    // prime so the first fixed update applies a step immediately
    runnerCtx.run_accel_update_count =
      Math.max(1, runnerCtx.run_accel_interval) - 1;
  }

  onFixedUpdate(
    runner: StickRunner,
    input: InputInterpreter,
    runnerCtx: RunnerContext
  ): void {
    // log the frame we're currently on, then increment
    console.log(`RUN_ACCEL frame ${this._framesInState}`);
    this._framesInState++;

    // leave ground → fall
    if (!runnerCtx.is_grounded) {
      this.resetTurbo(runnerCtx);
      seedJumpRunMomentumFromRunAccel(runnerCtx);
      runnerCtx.air_run_update_count = 0;
      runner.queueNewState(new RunnerFall());
      return;
    }

    if (input.wasPressed(InputAction.JUMP)) {
      this.resetTurbo(runnerCtx);
      seedJumpRunMomentumFromRunAccel(runnerCtx);
      runner.queueNewState(new RunnerJump('ground'));
      return;
    }

    if (shouldEnterGroundDecel(input, runnerCtx)) {
      this.resetTurbo(runnerCtx);
      runner.queueNewState(new RunnerDecel());
      return;
    }

    const left = input.isHeld(InputAction.MOVE_LEFT);
    const right = input.isHeld(InputAction.MOVE_RIGHT);

    if (right && !left) {
      runnerCtx.is_facing_right_side = true;
    } else if (left && !right) {
      runnerCtx.is_facing_right_side = false;
    }

    const interval = Math.max(1, runnerCtx.run_accel_interval);
    runnerCtx.run_accel_update_count++;
    if (runnerCtx.run_accel_update_count >= interval) {
      runnerCtx.run_accel_update_count = 0;
      runnerCtx.current_run_accel += runnerCtx.run_accel_amount;
    }

    if (runnerCtx.current_run_accel >= runnerCtx.max_run_speed) {
      runnerCtx.current_run_accel = runnerCtx.max_run_speed;
      runner.queueNewState(new RunnerRun());
    }

    this.updateTurbo(input, runnerCtx);

    // only write intent — do not touch position here
    const dir = runnerCtx.is_facing_right_side ? 1 : -1;
    const effective = runnerCtx.current_run_accel + runnerCtx.current_turbo;
    runnerCtx.horizontal_move_buffer = dir * effective;
  }

  private updateTurbo(input: InputInterpreter, runnerCtx: RunnerContext): void {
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

  private resetTurbo(runnerCtx: RunnerContext): void {
    runnerCtx.turbo_hold_count = 0;
    runnerCtx.current_turbo = 0;
  }
}
