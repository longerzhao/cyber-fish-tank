(function (global) {
  'use strict';
  const CT = (global.CyberTank = global.CyberTank || {});

  // 一个覆盖全屏的三角形，不需要顶点缓冲
  const FULLSCREEN_VS = `#version 300 es
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

  const COMMON = `#version 300 es
precision highp float;
float sdRoundBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}`;

  // 背景：点阵背板、水面光柱、焦散。全部加色叠加到场景缓冲
  const BACKGROUND_FS = COMMON + `
in vec2 vUv;
uniform vec2 uRes;
uniform vec4 uRect;
uniform float uRadius;
uniform float uScale;
uniform float uTime;
uniform vec3 uWater;
uniform float uBright;
out vec4 o;

float caustic(vec2 uv, float t) {
  vec2 p = uv;
  float v = 0.0;
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    p = p * 1.3 + vec2(sin(p.y * 2.1 + t * (0.55 + fi * 0.17)), cos(p.x * 1.9 - t * (0.45 + fi * 0.13))) * 0.35;
    v += 1.0 / (1.0 + 12.0 * abs(sin(p.x) * sin(p.y)));
  }
  return v / 3.0;
}

void main() {
  vec2 px = vec2(vUv.x, 1.0 - vUv.y) * uRes;
  vec2 c = uRect.xy + uRect.zw * 0.5;
  float mask = 1.0 - smoothstep(-1.0, 1.0, sdRoundBox(px - c, uRect.zw * 0.5, uRadius));
  if (mask <= 0.0) { o = vec4(0.0); return; }

  vec2 cpx = px / uScale;
  vec2 q = (px - uRect.xy) / uRect.zw;

  vec2 g = fract(cpx / 26.0) - 0.5;
  float dotv = smoothstep(1.7, 0.5, length(g) * 26.0);

  float sx = cpx.x + cpx.y * 0.45;
  float shaft = pow(0.5 + 0.5 * sin(sx * 0.021 + uTime * 0.25), 5.0)
              + 0.6 * pow(0.5 + 0.5 * sin(sx * 0.037 - uTime * 0.18 + 1.7), 7.0);
  shaft *= smoothstep(1.05, 0.0, q.y);

  float cz = smoothstep(0.42, 0.95, caustic(cpx * 0.012, uTime));
  float band = smoothstep(0.5, 0.0, q.y) * 0.9 + smoothstep(0.62, 1.0, q.y) * 1.1;

  float water = (0.055 + 0.17 * cz * band + 0.085 * shaft + 0.075 * dotv) * mask * uBright;
  o = vec4(uWater * water, 0.0);
}`;

  // 霓虹线条：软边 + 亮芯
  const RIBBON_VS = `#version 300 es
layout(location = 0) in vec2 aPos;
layout(location = 1) in vec4 aColor;
layout(location = 2) in float aSide;
uniform vec2 uRes;
out vec4 vColor;
out float vSide;
void main() {
  vec2 p = aPos / uRes * 2.0 - 1.0;
  gl_Position = vec4(p.x, -p.y, 0.0, 1.0);
  vColor = aColor;
  vSide = aSide;
}`;

  const RIBBON_FS = `#version 300 es
precision highp float;
in vec4 vColor;
in float vSide;
uniform float uCore;
out vec4 o;
void main() {
  float e = 1.0 - abs(vSide);
  float soft = smoothstep(0.0, 1.0, e);
  float core = smoothstep(0.45, 1.0, e);
  vec3 c = mix(vColor.rgb, vec3(1.0), core * uCore);
  o = vec4(c * vColor.a * soft, 0.0);
}`;

  // 泛光：降采样（第一级带阈值）
  const DOWN_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uTexel;
uniform float uThresh;
out vec4 o;
void main() {
  vec3 c = texture(uTex, vUv + uTexel * vec2(-1.0, -1.0)).rgb
         + texture(uTex, vUv + uTexel * vec2(1.0, -1.0)).rgb
         + texture(uTex, vUv + uTexel * vec2(-1.0, 1.0)).rgb
         + texture(uTex, vUv + uTexel * vec2(1.0, 1.0)).rgb;
  c *= 0.25;
  if (uThresh > 0.0) {
    float l = max(c.r, max(c.g, c.b));
    c *= smoothstep(uThresh * 0.4, uThresh * 2.0, l);
  }
  o = vec4(c, 1.0);
}`;

  // 可分离高斯模糊（5 次双线性采样）
  const BLUR_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uDir;
out vec4 o;
void main() {
  vec3 c = texture(uTex, vUv).rgb * 0.2270270270;
  c += texture(uTex, vUv + uDir * 1.3846153846).rgb * 0.3162162162;
  c += texture(uTex, vUv - uDir * 1.3846153846).rgb * 0.3162162162;
  c += texture(uTex, vUv + uDir * 3.2307692308).rgb * 0.0702702703;
  c += texture(uTex, vUv - uDir * 3.2307692308).rgb * 0.0702702703;
  o = vec4(c, 1.0);
}`;

  // 合成：色差、泛光、扫描线、噪点、暗角，并换算成预乘 alpha 输出
  const COMPOSITE_FS = COMMON + `
in vec2 vUv;
uniform sampler2D uScene;
uniform sampler2D uB0;
uniform sampler2D uB1;
uniform sampler2D uB2;
uniform vec2 uRes;
uniform vec4 uRect;
uniform float uRadius;
uniform float uScale;
uniform float uTime;
uniform float uBloom;
uniform float uBright;
uniform float uBackdrop;
uniform float uScan;
uniform float uAberr;
uniform vec3 uTint;
out vec4 o;

void main() {
  vec2 px = vec2(vUv.x, 1.0 - vUv.y) * uRes;
  vec2 c = uRect.xy + uRect.zw * 0.5;
  vec2 hs = uRect.zw * 0.5;
  float mask = 1.0 - smoothstep(-1.0, 1.0, sdRoundBox(px - c, hs, uRadius));

  vec2 dir = (px - c) / uRes.y;
  vec2 off = dir * uAberr * uScale / uRes;
  vec3 s;
  s.r = texture(uScene, vUv + off).r;
  s.g = texture(uScene, vUv).g;
  s.b = texture(uScene, vUv - off).b;
  vec3 bloom = texture(uB0, vUv).rgb * 0.6 + texture(uB1, vUv).rgb * 0.45 + texture(uB2, vUv).rgb * 0.35;
  vec3 col = (s + bloom * uBloom) * mask;

  float sl = 0.5 + 0.5 * sin(px.y / uScale * 1.5707963);
  col *= mix(1.0, 0.84 + 0.16 * sl, uScan);
  col += (hash12(px / uScale + fract(uTime * 7.31) * 113.0) - 0.5) * 0.02 * mask;

  float r = length((px - c) / hs);
  float vig = 1.0 - 0.4 * smoothstep(0.55, 1.35, r);
  col = max(col, 0.0) * vig;

  float lum = max(col.r, max(col.g, col.b));
  float a = clamp(lum * 1.5 + uBackdrop * mask * vig, 0.0, 1.0);
  col = min(col, vec3(a));
  col += uTint * uBackdrop * mask * vig;
  o = vec4(min(col * uBright, vec3(a)), a);
}`;

  CT.shaders = {
    FULLSCREEN_VS: FULLSCREEN_VS,
    BACKGROUND_FS: BACKGROUND_FS,
    RIBBON_VS: RIBBON_VS,
    RIBBON_FS: RIBBON_FS,
    DOWN_FS: DOWN_FS,
    BLUR_FS: BLUR_FS,
    COMPOSITE_FS: COMPOSITE_FS,
  };
})(window);
