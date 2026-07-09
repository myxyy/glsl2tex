export const VERTEX_SRC = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

export const PRELUDE_SRC = `#version 300 es
precision highp float;
precision highp int;
uniform vec3  iResolution;
uniform float iTime;
uniform float iTimeDelta;
uniform float iFrameRate;
uniform int   iFrame;
uniform vec4  iMouse;
uniform vec4  iDate;
uniform float iSampleRate;
uniform sampler2D iChannel0;
uniform sampler2D iChannel1;
uniform sampler2D iChannel2;
uniform sampler2D iChannel3;
uniform vec3  iChannelResolution[4];
uniform float iChannelTime[4];
out vec4 glsl2tex_FragColor;
#line 1
`;

export const MAIN_WRAPPER_SRC = `
void main() {
  vec4 c = vec4(0.0, 0.0, 0.0, 1.0);
  mainImage(c, gl_FragCoord.xy);
  glsl2tex_FragColor = c;
}`;

/** Fallback offset if the driver ignores the #line directive. */
export const PRELUDE_LINE_COUNT = PRELUDE_SRC.split('\n').length - 1;

export function buildFragmentSource(userSrc: string): string {
  return PRELUDE_SRC + userSrc + MAIN_WRAPPER_SRC;
}
