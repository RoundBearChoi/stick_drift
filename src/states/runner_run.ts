import { InputAction, InputInterpreter } from '../input_interpreter';
import { StickRunner } from '../stick_runner';
import { RunnerContext } from '../runner_context';
import { RunnerState, RunnerStateName } from './runner_state';
import { RunnerFall } from './runner_fall';
import { RunnerJump } from './runner_jump';
import {
  seedJumpRunMomentumFromRunAccel,
  updateTurbo,
  resetTurbo,
} from '../runner_air_run';
import { RunnerDecel, shouldEnterGroundDecel } from './runner_decel';

export class RunnerRun implements RunnerState {
  readonly state_name = RunnerStateName.RUN;

  onEnter(runner: StickRunner, runnerCtx: RunnerContext): void {
    runner.playAnimationForState(
      this.state_name,
      runnerCtx.run_animation_tick_per_frames
    );

    runnerCtx.current_run_accel = Math.min(
      runnerCtx.current_run_accel,
      runnerCtx.max_run_speed
    );
  }

  onFixedUpdate(
    runner: StickRunner,
    input: InputInterpreter,
    runnerCtx: RunnerContext
  ): void {
    // leave ground → fall (turbo carries)
    if (!runnerCtx.is_grounded) {
      seedJumpRunMomentumFromRunAccel(runnerCtx);
      runnerCtx.air_run_update_count = 0;
      runner.queueNewState(new RunnerFall());
      return;
    }

    if (input.wasPressed(InputAction.JUMP)) {
      // turbo carries into air
      seedJumpRunMomentumFromRunAccel(runnerCtx);
      runner.queueNewState(new RunnerJump('ground'));
      return;
    }

    if (shouldEnterGroundDecel(input, runnerCtx)) {
      resetTurbo(runnerCtx);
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

    runnerCtx.current_run_accel = Math.min(
      runnerCtx.current_run_accel,
      runnerCtx.max_run_speed
    );

    updateTurbo(input, runnerCtx);

    // only write intent — do not touch position here
    const dir = runnerCtx.is_facing_right_side ? 1 : -1;
    const effective = runnerCtx.current_run_accel + runnerCtx.current_turbo;
    runnerCtx.horizontal_move_buffer = dir * effective;
  }
}
