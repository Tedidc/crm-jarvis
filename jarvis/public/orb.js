(function () {
  "use strict";

  var CORES = {
    parado: [63, 216, 255],
    ouvindo: [63, 216, 255],
    pensando: [150, 236, 255],
    falando: [255, 181, 71],
  };
  var VEL = { parado: 1, ouvindo: 2.3, pensando: 1.5, falando: 1.9 };
  var TAU = Math.PI * 2;
  var NP = 46;

  function Orb(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.estado = "parado";
    this.cor = CORES.parado.slice();
    this.pesos = { parado: 1, ouvindo: 0, pensando: 0, falando: 0 };
    this.analyser = null;
    this.freq = null;
    this.bandas = new Float32Array(48);
    this.nivel = 0;
    this.env = 0;
    this.vel = 1;
    this.rot = [0, 0, 0, 0, 0];
    this.t0 = performance.now();
    this.ultimo = this.t0;
    this.escala = 1;
    this.reduzir = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.parts = [];
    for (var i = 0; i < NP; i++) {
      this.parts.push({ a: Math.random() * TAU, r: 0.24 + Math.random() * 0.74, s: (Math.random() - 0.5) * 0.35, z: 0.8 + Math.random() * 1.8, f: Math.random() * TAU });
    }
    var self = this;
    this.ro = new ResizeObserver(function () { self.ajustar(); });
    this.ro.observe(canvas);
    this.ajustar();
    requestAnimationFrame(function (t) { self.quadro(t); });
  }

  Orb.prototype.ajustar = function () {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var r = this.canvas.getBoundingClientRect();
    this.w = Math.max(1, r.width);
    this.h = Math.max(1, r.height);
    this.canvas.width = Math.round(this.w * dpr);
    this.canvas.height = Math.round(this.h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };

  Orb.prototype.definirEstado = function (e) {
    if (CORES[e]) this.estado = e;
  };

  Orb.prototype.ligarAnalyser = function (analyser) {
    this.analyser = analyser;
    this.freq = analyser ? new Uint8Array(analyser.frequencyBinCount) : null;
  };

  Orb.prototype.pulso = function (forca) {
    this.env = Math.min(1.2, Math.max(this.env, forca == null ? 0.8 : forca));
  };

  Orb.prototype.energia = function () {
    var t = (performance.now() - this.t0) / 1000;
    if (this.estado === "ouvindo") return Math.min(1, 0.12 + this.nivel * 1.5);
    if (this.estado === "falando") return Math.min(1, 0.25 + this.env * 0.8 + 0.2 * Math.abs(Math.sin(t * 8)));
    if (this.estado === "pensando") return 0.3 + 0.2 * Math.sin(t * 5);
    return 0.07;
  };

  Orb.prototype.quadro = function (agora) {
    var self = this;
    var dt = Math.min(0.05, (agora - this.ultimo) / 1000);
    this.ultimo = agora;
    var t = (agora - this.t0) / 1000;
    this.atualizar(dt);
    this.desenhar(t);
    requestAnimationFrame(function (x) { self.quadro(x); });
  };

  Orb.prototype.atualizar = function (dt) {
    var k = 1 - Math.exp(-dt * 3.2);
    var alvo = CORES[this.estado];
    for (var i = 0; i < 3; i++) this.cor[i] += (alvo[i] - this.cor[i]) * k;
    var nomes = ["parado", "ouvindo", "pensando", "falando"];
    for (var j = 0; j < nomes.length; j++) {
      var n = nomes[j];
      this.pesos[n] += ((this.estado === n ? 1 : 0) - this.pesos[n]) * (1 - Math.exp(-dt * 4));
    }

    var soma = 0;
    if (this.analyser && this.freq && this.estado === "ouvindo") {
      this.analyser.getByteFrequencyData(this.freq);
      var passo = Math.max(1, Math.floor((this.freq.length * 0.7) / this.bandas.length));
      for (var b = 0; b < this.bandas.length; b++) {
        var s = 0;
        for (var q = 0; q < passo; q++) s += this.freq[b * passo + q] || 0;
        var v = Math.pow(s / passo / 255, 1.2) * 1.6;
        this.bandas[b] += (v - this.bandas[b]) * 0.35;
        soma += this.bandas[b];
      }
      this.nivel = soma / this.bandas.length;
    } else {
      for (var c = 0; c < this.bandas.length; c++) this.bandas[c] *= 0.9;
      this.nivel *= 0.9;
    }
    this.env *= Math.exp(-dt * 5.5);

    var vAlvo = VEL[this.estado] + (this.estado === "ouvindo" ? Math.min(this.nivel, 1) * 2.5 : 0);
    if (this.reduzir) vAlvo = 0.3;
    this.vel += (vAlvo - this.vel) * (1 - Math.exp(-dt * 2.5));
    var v1 = this.vel;
    this.rot[0] += dt * 0.28 * v1;
    this.rot[1] -= dt * 0.42 * v1;
    this.rot[2] += dt * (0.2 + this.pesos.pensando * 5.5) * (this.estado === "pensando" ? 1 : v1);
    this.rot[3] -= dt * 0.12 * v1;
    this.rot[4] += dt * 0.7 * v1;

    var alvoEsc = this.estado === "ouvindo" ? 1 + Math.min(this.nivel, 1) * 0.05 : this.estado === "falando" ? 1 + this.env * 0.04 : 1;
    this.escala += (alvoEsc - this.escala) * 0.2;
  };

  Orb.prototype.deform = function (a, t) {
    var p = this.pesos;
    var off = 0.006 * Math.sin(a * 3 + t * 0.7) * p.parado;
    if (p.ouvindo > 0.01) {
      var u = Math.abs(((a + Math.PI / 2 + TAU * 2) % TAU) - Math.PI) / Math.PI;
      var pos = u * (this.bandas.length - 1);
      var i0 = Math.floor(pos);
      var i1 = Math.min(this.bandas.length - 1, i0 + 1);
      var f = pos - i0;
      var banda = this.bandas[i0] * (1 - f) + this.bandas[i1] * f;
      var base = this.analyser ? banda * 0.2 : 0.02 + 0.012 * Math.sin(t * 2.2);
      off += p.ouvindo * (base * (0.65 + 0.35 * Math.sin(a * 5 + t * 5)) + 0.006 * Math.sin(a * 2 - t * 1.3));
    }
    if (p.pensando > 0.01) off += p.pensando * (0.016 * Math.sin(3 * a + t * 3.1) + 0.01 * Math.sin(5 * a - t * 2.4));
    if (p.falando > 0.01) {
      var amp = 0.014 + 0.025 * (0.5 + 0.5 * Math.sin(t * 8.5)) * (this.reduzir ? 0.3 : 1) + 0.075 * Math.min(this.env, 1);
      off += p.falando * amp * (0.6 * Math.sin(4 * a + t * 7) + 0.4 * Math.sin(7 * a - t * 5.5));
    }
    return 1 + off;
  };

  Orb.prototype.arco = function (cx, cy, r, a0, a1) {
    this.ctx.beginPath();
    this.ctx.arc(cx, cy, r, a0, a1);
    this.ctx.stroke();
  };

  Orb.prototype.desenhar = function (t) {
    var ctx = this.ctx;
    var w = this.w, h = this.h;
    ctx.clearRect(0, 0, w, h);
    var cx = w / 2, cy = h / 2;
    var U = (Math.min(w, h) / 2) * 0.94 * this.escala;
    var c = this.cor;
    var rgb = Math.round(c[0]) + "," + Math.round(c[1]) + "," + Math.round(c[2]);
    var cl = "rgb(" + Math.min(255, Math.round(c[0] + 90)) + "," + Math.min(255, Math.round(c[1] + 30)) + "," + Math.min(255, Math.round(c[2] + 60)) + ")";
    var p = this.pesos;
    var vivo = Math.min(1, this.estado === "ouvindo" ? this.nivel * 1.6 : this.estado === "falando" ? this.env : 0);
    var respira = this.reduzir ? 0 : 0.5 + 0.5 * Math.sin(t * 1.3);
    var i, a, x, y;

    var halo = ctx.createRadialGradient(cx, cy, U * 0.1, cx, cy, U);
    halo.addColorStop(0, "rgba(" + rgb + "," + (0.2 + 0.12 * respira + 0.2 * vivo).toFixed(3) + ")");
    halo.addColorStop(0.55, "rgba(" + rgb + ",0.05)");
    halo.addColorStop(1, "rgba(" + rgb + ",0)");
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(this.rot[3]);
    ctx.strokeStyle = "rgba(" + rgb + ",0.4)";
    ctx.lineWidth = 1;
    for (i = 0; i < 120; i++) {
      a = (i / 120) * TAU;
      var longo = i % 10 === 0;
      var r0 = U * 0.93, r1 = U * (longo ? 0.995 : 0.965);
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
      ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
      ctx.stroke();
    }
    ctx.restore();
    ctx.lineWidth = Math.max(2, U * 0.012);
    ctx.strokeStyle = "rgba(" + rgb + ",0.75)";
    ctx.lineCap = "round";
    for (i = 0; i < 3; i++) {
      a = this.rot[0] * 0.5 + (i / 3) * TAU;
      this.arco(cx, cy, U * 0.88, a, a + 0.55);
    }

    ctx.lineWidth = Math.max(1.5, U * 0.016);
    ctx.strokeStyle = "rgba(" + rgb + ",0.55)";
    var segs = [0.9, 0.5, 1.2, 0.35, 0.7];
    var acc = this.rot[1];
    for (i = 0; i < segs.length; i++) {
      this.arco(cx, cy, U * 0.74, acc, acc + segs[i]);
      acc += segs[i] + 0.42;
    }

    ctx.lineWidth = Math.max(1.4, U * 0.012);
    ctx.shadowColor = "rgba(" + rgb + ",0.9)";
    ctx.shadowBlur = U * (0.04 + 0.05 * vivo);
    ctx.strokeStyle = "rgba(" + rgb + ",0.95)";
    ctx.beginPath();
    var N = 180;
    for (i = 0; i <= N; i++) {
      a = (i / N) * TAU;
      var r = U * 0.58 * this.deform(a, t);
      x = cx + Math.cos(a) * r;
      y = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.shadowBlur = 0;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(this.rot[0]);
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = "rgba(" + rgb + ",0.7)";
    for (i = 0; i < 72; i++) {
      a = (i / 72) * TAU;
      var grande = i % 6 === 0;
      var q0 = U * 0.44, q1 = U * (grande ? 0.51 : 0.475);
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * q0, Math.sin(a) * q0);
      ctx.lineTo(Math.cos(a) * q1, Math.sin(a) * q1);
      ctx.stroke();
    }
    ctx.restore();
    ctx.lineWidth = 1;
    ctx.strokeStyle = "rgba(" + rgb + ",0.35)";
    this.arco(cx, cy, U * 0.37, 0, TAU);

    if (p.pensando > 0.02) {
      ctx.lineWidth = Math.max(2.5, U * 0.022);
      ctx.strokeStyle = cl;
      ctx.globalAlpha = p.pensando;
      ctx.shadowColor = cl;
      ctx.shadowBlur = U * 0.06;
      this.arco(cx, cy, U * 0.66, this.rot[2], this.rot[2] + 1.5);
      this.arco(cx, cy, U * 0.66, this.rot[2] + Math.PI, this.rot[2] + Math.PI + 0.7);
      ctx.shadowBlur = 0;
      ctx.globalAlpha = 1;
    }

    for (i = 0; i < this.parts.length; i++) {
      var pt = this.parts[i];
      pt.a += pt.s * 0.016 * (0.4 + this.vel * 0.6);
      var rr = U * pt.r * (1 + 0.012 * Math.sin(t + pt.f));
      x = cx + Math.cos(pt.a) * rr;
      y = cy + Math.sin(pt.a) * rr;
      var al = 0.25 + 0.5 * (0.5 + 0.5 * Math.sin(t * 1.7 + pt.f));
      ctx.fillStyle = "rgba(" + rgb + "," + al.toFixed(3) + ")";
      ctx.beginPath();
      ctx.arc(x, y, pt.z * Math.max(0.6, U / 220), 0, TAU);
      ctx.fill();
    }

    var pulso = 1 + 0.06 * respira * p.parado + 0.28 * vivo + 0.05 * p.pensando * Math.sin(t * 9);
    var Rn = U * 0.2 * pulso;
    var g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Rn * 2.6);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.2, "rgba(" + rgb + ",0.95)");
    g.addColorStop(0.45, "rgba(" + rgb + ",0.4)");
    g.addColorStop(1, "rgba(" + rgb + ",0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, Rn * 2.6, 0, TAU);
    ctx.fill();
    ctx.lineWidth = Math.max(1.5, U * 0.012);
    ctx.strokeStyle = "rgba(255,255,255,0.85)";
    ctx.shadowColor = "rgba(" + rgb + ",1)";
    ctx.shadowBlur = U * 0.08;
    this.arco(cx, cy, Rn * 0.92, 0, TAU);
    ctx.shadowBlur = 0;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(this.rot[4] * 0.25);
    ctx.strokeStyle = "rgba(255,255,255,0.55)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (i = 0; i < 3; i++) {
      a = (i / 3) * TAU - Math.PI / 2;
      var tx = Math.cos(a) * Rn * 0.62, ty = Math.sin(a) * Rn * 0.62;
      if (i === 0) ctx.moveTo(tx, ty);
      else ctx.lineTo(tx, ty);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  };

  window.Orb = Orb;
})();
