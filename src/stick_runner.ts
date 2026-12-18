import { Actor, Vector, vec } from 'excalibur';
import { AsepriteResource } from '@excaliburjs/plugin-aseprite';
import { Resources } from './resources';
import { FrameBasedAnimation } from './frame_based_animation';
import { GameContext } from './game_context';
import { RunnerContext } from './runner_context';
import { Tickable } from './tickable';
import { RunnerState, RunnerStateName } from './states/runner_state';
import { RunnerIdle } from './states/runner_idle';
import { RunnerColliderDebug } from './runner_collider_debug';
import { RunnerJumpDebug } from './runner_jump_debug';
import { RunnerFallDebug } from './runner_fall_debug';
import { RunnerTurboDebug } from './runner_turbo_debug';
import { assignZ } from './z_order';
import { soundPlayer } from './sound_player';

export interface RunnerOptions {
  pos?: Vector;
}

/**
 * owns current state + queued state + animation.
 * does not read input itself — runner controller feeds input to the current state.
 * does not swap states mid-update — states queue, RunnerStateSwitcher commits.
 */
export class StickRunner extends Actor implements Tickable {
  private _runner_state: RunnerState = new RunnerIdle(); // starting state (onEnter deferred until reset)
  private _queued_state: RunnerState | null = null;
  private _frame_based_animation!: FrameBasedAnimation;
  private _runner_ctx: RunnerContext | null = null;

  /** visual-only collider outline (completely separate from animation + gameplay) */
  private _colliderDebug: RunnerColliderDebug | null = null;
  private _jumpDebug: RunnerJumpDebug | null = null;
  private _fallDebug: RunnerFallDebug | null = null;
  private _turboDebug: RunnerTurboDebug | null = null;

  // rising-edge detection for land SFX
  private _wasGroundedForSound = true;

  constructor(options: RunnerOptions = {}) {
    super({
      pos: options.pos ?? vec(0, 0),
    });
    assignZ(this, 'runner');

    // onEnter cannot be called here. at construction runner does not have access to runner context.
    // constructor only creates the object and sets placeholder state. no animation is attached yet.
    // onEnter is called either on scene start/reset or when a queued state is committed.
  }

  get state(): RunnerState {
    return this._runner_state;
  }

  get stateName(): RunnerStateName {
    return this._runner_state.state_name;
  }

  /**
   * apply ctx facing to the actor graphic.
   * scale.x = -1 flips around the bottom-center anchor.
   */
  syncGraphicToFacing(runnerCtx: RunnerContext): void {
    const scaleX = runnerCtx.is_facing_right_side ? 1 : -1;
    if (this.scale.x === scaleX) return;

    // flip the render based on facing
    this.scale.x = scaleX;

    // keep the debug overlays un-mirrored (collider / turbo are facing-independent in world space)
    if (this._colliderDebug) {
      this._colliderDebug.syncDebugRenderToFacing(this.scale.x);
    }
    if (this._turboDebug) {
      this._turboDebug.syncDebugRenderToFacing(this.scale.x);
    }
  }

  /**
   * states call this during onFixedUpdate.
   * does not swap yet — RunnerStateSwitcher commits after the state's update returns.
   * last write wins if queued more than once in one tick.
   */
  queueNewState(newState: RunnerState): void {
    this._queued_state = newState;
  }

  // called by RunnerStateSwitcher after the current state's onFixedUpdate returns.
  commitQueuedState(runnerCtx: RunnerContext): void {
    if (!this._queued_state) return;

    const next = this._queued_state;
    this._queued_state = null;
    this.applyState(next, runnerCtx);
  }

  /** immediate swap. used by reset and by commitQueuedState. */
  private applyState(newState: RunnerState, runnerCtx: RunnerContext): void {
    this._runner_state.onExit?.(this);
    this._runner_state = newState;
    this._runner_state.onEnter(this, runnerCtx);
  }

  /**
   * called by states on enter.
   * selects the correct Aseprite resource and applies the given animation speed.
   */
  playAnimationForState(
    stateName: RunnerStateName,
    advancesPerFrame: number
  ): void {
    let resource = Resources.stick_runner_idle;

    switch (stateName) {
      case RunnerStateName.RUN:
        resource = Resources.stick_runner_run;
        break;
      case RunnerStateName.RUN_ACCEL:
        resource = Resources.stick_runner_run_accel;
        break;
      case RunnerStateName.DECEL:
        resource = Resources.stick_runner_decel;
        break;
      case RunnerStateName.JUMP:
        resource = Resources.stick_runner_jump;
        break;
      case RunnerStateName.FALL:
        resource = Resources.stick_runner_fall;
        break;
      case RunnerStateName.WALL_SLIDE:
        resource = Resources.stick_runner_wall_slide;
        break;
      case RunnerStateName.IDLE:
      default:
        resource = Resources.stick_runner_idle;
        break;
    }

    this._frame_based_animation = this.createAnimation(resource, advancesPerFrame);
    this._frame_based_animation.attachToActor(this);
  }

  private createAnimation(
    resource: AsepriteResource,
    advancesPerFrame: number
  ): FrameBasedAnimation {
    const source = resource.getAnimation();

    if (!source) {
      console.warn('Runner animation not loaded yet');
    }

    return new FrameBasedAnimation(source!, advancesPerFrame);
  }

  fixedUpdate(_dt: number): void {
    if (this._runner_ctx?.is_dead) return;

    // land SFX on rising edge only
    if (this._runner_ctx) {
      const grounded = this._runner_ctx.is_grounded;
      if (grounded && !this._wasGroundedForSound) {
        soundPlayer.playLand();
      }
      this._wasGroundedForSound = grounded;
    }

    this._frame_based_animation?.tick();
  }

  setAnimationSpeed(advancesPerFrame: number): void {
    this._frame_based_animation?.setSpeed(advancesPerFrame);
  }

  /**
   * force a full re-enter of idle state.
   * animation graphic is attached even when already in the idle state. this recreates animation graphic from scratch.
   * (on every onEnter we call playAnimationForState)
   * pass spawn pos so scene enter and death reset both start from the same place.
   */
  resetRunner(gameCtx: GameContext, spawnPos?: Vector): void {
    const runnerCtx = gameCtx.runner_ctx;
    this._runner_ctx = runnerCtx;

    if (spawnPos) {
      this.pos = spawnPos.clone();
    }

    // clear shared simulation buffers so nothing leaks across scene visits
    runnerCtx.reset();

    // avoid a land sound on the next tick after a reset
    this._wasGroundedForSound = true;

    this._queued_state = null;
    this.applyState(new RunnerIdle(), runnerCtx);
    this.anchor = runnerCtx.anchor;
    this.syncGraphicToFacing(runnerCtx);

    // always attach debug actors so settings flags can be live-toggled.
    // draw() already no-ops when the matching show_* flag is false.
    if (!this._colliderDebug) {
      this._colliderDebug = new RunnerColliderDebug(this);
    }
    this._colliderDebug.ensure(runnerCtx, gameCtx.settings_ctx);

    if (!this._jumpDebug) {
      this._jumpDebug = new RunnerJumpDebug(this);
    }
    this._jumpDebug.ensure(runnerCtx, gameCtx.settings_ctx);

    if (!this._fallDebug) {
      this._fallDebug = new RunnerFallDebug(this);
    }
    this._fallDebug.ensure(runnerCtx, gameCtx.settings_ctx);

    if (!this._turboDebug) {
      this._turboDebug = new RunnerTurboDebug(this);
    }
    this._turboDebug.ensure(runnerCtx, gameCtx.settings_ctx);
  }

  get currentFrameIndex(): number {
    return this._frame_based_animation?.currentFrameIndex ?? 0;
  }
}
