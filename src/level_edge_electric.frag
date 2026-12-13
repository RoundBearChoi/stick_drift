#version 300 es
precision highp float;

uniform float u_time;
uniform vec2 u_quad_size;     // view size in world px
uniform vec2 u_origin;        // world pos of view top-left
uniform vec2 u_level_size;    // level width/height in world px

in vec2 v_uv;
out vec4 fragColor;

// cheap hash for jagged noise
float hash(float n) {
  return fract(sin(n) * 43758.5453);
}

// multi-octave jagged noise along an edge
float electricNoise(float along, float time) {
  float n = 0.0;
  n += sin(along * 0.08 + time * 3.1) * 0.45;
  n += sin(along * 0.31 + time * 7.4) * 0.25;
  n += (hash(along * 0.5 + time * 2.0) - 0.5) * 0.35; // sharp breaks
  n += (hash(along * 1.7 + time * 5.3) - 0.5) * 0.2;
  return n;
}

void main() {
  vec2 world = u_origin + v_uv * u_quad_size;

  // distance to each edge
  float dLeft   = world.x;
  float dRight  = u_level_size.x - world.x;
  float dTop    = world.y;
  float dBottom = u_level_size.y - world.y;

  float minD = min(min(dLeft, dRight), min(dTop, dBottom));

  // only care about a band around the edges
  const float MAX_THICK = 7.0;
  if (minD > MAX_THICK || minD < -2.0) {
    fragColor = vec4(0.0);
    return;
  }

  // which edge and the "along" coordinate for that edge
  float along;
  if (dLeft <= dRight && dLeft <= dTop && dLeft <= dBottom) {
    along = world.y;
  } else if (dRight <= dLeft && dRight <= dTop && dRight <= dBottom) {
    along = world.y;
  } else if (dTop <= dBottom) {
    along = world.x;
  } else {
    along = world.x;
  }

  // jagged offset that makes the line wiggle/spike
  float n = electricNoise(along, u_time);
  float jagged = abs(n) * 2.8;               // how far the spikes stick out
  float thickness = 1.4 + jagged * 0.6;      // base + spikes

  // soft edge of the electric line
  float edge = abs(minD) - thickness * 0.5;
  float alpha = 1.0 - smoothstep(0.0, 1.2, edge);
  if (alpha <= 0.0) {
    fragColor = vec4(0.0);
    return;
  }

  // electric color: hot core → cooler outer
  vec3 core = vec3(1.0, 1.0, 0.85);          // bright white-yellow
  vec3 glow = vec3(0.4, 0.9, 1.0);           // electric cyan
  float coreMask = 1.0 - smoothstep(0.0, 1.0, abs(minD) / thickness);
  vec3 col = mix(glow, core, coreMask);

  // slight flicker
  float flicker = 0.85 + 0.15 * sin(u_time * 18.0 + along * 0.2);
  col *= flicker;

  // stronger near the true edge, fade as we go outward
  float presence = alpha * (1.0 - smoothstep(0.0, MAX_THICK, abs(minD)));
  fragColor = vec4(col * presence, presence * 0.9);
}
