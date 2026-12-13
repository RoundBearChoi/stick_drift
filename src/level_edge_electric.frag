#version 300 es
precision highp float;

uniform float u_time_ms;      // built-in, set every draw by Excalibur
uniform vec2 u_quad_size;     // view size in world px
uniform vec2 u_origin;        // world pos of view top-left
uniform vec2 u_level_size;    // level width/height in world px

in vec2 v_uv;
out vec4 fragColor;

// layered traveling sine waves along the edge
// returns signed perpendicular offset from the true edge
float waveOffset(float along, float time, float seed, float dir) {
  float speed = 8.0 * dir;   // faster so the travel is obvious

  // primary long wave
  float w1 = sin(along * 0.06 + time * speed + seed) * 5.5;

  // secondary medium wave
  float w2 = sin(along * 0.18 + time * speed * 1.4 + seed * 2.1) * 2.8;

  // small fast ripple
  float w3 = sin(along * 0.55 + time * speed * 2.6 + seed * 3.7) * 1.0;

  return w1 + w2 + w3;
}

void main() {
  float time = u_time_ms * 0.001;

  vec2 world = u_origin + v_uv * u_quad_size;

  float dLeft   = world.x;
  float dRight  = u_level_size.x - world.x;
  float dTop    = world.y;
  float dBottom = u_level_size.y - world.y;

  float minD = min(min(dLeft, dRight), min(dTop, dBottom));

  // wider band so the waves have room to stick out
  const float MAX_THICK = 16.0;
  if (minD > MAX_THICK || minD < -4.0) {
    fragColor = vec4(0.0);
    return;
  }

  // along-edge coordinate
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

  // two wave strands traveling in opposite directions
  float off1 = waveOffset(along, time, 0.0, 1.0);
  float off2 = waveOffset(along, time * 1.15, 11.7, -1.0) * 0.75;

  float dist1 = abs(minD - off1);
  float dist2 = abs(minD - off2);

  // thin bright cores
  float core1 = 1.0 - smoothstep(0.0, 1.1, dist1);
  float core2 = 1.0 - smoothstep(0.0, 0.85, dist2);
  float core  = max(core1, core2 * 0.7);

  // softer outer glow
  float glow1 = 1.0 - smoothstep(0.0, 3.8, dist1);
  float glow2 = 1.0 - smoothstep(0.0, 2.8, dist2);
  float glow  = max(glow1, glow2 * 0.5);

  if (core + glow <= 0.01) {
    fragColor = vec4(0.0);
    return;
  }

  // electric white-blue core, cyan outer
  vec3 coreCol = vec3(0.95, 0.98, 1.0);
  vec3 glowCol = vec3(0.35, 0.75, 1.0);
  vec3 col = mix(glowCol, coreCol, core);

  // mild flicker
  float flicker = 0.82 + 0.18 * sin(time * 22.0 + along * 0.07);
  col *= flicker;

  float alpha = max(core, glow * 0.5);
  alpha *= 1.0 - smoothstep(MAX_THICK * 0.55, MAX_THICK, abs(minD));

  fragColor = vec4(col * alpha, alpha);
}
