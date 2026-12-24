import {
  Actor,
  Color,
  Engine,
  Material,
  Rectangle,
  vec,
} from 'excalibur';
import { NATIVE_RESOLUTION } from './game_context';
import { assignZ } from './z_order';
import FRAGMENT from './level_edge_electric.frag';

const VIEW_QUAD = new Rectangle({
  width: NATIVE_RESOLUTION.width,
  height: NATIVE_RESOLUTION.height,
  color: Color.White,
});

/**
 * Full-view camera-following quad that draws jagged electric lines
 * on the four level edges via a custom fragment shader.
 * Pure visual — kill logic lives in RunnerEdgeContactCheck.
 */
export class LevelEdgeElectric extends Actor {
  private _material: Material | null = null;
  private _levelWidth = 0;
  private _levelHeight = 0;

  constructor() {
    super({
      name: 'LevelEdgeElectric',
      anchor: vec(0.5, 0.5),
      width: NATIVE_RESOLUTION.width,
      height: NATIVE_RESOLUTION.height,
    });

    assignZ(this, 'debug_graphics');
    this.graphics.use(VIEW_QUAD);
    this.graphics.forceOnScreen = true;
  }

  ensureMaterial(engine: Engine): void {
    if (this._material) return;

    this._material = engine.graphicsContext.createMaterial({
      name: 'level-edge-electric',
      fragmentSource: FRAGMENT,
    });
    this.graphics.material = this._material;
  }

  setLevelSize(widthPx: number, heightPx: number): void {
    this._levelWidth = widthPx;
    this._levelHeight = heightPx;
  }

  /**
   * Call once per frame (from scene onPostUpdate).
   * Positions the quad on the camera and pushes uniforms.
   */
  updateVisual(engine: Engine): void {
    const material = this._material;
    if (!material) return;

    const cam = engine.currentScene.camera;
    if (!cam) return;

    // keep the quad centered on the camera
    this.pos = vec(cam.pos.x, cam.pos.y);

    const originX = cam.pos.x - NATIVE_RESOLUTION.width / 2;
    const originY = cam.pos.y - NATIVE_RESOLUTION.height / 2;

    material.update((shader) => {
      shader.trySetUniformFloat('u_time', engine.clock.elapsed() / 1000);
      shader.trySetUniformFloatVector(
        'u_quad_size',
        vec(NATIVE_RESOLUTION.width, NATIVE_RESOLUTION.height)
      );
      shader.trySetUniformFloatVector('u_origin', vec(originX, originY));
      shader.trySetUniformFloatVector(
        'u_level_size',
        vec(this._levelWidth, this._levelHeight)
      );
    });
  }
}
