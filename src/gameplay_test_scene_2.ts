import {
  Scene,
  Engine,
  SceneActivationContext,
  Actor,
  vec,
  Label,
  CoordPlane,
  TransformComponent,
  Vector,
} from 'excalibur';
import { GameContext } from './game_context';
import { StickRunner } from './stick_runner';
import { RunnerController } from './runner_controller';
import { RunnerStateSwitcher } from './runner_state_switcher';
import { RunnerMovementBufferResolve } from './runner_movement_buffer_resolve';
import { RunnerGroundChecker } from './runner_ground_checker';
import { RunnerWallSlideCheck } from './runner_wall_slide_check';
import { RunnerSpikeContactCheck } from './runner_spike_contact';
import { RunnerEdgeContactCheck } from './runner_edge_contact';
import { OnRunnerDeath } from './on_runner_death';
import { RunnerDeathVfx } from './runner_death_vfx';
import { createBrick } from './brick_creator';
import { createSpike } from './spike_creator';
import { GridDebug } from './debug_grid';
import { CameraController } from './camera_controller';
import { CameraDebug } from './camera_debug';
import { SolidGridSystem } from './solid_grid_system';
import { LevelEdgeElectric } from './level_edge_electric';
import { brickDef } from './brick_type';
import { spikeDef } from './spike_type';
import { createDebugFont } from './debug_font';
import { DraculaColorScheme } from './dracula_color_scheme';
import { GreenTrail } from './green_trail';
import { RunDust } from './run_dust';
import { LandDust } from './land_dust';
import {
  loadLevelFromFile,
  LEVEL_FILE_FORMAT,
  LEVEL_FILE_VERSION,
  LevelFile,
} from './level_io';

const DEFAULT_LEVEL_FILENAME = 'default_level.json';

/** used only when the loaded level has no runner_start */
const FALLBACK_RUNNER_SPAWN = vec(320, 280);

export class GameplayTestScene2 extends Scene<GameContext> {
  private _game_ctx!: GameContext;
  private _stick_runner?: StickRunner;
  private _runner_controller?: RunnerController;
  private _runner_state_switcher?: RunnerStateSwitcher;
  private _runner_move_buffer_resolve?: RunnerMovementBufferResolve;
  private _runner_ground_checker?: RunnerGroundChecker;
  private _wall_slide_check?: RunnerWallSlideCheck;
  private _spike_contact_check?: RunnerSpikeContactCheck;
  private _edge_contact_check?: RunnerEdgeContactCheck;
  private _on_runner_death?: OnRunnerDeath;
  private _runner_death_vfx?: RunnerDeathVfx;
  private _camera_controller?: CameraController;
  private _camera_debug?: CameraDebug;
  private _grid?: GridDebug;
  private _levelEdges?: LevelEdgeElectric;
  private _bricks: Actor[] = [];
  private _spikes: Actor[] = [];
  private _solid_grid_system?: SolidGridSystem;
  private _titleLabel?: Label;
  private _green_trail?: GreenTrail;
  private _run_dust?: RunDust;
  private _land_dust?: LandDust;

  onInitialize(_engine: Engine): void {}

  async onActivate(context: SceneActivationContext<GameContext>): Promise<void> {
    this._game_ctx = context.data!;
    console.log('🌊 onActivate gameplay_test_scene_2');

    // scene name label (top-left)
    if (!this._titleLabel) {
      this._titleLabel = new Label({
        text: 'gameplay_test_scene_2',
        pos: vec(8, 8),
        font: createDebugFont(),
      });
      
	  this._titleLabel.color = DraculaColorScheme.cyan;
      this._titleLabel.get(TransformComponent)!.coordPlane = CoordPlane.Screen;
      
	  this.add(this._titleLabel);
    }

    // always reload from the file. unsaved editor changes are lost unless written back.
    let levelFile: LevelFile;
    try {
      levelFile = await loadLevelFromFile(DEFAULT_LEVEL_FILENAME);
    } catch (err) {
      console.error(
        `failed to load ${DEFAULT_LEVEL_FILENAME}, falling back to empty level`,
        err
      );
      levelFile = {
        format: LEVEL_FILE_FORMAT,
        version: LEVEL_FILE_VERSION,
        width_cells: 160,
        height_cells: 90,
        bricks: [],
        spikes: [],
        runner_start: null,
      };
    }

	// load level into level ctx. this is the single source of truth for level data
	this._game_ctx.level_ctx.replaceAll(
      levelFile.width_cells,
      levelFile.height_cells,
      levelFile.bricks,
      levelFile.spikes,
      levelFile.runner_start ?? null
    );
    
	console.log(
      `loaded default level from file (${levelFile.bricks.length} bricks, ${levelFile.spikes.length} spikes)`
    );

    const level_ctx = this._game_ctx.level_ctx;

    // solid grid — always rebuild from current level dimensions + bricks + spikes
    this._solid_grid_system = new SolidGridSystem(level_ctx.width_cells, level_ctx.height_cells);

    // stick runner
    if (!this._stick_runner) {
      this._stick_runner = new StickRunner({
        pos: this.currentSpawnPos(),
      });
      
	  this.add(this._stick_runner);
    }

    if (!this._runner_controller) {
      this._runner_controller = new RunnerController(
        this._stick_runner,
        this._game_ctx
      );
    }

    if (!this._runner_state_switcher) {
      this._runner_state_switcher = new RunnerStateSwitcher(
        this._stick_runner,
        this._game_ctx
      );
    }

    // movement resolve + contact checkers need the solid grid — recreate when grid is new
    this._runner_move_buffer_resolve = new RunnerMovementBufferResolve(
      this._stick_runner,
      this._game_ctx,
      this._solid_grid_system
    );

    this._runner_ground_checker = new RunnerGroundChecker(
      this._stick_runner,
      this._game_ctx,
      this._solid_grid_system
    );

    this._wall_slide_check = new RunnerWallSlideCheck(
      this._stick_runner,
      this._game_ctx,
      this._solid_grid_system
    );

    this._spike_contact_check = new RunnerSpikeContactCheck(
      this._stick_runner,
      this._game_ctx,
      this._solid_grid_system
    );

    this._edge_contact_check = new RunnerEdgeContactCheck(
      this._stick_runner,
      this._game_ctx
    );

    if (!this._on_runner_death) {
      this._on_runner_death = new OnRunnerDeath(
        this._game_ctx,
        () => this.resetGameplay()
      );
    }

    if (!this._runner_death_vfx) {
      this._runner_death_vfx = new RunnerDeathVfx(
        this._stick_runner,
        this._game_ctx,
        this.engine
      );
    }
    
	this._runner_death_vfx.attachToScene((actor) => this.add(actor));

    if (!this._green_trail) {
      this._green_trail = new GreenTrail(
        this._stick_runner,
        this._game_ctx,
        this.engine,
        this._solid_grid_system
      );
    }
    
	this._green_trail.setSolidGrid(this._solid_grid_system);
    this._green_trail.attach_green_trail_to_scene((actor) => this.add(actor));

    if (!this._run_dust) {
      this._run_dust = new RunDust(this._stick_runner, this._game_ctx);
    }
    
	this._run_dust.attachToScene((actor) => this.add(actor));

    if (!this._land_dust) {
      this._land_dust = new LandDust(this._stick_runner, this._game_ctx);
    }
    
	this._land_dust.attach_land_dust_to_scene((actor) => this.add(actor));

    // bricks + spikes from level_ctx
    this.buildSolidsFromLevelCtx();

    // grid is added to scene after the runner so it draws on top
    if (!this._grid) {
      this._grid = new GridDebug(this._game_ctx.settings_ctx, 8);
      this.add(this._grid);
    }

    // electric level edges
    if (!this._levelEdges) {
      this._levelEdges = new LevelEdgeElectric();
      this._levelEdges.ensureMaterial(this.engine);
      this.add(this._levelEdges);
    }
    this._levelEdges.setLevelSize(level_ctx.width_px, level_ctx.height_px);

    // camera
    if (!this._camera_controller) {
      this._camera_controller = new CameraController(this, this._game_ctx);
      this._camera_controller.setFollowTarget(this._stick_runner);
    }

    // camera debug (pure visual, not tickable)
    if (!this._camera_debug) {
      this._camera_debug = new CameraDebug(this._camera_controller, this);
      this.add(this._camera_debug);
    }

    // runner back to spawn + snap camera so we don't start with a long catch-up
    this.resetGameplay();

    // IMPORTANT: order matters.
    this._game_ctx.register_tickable(this._runner_controller);
    this._game_ctx.register_tickable(this._runner_ground_checker);
    this._game_ctx.register_tickable(this._wall_slide_check);
    this._game_ctx.register_tickable(this._stick_runner);
    this._game_ctx.register_tickable(this._runner_move_buffer_resolve);
    this._game_ctx.register_tickable(this._green_trail);
    this._game_ctx.register_tickable(this._run_dust);
    this._game_ctx.register_tickable(this._land_dust);
    this._game_ctx.register_tickable(this._spike_contact_check);
    this._game_ctx.register_tickable(this._edge_contact_check);
    this._game_ctx.register_tickable(this._runner_death_vfx);
    this._game_ctx.register_tickable(this._runner_state_switcher);
    this._game_ctx.register_tickable(this._on_runner_death);
    this._game_ctx.register_tickable(this._camera_controller);
  }

  onPostUpdate(engine: Engine, elapsed: number): void {
    this._game_ctx.update(engine, elapsed);
    this._levelEdges?.updateVisual(engine);
  }

  onDeactivate(): void {
    if (this._stick_runner)					{ this._game_ctx.remove_tickable(this._stick_runner); }
    if (this._runner_controller)			{ this._game_ctx.remove_tickable(this._runner_controller); }
    if (this._runner_state_switcher)		{ this._game_ctx.remove_tickable(this._runner_state_switcher); }
    if (this._runner_move_buffer_resolve)	{ this._game_ctx.remove_tickable(this._runner_move_buffer_resolve); }
    if (this._runner_ground_checker)		{ this._game_ctx.remove_tickable(this._runner_ground_checker); }
    if (this._wall_slide_check)				{ this._game_ctx.remove_tickable(this._wall_slide_check); }
    if (this._spike_contact_check)			{ this._game_ctx.remove_tickable(this._spike_contact_check); }
    if (this._edge_contact_check)			{ this._game_ctx.remove_tickable(this._edge_contact_check); }
    if (this._runner_death_vfx)				{ this._game_ctx.remove_tickable(this._runner_death_vfx); }
    if (this._on_runner_death)				{ this._game_ctx.remove_tickable(this._on_runner_death); }
    if (this._green_trail)					{ this._game_ctx.remove_tickable(this._green_trail);	this._green_trail.clear_green_trail(); }
    if (this._run_dust)					{ this._game_ctx.remove_tickable(this._run_dust);		this._run_dust.clear_run_dust(); }
    if (this._land_dust)					{ this._game_ctx.remove_tickable(this._land_dust);		this._land_dust.clear_land_dust(); }
    if (this._camera_controller)			{ this._game_ctx.remove_tickable(this._camera_controller); }
  }

  /** current spawn from level_ctx.runnerStart, or the hard-coded fallback */
  private currentSpawnPos(): Vector {
    const start = this._game_ctx.level_ctx.runnerStart;
    if (start) return vec(start.x, start.y);
    return FALLBACK_RUNNER_SPAWN.clone();
  }

  /** runner + camera only. solids stay; they come from level_ctx. */
  private resetGameplay(): void {
    if (!this._stick_runner) return;

    this._stick_runner.resetRunner(this._game_ctx, this.currentSpawnPos());
    this._runner_death_vfx?.clear_runner_death_vfx();
    this._green_trail?.clear_green_trail();
    this._run_dust?.clear_run_dust();
    this._land_dust?.clear_land_dust();
    this._camera_controller?.snapToTarget();
  }

  /** load visual solids + register occupancy from level_ctx */
  private buildSolidsFromLevelCtx(): void {
    // clear previous visual actors (fresh scene instance normally starts empty)
    for (const actor of this._bricks) {
      actor.kill();
    }
    
	for (const actor of this._spikes) {
      actor.kill();
    }
    
	this._bricks = [];
    this._spikes = [];

    const level_ctx = this._game_ctx.level_ctx;
    
	if (!this._solid_grid_system) return;

    this._solid_grid_system.clearSolidData();

    for (const b of level_ctx.bricks) {
      const def = brickDef(b.type);
      const actor = createBrick(this.engine, { pos: vec(b.x, b.y), type: b.type });
      this.add(actor);
      this._bricks.push(actor);
      this._solid_grid_system.registerRect(b.x, b.y, def.width, def.height);
    }

    for (const s of level_ctx.spikes) {
      const def = spikeDef(s.type);
      
	  const actor = createSpike(this.engine, {
        spike_pos: vec(s.x, s.y),
        spike_type: s.type,
        spike_facing: s.facing,
      });
      
	  this.add(actor);
      this._spikes.push(actor);
      
	  this._solid_grid_system.registerRect(s.x, s.y, def.width, def.height);
      this._solid_grid_system.registerSpikeFace(s.x, s.y, def.width, def.height, s.facing);
    }

    console.log(
      `🧱 gameplay_test_scene_2 loaded ${level_ctx.bricks.length} brick(s) + ${level_ctx.spikes.length} spike(s) from level_ctx`
    );
  }

  get solidGrid(): SolidGridSystem {
    if (!this._solid_grid_system) {
      throw new Error('SolidGrid not created yet. Activate the scene first.');
    }

    return this._solid_grid_system;
  }
}
