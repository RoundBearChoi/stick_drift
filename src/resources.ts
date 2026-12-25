import { TerminalLoader } from './terminal_loader';
import { debugFontSource } from './debug_font';
/** plugin-aesprite loads + parses the files and convert them to excalibur's graphics objects */
import { AsepriteResource } from '@excaliburjs/plugin-aseprite';
import { ImageSource, Sound } from 'excalibur';

export const Resources = {
  stick_runner_idle: new AsepriteResource('./res/sprites/stick_runner_idle.aseprite'),
  stick_runner_run: new AsepriteResource('./res/sprites/stick_runner_run.aseprite'),
  stick_runner_jump: new AsepriteResource('./res/sprites/stick_runner_jump.aseprite'),
  stick_runner_fall: new AsepriteResource('./res/sprites/stick_runner_fall.aseprite'),
  stick_runner_run_accel: new AsepriteResource('./res/sprites/stick_runner_run_accel.aseprite'),
  stick_runner_decel: new AsepriteResource('./res/sprites/stick_runner_decel.aseprite'),
  stick_runner_wall_slide: new AsepriteResource('./res/sprites/stick_runner_wall_slide.aseprite'),

  work_in_progress: new AsepriteResource('./res/sprites/work_in_progress.aseprite'),

  brick_8x8: new AsepriteResource('./res/sprites/8x8_brick_dark_gray.aseprite'),
  brick_16x16: new AsepriteResource('./res/sprites/16x16_brick_dark_gray.aseprite'),
  spikes_16x16: new AsepriteResource('./res/sprites/16x16_spikes_pink.aseprite'),

  run_dust: new AsepriteResource('./res/sprites/run_dust.aseprite'),

  land_dust: new ImageSource('./res/sprites/land_dust.png'),

  editor_green_dot: new ImageSource('./res/sprites/editor_green_dot.png'),
  editor_runner_start_x: new ImageSource('./res/sprites/editor_runner_start_x.png'),

  jump_sound: new Sound('./res/sounds/jump.wav'),
  land_sound: new Sound('./res/sounds/land.wav'),
  blood_splat: new Sound('./res/sounds/blood_splat.wav'),
} as const;

const loader = new TerminalLoader();

// added resources load during excalibur's initial screen
loader.addResource(debugFontSource);
loader.addResource(Resources.stick_runner_idle);
loader.addResource(Resources.stick_runner_run);
loader.addResource(Resources.stick_runner_jump);
loader.addResource(Resources.stick_runner_fall);
loader.addResource(Resources.stick_runner_run_accel);
loader.addResource(Resources.stick_runner_decel);
loader.addResource(Resources.stick_runner_wall_slide);
loader.addResource(Resources.work_in_progress);
loader.addResource(Resources.brick_8x8);
loader.addResource(Resources.brick_16x16);
loader.addResource(Resources.spikes_16x16);
loader.addResource(Resources.run_dust);
loader.addResource(Resources.land_dust);
loader.addResource(Resources.editor_green_dot);
loader.addResource(Resources.editor_runner_start_x);
loader.addResource(Resources.jump_sound);
loader.addResource(Resources.land_sound);
loader.addResource(Resources.blood_splat);

export { loader };
