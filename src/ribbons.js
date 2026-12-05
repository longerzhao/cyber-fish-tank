(function (global) {
  'use strict';
  const CT = (global.CyberTank = global.CyberTank || {});

  // 每个顶点：x, y, r, g, b, a, side
  const STRIDE = 7;
  const MAX_POINTS = 512;

  // 把线条、圆、填充三角形打包进一个动态顶点缓冲，每帧一次 draw call
  function Ribbons(gl, maxQuads) {
    this.gl = gl;
    this.maxQuads = maxQuads;
    this.verts = new Float32Array(maxQuads * 4 * STRIDE);
    const idx = new Uint32Array(maxQuads * 6);
    for (let i = 0, v = 0; i < maxQuads; i++, v += 4) {
      const k = i * 6;
      idx[k] = v; idx[k + 1] = v + 1; idx[k + 2] = v + 2;
      idx[k + 3] = v + 2; idx[k + 4] = v + 1; idx[k + 5] = v + 3;
    }
    this.quads = 0;
    this.nx = new Float32Array(MAX_POINTS);
    this.ny = new Float32Array(MAX_POINTS);
    this.circleBuf = new Float32Array(64);

    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    this.vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.verts.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, STRIDE * 4, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, STRIDE * 4, 8);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, STRIDE * 4, 24);
    this.ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
  }

  Ribbons.prototype.begin = function () {
    this.quads = 0;
  };

  Ribbons.prototype._v = function (o, x, y, r, g, b, a, side) {
    const v = this.verts;
    v[o] = x; v[o + 1] = y; v[o + 2] = r; v[o + 3] = g; v[o + 4] = b; v[o + 5] = a; v[o + 6] = side;
  };

  // 折线带。pts: [x0,y0,x1,y1...]；w: 半宽（数字或逐点数组）；al: 可选的逐点 alpha
  // side: 边缘衰减参数，1 = 标准霓虹（中心有白亮芯），0.4 = 保留原色的实心带
  Ribbons.prototype.strip = function (pts, n, w, col, alpha, closed, al, side) {
    if (n < 2) return;
    if (n > MAX_POINTS) n = MAX_POINTS;
    if (this.quads + n >= this.maxQuads) return;
    const nx = this.nx, ny = this.ny;
    const r = col[0], g = col[1], b = col[2];
    const wArr = typeof w === 'number' ? null : w;
    const sd = (side === undefined) ? 1 : side;

    for (let i = 0; i < n; i++) {
      let i0 = i - 1, i1 = i + 1;
      if (closed) {
        if (i0 < 0) i0 = n - 1;
        if (i1 >= n) i1 = 0;
      } else {
        if (i0 < 0) i0 = 0;
        if (i1 >= n) i1 = n - 1;
      }
      const tx = pts[i1 * 2] - pts[i0 * 2];
      const ty = pts[i1 * 2 + 1] - pts[i0 * 2 + 1];
      const l = Math.hypot(tx, ty) || 1;
      nx[i] = -ty / l;
      ny[i] = tx / l;
    }

    const segs = closed ? n : n - 1;
    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % n;
      const sx = pts[j * 2] - pts[i * 2];
      const sy = pts[j * 2 + 1] - pts[i * 2 + 1];
      const sl = Math.hypot(sx, sy) || 1;
      const snx = -sy / sl, sny = sx / sl;
      // 斜接补偿，让拐角处宽度保持一致
      const mi = Math.min(2, 1 / Math.max(0.5, nx[i] * snx + ny[i] * sny));
      const mj = Math.min(2, 1 / Math.max(0.5, nx[j] * snx + ny[j] * sny));
      const wi = (wArr ? wArr[i] : w) * mi;
      const wj = (wArr ? wArr[j] : w) * mj;
      const ai = alpha * (al ? al[i] : 1);
      const aj = alpha * (al ? al[j] : 1);
      const x0 = pts[i * 2], y0 = pts[i * 2 + 1];
      const x1 = pts[j * 2], y1 = pts[j * 2 + 1];
      const o = this.quads * 4 * STRIDE;
      this._v(o, x0 + nx[i] * wi, y0 + ny[i] * wi, r, g, b, ai, sd);
      this._v(o + STRIDE, x0 - nx[i] * wi, y0 - ny[i] * wi, r, g, b, ai, -sd);
      this._v(o + STRIDE * 2, x1 + nx[j] * wj, y1 + ny[j] * wj, r, g, b, aj, sd);
      this._v(o + STRIDE * 3, x1 - nx[j] * wj, y1 - ny[j] * wj, r, g, b, aj, -sd);
      this.quads++;
    }
  };

  // side: 1 = 标准霓虹（中心白亮芯），0.4 = 保留原色的实心笔画
  Ribbons.prototype.line = function (x0, y0, x1, y1, w, col, alpha, side) {
    if (this.quads >= this.maxQuads) return;
    const tx = x1 - x0, ty = y1 - y0;
    const l = Math.hypot(tx, ty) || 1;
    const nx = -ty / l * w, ny = tx / l * w;
    const r = col[0], g = col[1], b = col[2];
    const sd = (side === undefined) ? 1 : side;
    const o = this.quads * 4 * STRIDE;
    this._v(o, x0 + nx, y0 + ny, r, g, b, alpha, sd);
    this._v(o + STRIDE, x0 - nx, y0 - ny, r, g, b, alpha, -sd);
    this._v(o + STRIDE * 2, x1 + nx, y1 + ny, r, g, b, alpha, sd);
    this._v(o + STRIDE * 3, x1 - nx, y1 - ny, r, g, b, alpha, -sd);
    this.quads++;
  };

  // 软边圆点：两段交叉的短笔画（单段太扁会被光栅化丢掉）
  Ribbons.prototype.dot = function (x, y, rad, col, alpha) {
    this.line(x - rad * 0.6, y, x + rad * 0.6, y, rad * 0.7, col, alpha);
    this.line(x, y - rad * 0.6, x + 0, y + rad * 0.6, rad * 0.7, col, alpha);
  };

  Ribbons.prototype.circle = function (cx, cy, rad, w, col, alpha, segs, side) {
    segs = segs || 14;
    if (segs > 32) segs = 32;
    const buf = this.circleBuf;
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      buf[i * 2] = cx + Math.cos(a) * rad;
      buf[i * 2 + 1] = cy + Math.sin(a) * rad;
    }
    this.strip(buf, segs, w, col, alpha, true, null, side);
  };

  // 实心圆盘：颗粒、碎屑这类需要硬边的元素
  // side 越小越"实"：side=0 会让着色器把颜色朝白色混（霓虹亮芯），side≈0.4 则保留原色
  Ribbons.prototype.disc = function (cx, cy, rad, col, alpha, segs, side) {
    segs = segs || 10;
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      this.tri(cx, cy,
        cx + Math.cos(a0) * rad, cy + Math.sin(a0) * rad,
        cx + Math.cos(a1) * rad, cy + Math.sin(a1) * rad, col, alpha, side);
    }
  };

  // 填充三角形（第四个顶点与第三个重合，第二个三角形退化为零面积）
  Ribbons.prototype.tri = function (ax, ay, bx, by, cx, cy, col, alpha, side) {
    if (this.quads >= this.maxQuads) return;
    const r = col[0], g = col[1], b = col[2];
    const s = (side === undefined) ? 0 : side;
    const o = this.quads * 4 * STRIDE;
    this._v(o, ax, ay, r, g, b, alpha, s);
    this._v(o + STRIDE, bx, by, r, g, b, alpha, s);
    this._v(o + STRIDE * 2, cx, cy, r, g, b, alpha, s);
    this._v(o + STRIDE * 3, cx, cy, r, g, b, alpha, s);
    this.quads++;
  };

  Ribbons.prototype.flush = function () {
    const gl = this.gl;
    if (!this.quads) return;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.verts, 0, this.quads * 4 * STRIDE);
    gl.drawElements(gl.TRIANGLES, this.quads * 6, gl.UNSIGNED_INT, 0);
    gl.bindVertexArray(null);
  };

  CT.Ribbons = Ribbons;
})(window);
