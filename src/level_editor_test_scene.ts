import {
  Scene,
  Engine,
  SceneActivationContext,
  Label,
  Actor,
  vec,
  CoordPlane,
  TransformComponent,
  TextAlign,
  Canvas,
} from 'excalibur';
import { GameContext, NATIVE_RESOLUTION } from './game_context';
import { GridDebug } from './debug_grid';
import { LevelEdgeElectric } from './level_edge_electric';
import { createDebugFont } from './debug_font';
import { DraculaColorScheme } from './dracula_color_scheme';
import { NearestMouseToGrid } from './nearest_mouse_to_grid';
import { LevelEditorCamMover } from './level_editor_cam_mover';
import { createBrick } from './brick_creator';
import { applySpikeGraphicFacing, createSpike } from './spike_creator';
import { EditorMode, EditorModeOverlay, ObjectCategory } from './editor_mode_overlay';
import { EditorPlaceTool, EditorPlacedObject } from './editor_place_tool';
import { EditorSelectTool } from './editor_select_tool';
import { EditorMoveTool } from './editor_move_tool';
import { EditorDeleteTool } from './editor_delete_tool';
import { EditorRotateTool } from './editor_rotate_tool';
import { arrBrickPlacement, arrSpikePlacement } from './level_context';
import { SpikeFacing, SpikeType, spikeDef } from './spike_type';
import { assignZ } from './z_order';
import { loadLevelFile, saveLevelFile } from './level_io';
import { resizeLevel } from './level_resize';

export class LevelEditorTestScene extends Scene<GameContext> {
  private _game_ctx!: GameContext;
  private _grid?: GridDebug;
  private _levelEdges?: LevelEdgeElectric;
  private _titleLabel?: Label;
  private _shortcutHint?: Label;
  private _nearestMouse?: NearestMouseToGrid;
  private _camMover?: LevelEditorCamMover;
  private _modeOverlay?: EditorModeOverlay;
  private _placeTool?: EditorPlaceTool;
  private _selectTool?: EditorSelectTool;
  private _moveTool?: EditorMoveTool;
  private _deleteTool?: EditorDeleteTool;
  private _rotateTool?: EditorRotateTool;
  private _brickActors = new Map<number, Actor>(); // visual brick actors are keyed by placement id
  private _spikeActors = new Map<number, Actor>(); // visual spike actors are keyed by placement id
  private _runnerStartMarker?: Actor;
  private _ioBusy = false;
  private readonly _onKeyDown = (e: KeyboardEvent): void => {
    this.handleSaveLoadKey(e);
  };

  /*
  data brick / spike — level_ctx.bricks[] / level_ctx.spikes[]. nothing more than { id, x, y, type, facing? }. no sprite no actor.
  visual brick / spike — the Actor created by createBrick() / createSpike() and stored in the maps. excaliburjs render actors.
  */

  onInitialize(_engine: Engine): void {}

  onActivate(context: SceneActivationContext<GameContext>): void {
    this._game_ctx = context.data!;
    console.log('onActivate level_editor_test_scene');

    // shared debug overlays (same pattern as test_scene_1)
    this._game_ctx.fps_overlay.attach(this);
    this._game_ctx.screen_resolution_debug.attachToScene(this);

    // title text
    if (!this._titleLabel) {
      this._titleLabel = new Label({
        text: 'TEST LEVEL EDITOR',
        pos: vec(8, 8 + 16 + 4),
        font: createDebugFont(),
      });
      this._titleLabel.color = DraculaColorScheme.cyan;
      this._titleLabel.get(TransformComponent)!.coordPlane = CoordPlane.Screen;
      assignZ(this._titleLabel, 'hud');
      this.add(this._titleLabel);
    }

    // save / load / resize hint. right-aligned so both lines share the screen edge.
    if (!this._shortcutHint) {
      this._shortcutHint = new Label({
        text: '[SHIFT+S] SAVE SCENE\n[SHIFT+L] LOAD SCENE\n[SHIFT+R] RESIZE LEVEL',
        pos: vec(NATIVE_RESOLUTION.width - 8, 8),
        font: createDebugFont(TextAlign.Right),
      });
      this._shortcutHint.get(TransformComponent)!.coordPlane = CoordPlane.Screen;
      assignZ(this._shortcutHint, 'hud');
      this.add(this._shortcutHint);
    }
    this._shortcutHint.color = DraculaColorScheme.white;

    if (!this._modeOverlay) {
      this._modeOverlay = new EditorModeOverlay();
    }
    this._modeOverlay.attach(this);

    // grid (8 px cells, same as gameplay)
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
    this._levelEdges.setLevelSize(
      this._game_ctx.level_ctx.width_px,
      this._game_ctx.level_ctx.height_px
    );

    // rebuild visual solids from shared level data (scene instances are fresh each cycle)
    this.rebuildSolidActors();

    // green circle that snaps to nearest grid point under the mouse
    if (!this._nearestMouse) {
      this._nearestMouse = new NearestMouseToGrid();
      this.add(this._nearestMouse);
    }
    this._nearestMouse.setLevelBounds(
      this._game_ctx.level_ctx.width_px,
      this._game_ctx.level_ctx.height_px
    );
    // every enter: back to (0, 0) and wait for mouse movement again
    this._nearestMouse.resetToOrigin();

    if (!this._placeTool) {
      this._placeTool = new EditorPlaceTool(
        this._game_ctx,
        () => this._nearestMouse,
        (placed) => this.spawnPlacedObject(placed)
      );
    }
    this.syncPlacePalette();

    if (!this._selectTool) {
      this._selectTool = new EditorSelectTool(this, this._game_ctx);
    }
    this._selectTool.attach();

    if (!this._moveTool) {
      this._moveTool = new EditorMoveTool(
        this._game_ctx,
        () => this._selectTool!.selectedSolids(),
        (id, x, y) => this.syncSolidActorPos(id, x, y)
      );
    }

    if (!this._deleteTool) {
      this._deleteTool = new EditorDeleteTool(
        this._game_ctx,
        () => this._selectTool!.selectedSolids(),
        (ids) => this.removeSolidActors(ids)
      );
    }

    if (!this._rotateTool) {
      this._rotateTool = new EditorRotateTool(
        () => this._selectTool!.selectedSolids(),
        (id, facing) => this.syncSpikeActorFacing(id, facing)
      );
    }

    this.applyModeVisuals();

    // free camera mover (arrow keys)
    if (!this._camMover) {
      this._camMover = new LevelEditorCamMover(this, this._game_ctx);
    }
    this._game_ctx.register_tickable(this._camMover);

    // restore last editor view (defaults to native center on first visit)
    this.camera.pos.x = this._game_ctx.editor_cam_x;
    this.camera.pos.y = this._game_ctx.editor_cam_y;

    // file dialogs need the keydown turn itself. wasPressed in onPreUpdate is too late.
    window.addEventListener('keydown', this._onKeyDown);

    this.ensureRunnerStartMarker();
    this.updateRunnerStartMarkerFromLevel();
  }

  onPreUpdate(engine: Engine): void {
    const overlay = this._modeOverlay;
    if (!overlay) return;

    const prevMode = overlay.mode;
    overlay.handleInput(engine);
    if (overlay.mode !== prevMode) {
      this.applyModeVisuals();
    }
    this.syncPlacePalette();

    if (overlay.mode === EditorMode.PlaceObjects) {
      this._placeTool?.handle(engine);
      this._nearestMouse?.setGuideDots(this._placeTool?.previewCells() ?? []);
    } else {
      this._selectTool?.handle(engine);
      this._moveTool?.handle(engine);
      this._deleteTool?.handle(engine);
      this._rotateTool?.handle(engine);
    }
  }

  onPostUpdate(engine: Engine, elapsed: number): void {
    this._game_ctx.update(engine, elapsed);
    this._levelEdges?.updateVisual(engine);
  }

  onDeactivate(): void {
    window.removeEventListener('keydown', this._onKeyDown);

    this._game_ctx.editor_cam_x = Math.round(this.camera.pos.x);
    this._game_ctx.editor_cam_y = Math.round(this.camera.pos.y);

    if (this._camMover) {
      this._game_ctx.remove_tickable(this._camMover);
    }
    this._selectTool?.cancelDrag();
    this._placeTool?.cancelDrag();
    this._nearestMouse?.setGuideDots([]);
  }

  private handleSaveLoadKey(e: KeyboardEvent): void {
    if (e.repeat || this._ioBusy) return;
    if (!e.shiftKey || e.ctrlKey || e.altKey || e.metaKey) return;

    if (e.code === 'KeyR') {
      e.preventDefault();
      e.stopPropagation();
      this.resizeLevelFromPrompt();
      return;
    }

    if (e.code !== 'KeyS' && e.code !== 'KeyL') return;

    e.preventDefault();
    e.stopPropagation();
    this._ioBusy = true;

    const job = e.code === 'KeyS' ? this.saveLevel() : this.load_level_to_level_ctx();
    void job.finally(() => {
      this._ioBusy = false;
    });
  }

  private resizeLevelFromPrompt(): void {
    const level = this._game_ctx.level_ctx;
    const current = `${level.width_cells}x${level.height_cells}`;
    const raw = window.prompt('Level size in cells (width x height):', current);
    if (raw === null) return; // cancelled

    const parsed = parseSizeInput(raw);
    if (!parsed) {
      window.alert('Invalid size. Use positive integers in the form "160x90".');
      return;
    }

    const { width, height } = parsed;
    if (width === level.width_cells && height === level.height_cells) return;

    try {
      const removedIds = resizeLevel(level, width, height);
      if (removedIds.length > 0) {
        this.removeSolidActors(removedIds);
      }
      this.syncLevelBoundsVisuals();
      console.log(
        `resized level to ${width}x${height} cells` +
          (removedIds.length > 0 ? ` (removed ${removedIds.length} out-of-bounds)` : '')
      );
    } catch (err) {
      console.error('level resize failed', err);
      window.alert('Resize failed. See console.');
    }
  }

  private async saveLevel(): Promise<void> {
    try {
      const saved = await saveLevelFile(this._game_ctx.level_ctx);
      if (!saved) return;
      const level = this._game_ctx.level_ctx;
      console.log(
        `saved level (${level.bricks.length} bricks, ${level.spikes.length} spikes)`
      );
    } catch (err) {
      console.error('level save failed', err);
    }
  }

  private async load_level_to_level_ctx(): Promise<void> {
    try {
      const file = await loadLevelFile();

      if (!file) return;

      this._game_ctx.level_ctx.replaceAll(
        file.width_cells,
        file.height_cells,
        file.bricks,
        file.spikes,
        file.runner_start ?? null
      );

      this._selectTool?.clear();
      this._placeTool?.cancelDrag();
      this._nearestMouse?.setGuideDots([]);
      this.rebuildSolidActors();
      this.updateRunnerStartMarkerFromLevel();
      this.syncLevelBoundsVisuals();

      console.log(
        `loaded level (${file.bricks.length} bricks, ${file.spikes.length} spikes)`
      );
    } catch (err) {
      console.error('level load failed', err);
    }
  }

  private syncLevelBoundsVisuals(): void {
    const level = this._game_ctx.level_ctx;
    this._levelEdges?.setLevelSize(level.width_px, level.height_px);
    this._nearestMouse?.setLevelBounds(level.width_px, level.height_px);
  }

  private syncPlacePalette(): void {
    if (!this._placeTool || !this._modeOverlay) return;
    this._placeTool.activeCategory = this._modeOverlay.category;
    this._placeTool.activeBrickType = this._modeOverlay.brickType;
    this._placeTool.activeSpikeType = this._modeOverlay.spikeType;
    this._placeTool.activeSpikeFacing = this._modeOverlay.spikeFacing;
  }

  private applyModeVisuals(): void {
    const mode = this._modeOverlay?.mode ?? EditorMode.PlaceObjects;
    const isPlace = mode === EditorMode.PlaceObjects;

    if (this._nearestMouse) {
      this._nearestMouse.graphics.visible = isPlace;
      if (!isPlace) {
        this._nearestMouse.setGuideDots([]);
      }
    }
    this._selectTool?.setActive(!isPlace);
    if (!isPlace) {
      this._placeTool?.cancelDrag();
    }
  }

  private spawnPlacedObject(obj: EditorPlacedObject): void {
    if (obj.category === ObjectCategory.RunnerStart) {
      this.updateRunnerStartMarker(obj.array.x, obj.array.y);
      return;
    }
    if (obj.category === ObjectCategory.Spikes) {
      this.spawnSpikeActor(obj.array);
      return;
    }
    this.spawnBrickActor(obj.array);
  }

  private ensureRunnerStartMarker(): void {
    if (this._runnerStartMarker) return;

    const size = 16;
    const green = DraculaColorScheme.green.toString();

    const xGraphic = new Canvas({
      width: size,
      height: size,
      cache: true,
      draw: (ctx) => {
        ctx.strokeStyle = green;
        ctx.lineWidth = 2;
        ctx.lineCap = 'square';
        // two diagonals, inset so the stroke stays fully inside the canvas
        ctx.beginPath();
        ctx.moveTo(2, 2);
        ctx.lineTo(size - 2, size - 2);
        ctx.moveTo(size - 2, 2);
        ctx.lineTo(2, size - 2);
        ctx.stroke();
      },
    });

    this._runnerStartMarker = new Actor({
      name: 'runner-start-marker',
      pos: vec(0, 0),
    });

    this._runnerStartMarker.graphics.use(xGraphic);
    // center the 16x16 canvas on the snap point
    this._runnerStartMarker.graphics.anchor = vec(0.5, 0.5);

    assignZ(this._runnerStartMarker, 'hud');
    this._runnerStartMarker.graphics.visible = false;
    this.add(this._runnerStartMarker);
  }

  private updateRunnerStartMarker(x: number, y: number): void {
    this.ensureRunnerStartMarker();
    if (!this._runnerStartMarker) return;
    this._runnerStartMarker.pos.x = x;
    this._runnerStartMarker.pos.y = y;
    this._runnerStartMarker.graphics.visible = true;
  }

  private updateRunnerStartMarkerFromLevel(): void {
    const start = this._game_ctx.level_ctx.runnerStart;
    if (start) {
      this.updateRunnerStartMarker(start.x, start.y);
    } else if (this._runnerStartMarker) {
      this._runnerStartMarker.graphics.visible = false;
    }
  }

  private spawnBrickActor(placed: arrBrickPlacement): void {
    const actor = createBrick(this.engine, {
      pos: vec(placed.x, placed.y),
      type: placed.type,
    });
    this.add(actor);
    this._brickActors.set(placed.id, actor);
  }

  private spawnSpikeActor(placed: arrSpikePlacement): void {
    const actor = createSpike(this.engine, {
      spike_pos: vec(placed.x, placed.y),
      spike_type: placed.type,
      spike_facing: placed.facing,
    });
    this.add(actor);
    this._spikeActors.set(placed.id, actor);
  }

  private syncSolidActorPos(id: number, x: number, y: number): void {
    const actor = this._brickActors.get(id) ?? this._spikeActors.get(id);
    if (!actor) return;
    actor.pos.x = x;
    actor.pos.y = y;
  }

  private syncSpikeActorFacing(id: number, facing: SpikeFacing): void {
    const actor = this._spikeActors.get(id);
    if (!actor) return;

    const placed = this._game_ctx.level_ctx.spikes.find((s) => s.id === id);
    const def = spikeDef(placed?.type ?? SpikeType.Spike16x16);
    applySpikeGraphicFacing(actor, facing, def.width, def.height);
  }

  private removeSolidActors(ids: number[]): void {
    for (const id of ids) {
      const brick = this._brickActors.get(id);
      if (brick) {
        brick.kill();
        this._brickActors.delete(id);
      }

      const spike = this._spikeActors.get(id);
      if (spike) {
        spike.kill();
        this._spikeActors.delete(id);
      }
    }

    this._selectTool?.clear();
  }

  /** clear scene solid actors and recreate them from level_ctx */
  private rebuildSolidActors(): void {
    for (const actor of this._brickActors.values()) {
      actor.kill();
    }
    for (const actor of this._spikeActors.values()) {
      actor.kill();
    }
    this._brickActors.clear();
    this._spikeActors.clear();

    for (const b of this._game_ctx.level_ctx.bricks) {
      this.spawnBrickActor(b);
    }
    for (const s of this._game_ctx.level_ctx.spikes) {
      this.spawnSpikeActor(s);
    }

    this.updateRunnerStartMarkerFromLevel();
  }
}

function parseSizeInput(raw: string): { width: number; height: number } | null {
  const m = raw.trim().match(/^(\d+)\s*[xX]\s*(\d+)$/);
  if (!m) return null;
  const width = Number(m[1]);
  const height = Number(m[2]);
  if (!Number.isInteger(width) || width <= 0) return null;
  if (!Number.isInteger(height) || height <= 0) return null;
  return { width, height };
}
