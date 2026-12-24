import { LevelContext } from './level_context';
import { brickDef } from './brick_type';
import { spikeDef } from './spike_type';
import { CELL_SIZE } from './solid_grid_system';

/**
 * Resize the level to the given cell dimensions.
 * Returns the IDs of any placements that were removed because they
 * no longer fit fully inside the new bounds.
 * Call only outside the frame loop (same rule as replaceAll).
 */
export function resizeLevel(
  level: LevelContext,
  width_cells: number,
  height_cells: number
): number[] {
  if (!Number.isInteger(width_cells) || width_cells <= 0) {
    throw new Error('width_cells must be a positive integer');
  }
  if (!Number.isInteger(height_cells) || height_cells <= 0) {
    throw new Error('height_cells must be a positive integer');
  }

  const newWidthPx = width_cells * CELL_SIZE;
  const newHeightPx = height_cells * CELL_SIZE;

  const toRemove: number[] = [];

  for (const b of level.bricks) {
    const { width, height } = brickDef(b.type);
    if (!isFullyInside(b.x, b.y, width, height, newWidthPx, newHeightPx)) {
      toRemove.push(b.id);
    }
  }

  for (const s of level.spikes) {
    const { width, height } = spikeDef(s.type);
    if (!isFullyInside(s.x, s.y, width, height, newWidthPx, newHeightPx)) {
      toRemove.push(s.id);
    }
  }

  if (toRemove.length > 0) {
    level.removeSolidsByIds(toRemove);
  }

  level.width_cells = width_cells;
  level.height_cells = height_cells;

  return toRemove;
}

function isFullyInside(
  x: number,
  y: number,
  width: number,
  height: number,
  boundW: number,
  boundH: number
): boolean {
  return x >= 0 && y >= 0 && x + width <= boundW && y + height <= boundH;
}
