(function () {
  "use strict";

  var MP3 = "audio/abertura.mp3";
  var NOTAS_OK = [880, 1046.5, 1318.5, 1568, 1760, 2093];

  function impulso(ctx, seg) {
    var n = Math.floor(ctx.sampleRate * seg);
    var buf = ctx.createBuffer(2, n, ctx.sampleRate);
    for (var c = 0; c < 2; c++) {
      var d = buf.getChannelData(c);
      for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2.6);
    }
    return buf;
  }

  function ruido(ctx, seg) {
    var n = Math.floor(ctx.sampleRate * seg);
    var buf = ctx.createBuffer(1, n, ctx.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  function sintetizar(ctx) {
    var t0 = ctx.currentTime + 0.05;
    var fontes = [];
    var mestre = ctx.createGain();
    mestre.gain.setValueAtTime(0.0001, t0);
    mestre.gain.exponentialRampToValueAtTime(0.55, t0 + 1.2);
    var comp = ctx.createDynamicsCompressor();
    mestre.connect(comp);
    comp.connect(ctx.destination);

    var conv = ctx.createConvolver();
    conv.buffer = impulso(ctx, 3.2);
    var envioRev = ctx.createGain();
    envioRev.gain.value = 0.6;
    envioRev.connect(conv);
    conv.connect(mestre);

    function osc(tipo, freq, detune, destino) {
      var o = ctx.createOscillator();
      o.type = tipo;
      o.frequency.value = freq;
      o.detune.value = detune || 0;
      o.connect(destino);
      fontes.push(o);
      return o;
    }

    var filtro = ctx.createBiquadFilter();
    filtro.type = "lowpass";
    filtro.Q.value = 4;
    filtro.frequency.setValueAtTime(110, t0);
    filtro.frequency.exponentialRampToValueAtTime(1500, t0 + 8.4);
    var pad = ctx.createGain();
    pad.gain.setValueAtTime(0.0001, t0);
    pad.gain.exponentialRampToValueAtTime(0.2, t0 + 7.5);
    filtro.connect(pad);
    pad.connect(mestre);
    pad.connect(envioRev);
    [[55, -9], [55, 0], [55, 9], [82.41, -6], [82.41, 7]].forEach(function (n) {
      osc("sawtooth", n[0], n[1], filtro).start(t0);
    });
    var alto = ctx.createGain();
    alto.gain.setValueAtTime(0.0001, t0 + 3);
    alto.gain.exponentialRampToValueAtTime(0.08, t0 + 8);
    alto.connect(filtro);
    [[110, -8], [130.81, 6], [164.81, -5]].forEach(function (n) {
      osc("sawtooth", n[0], n[1], alto).start(t0 + 3);
    });

    function batida(quando, forca) {
      var o = ctx.createOscillator();
      var g = ctx.createGain();
      o.type = "sine";
      o.frequency.setValueAtTime(95, quando);
      o.frequency.exponentialRampToValueAtTime(34, quando + 0.18);
      g.gain.setValueAtTime(0.0001, quando);
      g.gain.exponentialRampToValueAtTime(forca, quando + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, quando + 0.32);
      o.connect(g);
      g.connect(mestre);
      o.start(quando);
      o.stop(quando + 0.4);
    }
    var tb = 0.6;
    var gap = 1.05;
    while (tb < 8.5) {
      var f = 0.5 + 0.5 * (tb / 8.5);
      batida(t0 + tb, 0.55 * f);
      batida(t0 + tb + gap * 0.22, 0.38 * f);
      gap = Math.max(0.55, gap - 0.055);
      tb += gap;
    }

    function whoosh(quando, dur, de, ate, vol) {
      var s = ctx.createBufferSource();
      s.buffer = ruido(ctx, dur + 0.2);
      var bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.Q.value = 1.4;
      bp.frequency.setValueAtTime(de, quando);
      bp.frequency.exponentialRampToValueAtTime(ate, quando + dur);
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, quando);
      g.gain.exponentialRampToValueAtTime(vol, quando + dur * 0.55);
      g.gain.exponentialRampToValueAtTime(0.0001, quando + dur);
      s.connect(bp);
      bp.connect(g);
      g.connect(mestre);
      g.connect(envioRev);
      s.start(quando);
      s.stop(quando + dur + 0.2);
    }
    whoosh(t0 + 0.15, 1.1, 250, 4200, 0.3);
    whoosh(t0 + 1.55, 0.7, 500, 3000, 0.12);

    function sino(freq, quando, vol) {
      [[1, 1], [2.01, 0.28], [3, 0.1]].forEach(function (h) {
        var o = ctx.createOscillator();
        var g = ctx.createGain();
        o.type = "sine";
        o.frequency.value = freq * h[0];
        g.gain.setValueAtTime(0.0001, quando);
        g.gain.exponentialRampToValueAtTime(vol * h[1], quando + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, quando + 1.1);
        o.connect(g);
        g.connect(mestre);
        g.connect(envioRev);
        o.start(quando);
        o.stop(quando + 1.2);
      });
    }

    var iLinha = 0;
    var terminou = false;

    return {
      linha: function (ok) {
        if (terminou) return;
        var agora = ctx.currentTime;
        var nota = NOTAS_OK[Math.min(iLinha, NOTAS_OK.length - 1)];
        iLinha++;
        sino(ok === false ? nota * 0.5 : nota, agora, ok === false ? 0.07 : 0.11);
      },
      reator: function () {
        if (terminou) return;
        var agora = ctx.currentTime + 0.02;
        whoosh(agora, 0.9, 300, 5200, 0.35);
        var chord = [55, 110, 164.81, 220, 261.63, 329.63, 493.88];
        var f = ctx.createBiquadFilter();
        f.type = "lowpass";
        f.frequency.value = 3200;
        var g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, agora);
        g.gain.exponentialRampToValueAtTime(0.3, agora + 0.12);
        g.gain.exponentialRampToValueAtTime(0.0001, agora + 4.2);
        f.connect(g);
        g.connect(mestre);
        g.connect(envioRev);
        chord.forEach(function (fr, i) {
          osc(i < 3 ? "sawtooth" : "triangle", fr, i % 2 ? 6 : -6, f).start(agora);
        });
        batida(agora, 0.9);
      },
      fim: function (ms) {
        if (terminou) return;
        terminou = true;
        var d = (ms || 1400) / 1000;
        var agora = ctx.currentTime;
        mestre.gain.cancelScheduledValues(agora);
        mestre.gain.setValueAtTime(Math.max(mestre.gain.value, 0.0001), agora);
        mestre.gain.exponentialRampToValueAtTime(0.0001, agora + d);
        setTimeout(function () {
          fontes.forEach(function (o) { try { o.stop(); } catch (e) {} });
          try { mestre.disconnect(); } catch (e) {}
        }, d * 1000 + 200);
      },
    };
  }

  function arquivo() {
    var el = new Audio(MP3);
    el.volume = 0.8;
    var terminou = false;
    var p = el.play();
    if (p && p.catch) p.catch(function () {});
    return {
      linha: function () {},
      reator: function () {},
      fim: function (ms) {
        if (terminou) return;
        terminou = true;
        var passos = 14;
        var i = 0;
        var iv = setInterval(function () {
          i++;
          el.volume = Math.max(0, 0.8 * (1 - i / passos));
          if (i >= passos) { clearInterval(iv); el.pause(); }
        }, (ms || 1400) / passos);
      },
    };
  }

  var Abertura = {
    temArquivo: function () {
      return fetch(MP3, { method: "HEAD", cache: "no-store" })
        .then(function (r) { return r.ok && Number(r.headers.get("content-length") || 1) > 0; })
        .catch(function () { return false; });
    },
    iniciar: function (ctx, usarArquivo) {
      if (usarArquivo) return arquivo();
      if (!ctx) return { linha: function () {}, reator: function () {}, fim: function () {} };
      return sintetizar(ctx);
    },
  };

  window.Abertura = Abertura;
})();
