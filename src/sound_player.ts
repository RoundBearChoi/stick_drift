import { Resources } from './resources';

/**
 * Thin wrapper around the loaded sounds.
 * Keeps play calls in one place so volume / future pooling / mute can live here.
 */
class SoundPlayer {
  playJump(): void {
    // higher / lighter tone — already baked into the wav
    void Resources.jump_sound.play(0.55);
  }

  playLand(): void {
    // lower / stiffer tone
    void Resources.land_sound.play(0.9);
  }

  playBloodSplat(): void {
    void Resources.blood_splat.play(0.85);
  }
}

// lives at the top level of the module, not inside a class or function
// global single instance
export const soundPlayer = new SoundPlayer();
