export const DEFAULT_SHADER = `// glsl2tex demo — アルファ付きプラズマディスク
// ShaderToy 互換: mainImage / iTime / iResolution / iMouse / iChannel0..3
void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = (2.0 * fragCoord - iResolution.xy) / iResolution.y;
    float ang = atan(uv.y, uv.x);
    float r = length(uv);

    float wob = 0.08 * sin(ang * 6.0 - iTime * 2.0)
              + 0.05 * sin(ang * 11.0 + iTime * 3.0);
    float edge = 0.8 + wob;
    float alpha = 1.0 - smoothstep(edge - 0.06, edge, r);

    vec3 col = 0.5 + 0.5 * cos(iTime + r * 5.0 - ang + vec3(0.0, 2.1, 4.2));
    fragColor = vec4(col, alpha);
}
`;
