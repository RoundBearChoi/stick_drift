import { Actor } from 'excalibur';

export const Z_ORDER = {
  debug_grid: 1,
  runner: 10,
  runner_vfx: 100,
  environment: 150,
  debug_graphics: 200,
  runner_shader_effects: 300,
  hud: 1000,
} as const;

export type ZOrderLayer = keyof typeof Z_ORDER;

export function assignZ(actor: Actor, layer: ZOrderLayer): void {
  actor.z = Z_ORDER[layer];
}
