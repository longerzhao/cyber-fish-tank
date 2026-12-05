(function (global) {
  'use strict';
  const CT = (global.CyberTank = global.CyberTank || {});
  const S = CT.shaders;

  CT.createRenderer = function (canvas) {
    const gl = canvas.getContext('webgl2', {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    if (!gl) throw new Error('WebGL2 不可用');

    const progBg = CT.gl.program(gl, S.FULLSCREEN_VS, S.BACKGROUND_FS);
    const progRib = CT.gl.program(gl, S.RIBBON_VS, S.RIBBON_FS);
    const progDown = CT.gl.program(gl, S.FULLSCREEN_VS, S.DOWN_FS);
    const progBlur = CT.gl.program(gl, S.FULLSCREEN_VS, S.BLUR_FS);
    const progComp = CT.gl.program(gl, S.FULLSCREEN_VS, S.COMPOSITE_FS);

    const emptyVao = gl.createVertexArray();
    const ribbons = new CT.Ribbons(gl, 32000);

    let W = 0, H = 0;
    let scene = null;
    let levels = [];

    function resize(w, h) {
      W = w;
      H = h;
      if (scene) CT.gl.freeTarget(gl, scene);
      for (const lv of levels) {
        CT.gl.freeTarget(gl, lv.a);
        CT.gl.freeTarget(gl, lv.b);
      }
      levels = [];
      scene = CT.gl.target(gl, w, h);
      let lw = w, lh = h;
      for (let i = 0; i < 3; i++) {
        lw = Math.max(2, lw >> 1);
        lh = Math.max(2, lh >> 1);
        levels.push({ a: CT.gl.target(gl, lw, lh), b: CT.gl.target(gl, lw, lh) });
      }
    }

    function pass(prog, target) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fbo : null);
      gl.viewport(0, 0, target ? target.w : W, target ? target.h : H);
      gl.useProgram(prog.program);
    }

    function bindTex(unit, tex, loc) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(loc, unit);
    }

    function drawFs() {
      gl.bindVertexArray(emptyVao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    function draw(o) {
      const th = o.theme, rect = o.sim.rect;
      const radius = o.sim.radius, scale = o.dpr;

      // 1. 场景缓冲：背景 + 线条，全部加色混合
      gl.bindFramebuffer(gl.FRAMEBUFFER, scene.fbo);
      gl.viewport(0, 0, W, H);
      gl.disable(gl.BLEND);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);

      pass(progBg, scene);
      gl.uniform2f(progBg.uniforms.uRes, W, H);
      gl.uniform4f(progBg.uniforms.uRect, rect.x, rect.y, rect.w, rect.h);
      gl.uniform1f(progBg.uniforms.uRadius, radius);
      gl.uniform1f(progBg.uniforms.uScale, scale);
      gl.uniform1f(progBg.uniforms.uTime, o.time);
      gl.uniform3fv(progBg.uniforms.uWater, th.water);
      gl.uniform1f(progBg.uniforms.uBright, o.bright);
      drawFs();

      ribbons.begin();
      o.sim.build(ribbons, th, o.bright);
      gl.useProgram(progRib.program);
      gl.uniform2f(progRib.uniforms.uRes, W, H);
      gl.uniform1f(progRib.uniforms.uCore, 0.55);
      ribbons.flush();
      gl.disable(gl.BLEND);

      // 2. 泛光：三级降采样 + 可分离模糊
      let src = scene;
      for (let i = 0; i < levels.length; i++) {
        const lv = levels[i];
        pass(progDown, lv.a);
        bindTex(0, src.tex, progDown.uniforms.uTex);
        gl.uniform2f(progDown.uniforms.uTexel, 1 / src.w, 1 / src.h);
        gl.uniform1f(progDown.uniforms.uThresh, i === 0 ? 0.1 : 0);
        drawFs();

        pass(progBlur, lv.b);
        bindTex(0, lv.a.tex, progBlur.uniforms.uTex);
        gl.uniform2f(progBlur.uniforms.uDir, 1 / lv.a.w, 0);
        drawFs();

        pass(progBlur, lv.a);
        bindTex(0, lv.b.tex, progBlur.uniforms.uTex);
        gl.uniform2f(progBlur.uniforms.uDir, 0, 1 / lv.a.h);
        drawFs();

        src = lv.a;
      }

      // 3. 合成到画布（预乘 alpha，背景透明）
      pass(progComp, null);
      bindTex(0, scene.tex, progComp.uniforms.uScene);
      bindTex(1, levels[0].a.tex, progComp.uniforms.uB0);
      bindTex(2, levels[1].a.tex, progComp.uniforms.uB1);
      bindTex(3, levels[2].a.tex, progComp.uniforms.uB2);
      gl.uniform2f(progComp.uniforms.uRes, W, H);
      gl.uniform4f(progComp.uniforms.uRect, rect.x, rect.y, rect.w, rect.h);
      gl.uniform1f(progComp.uniforms.uRadius, radius);
      gl.uniform1f(progComp.uniforms.uScale, scale);
      gl.uniform1f(progComp.uniforms.uTime, o.time);
      gl.uniform1f(progComp.uniforms.uBloom, o.bloom);
      gl.uniform1f(progComp.uniforms.uBright, o.bright);
      gl.uniform1f(progComp.uniforms.uBackdrop, o.backdrop);
      gl.uniform1f(progComp.uniforms.uScan, o.scan);
      gl.uniform1f(progComp.uniforms.uAberr, 1.5);
      gl.uniform3fv(progComp.uniforms.uTint, th.tint);
      drawFs();
    }

    return {
      resize: resize,
      draw: draw,
      stats: function () {
        return { quads: ribbons.quads, width: W, height: H };
      },
    };
  };
})(window);
