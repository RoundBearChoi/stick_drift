#version 300 es
precision highp float;

uniform float u_time;
uniform vec2 u_quad_size;     // view size in world px
uniform vec2 u_origin;        // world pos of view top-left
uniform vec2 u_level_size;    // level width/height in world px

in vec2 v_uv;
out vec4 fragColor;

float hash(float n) {
  return fract(sin(n) * 43758.5453123);
}

// sharp segmented zigzag path that travels along the edge
// returns signed perpendicular offset from the true edge
float lightningOffset(float along, float time, float seed, float dir) {
  float speed = 6.5 * dir;              // higher = more obvious crawling
  float scale = 0.22;                   // segment length control
  float pos = along * scale + time * speed + seed;

  float seg = floor(pos);
  float t   = fract(pos);

  // two random heights for this segment and the next
  float h0 = (hash(seg + seed) * 2.0 - 1.0);
  float h1 = (hash(seg + 1.0 + seed) * 2.0 - 1.0);

  // sharp-ish transition so the turns feel abrupt
  float s = smoothstep(0.1, 0.9, t);
  float zigzag = mix(h0, h1, s);

  // extra high-frequency spikes that also travel
  float spikes = (hash(along * 0.9 + time * 9.0 * dir + seed) - 0.5) * 0.7;

  return (zigzag + spikes) * 5.8;       // amplitude in world px
}

void main() {
  vec2 world = u_origin + v_uv * u_quad_size;

  float dLeft   = world.x;
  float dRight  = u_level_size.x - world.x;
  float dTop    = world.y;
  float dBottom = u_level_size.y - world.y;

  float minD = min(min(dLeft, dRight), min(dTop, dBottom));

  // wider band so the zigzags have room to stick out
  const float MAX_THICK = 14.0;
  if (minD > MAX_THICK || minD < -3.0) {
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

  // main bolt travels one way, secondary strand the other
  float off1 = lightningOffset(along, u_time, 0.0, 1.0);
  float off2 = lightningOffset(along, u_time * 1.35, 17.3, -1.0) * 0.7;

  float dist1 = abs(minD - off1);
  float dist2 = abs(minD - off2);

  // thin bright cores
  float core1 = 1.0 - smoothstep(0.0, 0.9, dist1);
  float core2 = 1.0 - smoothstep(0.0, 0.7, dist2);
  float core  = max(core1, core2 * 0.75);

  // softer outer glow around both strands
  float glow1 = 1.0 - smoothstep(0.0, 3.2, dist1);
  float glow2 = 1.0 - smoothstep(0.0, 2.4, dist2);
  float glow  = max(glow1, glow2 * 0.5);

  if (core + glow <= 0.01) {
    fragColor = vec4(0.0);
    return;
  }

  // Quake-style electric: white-blue core, cyan outer
  vec3 coreCol = vec3(0.95, 0.98, 1.0);
  vec3 glowCol = vec3(0.35, 0.75, 1.0);
  vec3 col = mix(glowCol, coreCol, core);

  // aggressive flicker
  float flicker = 0.7 + 0.3 * sin(u_time * 28.0 + along * 0.15);
  flicker *= 0.85 + 0.15 * hash(floor(u_time * 12.0) + along * 0.05);
  col *= flicker;

  float alpha = max(core, glow * 0.55);
  alpha *= 1.0 - smoothstep(MAX_THICK * 0.6, MAX_THICK, abs(minD));

  fragColor = vec4(col * alpha, alpha);
}
