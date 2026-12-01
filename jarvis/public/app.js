(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var orb = new Orb($("orb"));
  Panels.iniciar($("painelSlot"));

  var ELEMENTOS = {
    estado: $("estado"),
    voce: $("linhaVoce"),
    jarvis: $("linhaJarvis"),
    aviso: $("aviso"),
    campo: $("campo"),
  };

  var TEXTO_ESTADO = {
    parado: "EM ESPERA",
    ouvindo: "OUVINDO",
    pensando: "PROCESSANDO",
    falando: "RESPONDENDO",
  };
  var COR_ESTADO = { parado: "#3fd8ff", ouvindo: "#3fd8ff", pensando: "#96ecff", falando: "#ffb547" };

  var CHAVE_ARMADO = "jarvis.armado";
  var TEXTO_BOAS_VINDAS = "Bem-vindo de volta, senhor. Todos os sistemas online. Em que posso ajudar?";
  var TEXTO_RESSALVAS = "Bem-vindo de volta, senhor. Sistemas online, com {n} {r}. Em que posso ajudar?";

  var modo = "espera";
  var armado = false;
  var estado = "parado";
  var historico = [];
  var reconhecimento = null;
  var textoFinal = "";
  var textoParcial = "";
  var enviou = false;
  var stream = null;
  var audioCtx = null;
  var vozEscolhida = null;
  var espacoPressionado = false;
  var autoEscuta = false;
  var wake = null;
  var wakeAtivo = false;
  var acionado = false;
  var temVoz = "webkitSpeechRecognition" in window || "SpeechRecognition" in window;
  var temTTS = "speechSynthesis" in window;

  function lerFlag() {
    try { return localStorage.getItem(CHAVE_ARMADO) === "1"; } catch (e) { return false; }
  }
  function gravarFlag() {
    try { localStorage.setItem(CHAVE_ARMADO, "1"); } catch (e) {}
  }

  function mudar(e) {
    estado = e;
    orb.definirEstado(e);
    ELEMENTOS.estado.textContent = TEXTO_ESTADO[e];
    document.body.style.setProperty("--estado-cor", COR_ESTADO[e]);
    document.body.setAttribute("data-estado", e);
  }

  function aviso(msg, ms) {
    ELEMENTOS.aviso.textContent = msg;
    ELEMENTOS.aviso.hidden = !msg;
    if (msg && ms) setTimeout(function () { if (ELEMENTOS.aviso.textContent === msg) ELEMENTOS.aviso.hidden = true; }, ms);
  }

  function norm(s) {
    return String(s || "")
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9 ]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  var SINONIMOS = /\b(jarvis|jarbas|jarvi|jarvez|jarviz|jarvas|jarvs|jarbis|jarbes|jervis|gervis|jarves|jarvice)\b/g;
  var RE_ATIVA = /\bjarvis (ligar|liga|ligue|acorda|acordar|acorde|desperta|despertar|ativar|ativa|ative)\b|\b(ligar|liga|ligue|acorda|acordar|acorde|desperta|despertar|ativar|ativa|ative) (o )?jarvis\b/;
  var RE_DESLIGA = /^(jarvis )?(desligar|desliga|desligue|hibernar|hiberna|dormir|dorme|vai dormir|modo (de )?espera|entrar (em )?modo (de )?espera)( jarvis)?$|\bmodo (de )?espera\b/;

  function canonico(s) {
    return norm(s).replace(SINONIMOS, "jarvis");
  }
  function ehAtivacao(s) {
    return RE_ATIVA.test(canonico(s));
  }
  function ehDesligar(s) {
    return RE_DESLIGA.test(canonico(s));
  }

  if (!temVoz) {
    aviso("Este navegador não tem reconhecimento de voz. Abra o Jarvis no Google Chrome ou no Microsoft Edge. Dá para ligar com a tecla J ou com um clique, e digitar os pedidos.");
  } else if (!temTTS) {
    aviso("Este navegador não consegue falar em voz alta. Use o Chrome ou o Edge. As respostas aparecem escritas.");
  }

  /* ---------- voz de saída ---------- */
  function escolherVoz() {
    if (!temTTS) return;
    var todas = speechSynthesis.getVoices();
    var br = todas.filter(function (v) { return /^pt[-_]br/i.test(v.lang); });
    var pt = br.length ? br : todas.filter(function (v) { return /^pt/i.test(v.lang); });
    if (!pt.length) return;
    var prefs = [/antonio/i, /google.*(portugu|brasil)/i, /microsoft.*(brasil|pt-br)/i, /daniel|ricardo|felipe|donato|humberto|valerio/i, /francisca/i];
    for (var i = 0; i < prefs.length; i++) {
      var v = pt.filter(function (x) { return prefs[i].test(x.name); })[0];
      if (v) { vozEscolhida = v; return; }
    }
    vozEscolhida = pt[0];
  }
  if (temTTS) {
    escolherVoz();
    speechSynthesis.addEventListener("voiceschanged", escolherVoz);
  }

  /* ---------- voz clonada local (servidor em 127.0.0.1:3011) ---------- */
  var VOZ_URL = "http://127.0.0.1:3011";
  var VOZ_LIMITE_MS = 6000;      // sem resposta da primeira frase em 6 s: cai no navegador
  var vozOnline = null;          // null = ainda não sei, true/false
  var vozProximaTentativa = 0;   // depois de uma falha, só tenta de novo após este instante
  var vozAtual = null;           // fala clonada em andamento
  var vozAnalyser = null;
  var vozRaf = 0;

  function vozPodeTentar() {
    return !!audioCtx && (vozOnline !== false || Date.now() >= vozProximaTentativa);
  }
  function vozMarcar(ok) {
    vozOnline = ok;
    if (!ok) vozProximaTentativa = Date.now() + 30000;
  }
  function vozChecar() {
    var c = new AbortController();
    var t = setTimeout(function () { c.abort(); }, 1500);
    fetch(VOZ_URL + "/saude", { signal: c.signal, cache: "no-store" })
      .then(function (r) { clearTimeout(t); vozMarcar(r.ok); })
      .catch(function () { clearTimeout(t); vozMarcar(false); });
  }
  vozChecar();

  function dividirFrases(t) {
    var partes = t.replace(/\s+/g, " ").trim().split(/(?<=[.!?;:])\s+/);
    var out = [];
    var atual = "";
    partes.forEach(function (p) {
      if (atual && (atual.length < 25 || atual.length + p.length < 40)) atual += " " + p;
      else { if (atual) out.push(atual); atual = p; }
    });
    if (atual) out.push(atual);
    return out;
  }

  function vozPedir(frase, limiteMs) {
    var ctl = new AbortController();
    var t = setTimeout(function () { ctl.abort(); }, limiteMs);
    return {
      ctl: ctl,
      p: fetch(VOZ_URL + "/falar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ texto: frase }),
        signal: ctl.signal,
      })
        .then(function (r) {
          if (!r.ok) throw new Error("voz " + r.status);
          return r.arrayBuffer();
        })
        .then(function (ab) { clearTimeout(t); return audioCtx.decodeAudioData(ab); })
        .catch(function (e) { clearTimeout(t); throw e; }),
    };
  }

  function vozPulsar() {
    if (!vozAtual || !vozAnalyser) return;
    var buf = new Uint8Array(vozAnalyser.fftSize);
    vozAnalyser.getByteTimeDomainData(buf);
    var s = 0;
    for (var i = 0; i < buf.length; i++) { var v = (buf[i] - 128) / 128; s += v * v; }
    var rms = Math.sqrt(s / buf.length);
    if (rms > 0.012) orb.pulso(Math.min(1.15, 0.22 + rms * 5.5));
    vozRaf = requestAnimationFrame(vozPulsar);
  }

  function falarClonada(texto, aoTerminar, aoComecar) {
    var frases = dividirFrases(texto);
    if (!frases.length) return false;
    if (!vozAnalyser) {
      vozAnalyser = audioCtx.createAnalyser();
      vozAnalyser.fftSize = 1024;
      vozAnalyser.smoothingTimeConstant = 0.35;
      vozAnalyser.connect(audioCtx.destination);
    }
    var f = {
      cancelado: false, comecou: false, terminou: false, caiu: false,
      fontes: [], pedidos: [], proximo: 0, tocando: 0, entregues: 0,
    };
    vozAtual = f;
    function fim() {
      if (f.terminou) return;
      f.terminou = true;
      if (vozAtual === f) vozAtual = null;
      cancelAnimationFrame(vozRaf);
      if (!f.comecou && aoComecar) aoComecar();
      if (estado === "falando") mudar("parado");
      if (aoTerminar) aoTerminar();
    }
    f.encerrar = function () { f.cancelado = true; f.pedidos.forEach(function (q) { try { q.ctl.abort(); } catch (e) {} }); f.fontes.forEach(function (n) { try { n.stop(); } catch (e) {} }); setTimeout(fim, 0); };
    function comecar() {
      if (f.comecou) return;
      f.comecou = true;
      mudar("falando");
      if (aoComecar) aoComecar();
      cancelAnimationFrame(vozRaf);
      vozRaf = requestAnimationFrame(vozPulsar);
    }
    function recuo(i) {
      // O servidor de voz falhou no meio: o resto é lido pela voz do navegador.
      if (f.caiu || f.cancelado) return;
      f.caiu = true;
      vozMarcar(false);
      var resto = frases.slice(i).join(" ");
      var quando = Math.max(0, f.proximo - audioCtx.currentTime);
      setTimeout(function () {
        if (f.cancelado || f.terminou) return;
        f.terminou = true;
        if (vozAtual === f) vozAtual = null;
        cancelAnimationFrame(vozRaf);
        falarNavegador(resto, aoTerminar, function () { if (!f.comecou && aoComecar) aoComecar(); });
      }, quando * 1000);
    }
    function pedir(i) {
      if (f.cancelado || f.caiu || i >= frases.length) return;
      var q = vozPedir(frases[i], i === 0 ? VOZ_LIMITE_MS : 30000);
      f.pedidos.push(q);
      q.p.then(function (buf) {
        if (f.cancelado) return;
        vozOnline = true;
        var n = audioCtx.createBufferSource();
        n.buffer = buf;
        n.connect(vozAnalyser);
        var t0 = Math.max(audioCtx.currentTime + 0.03, f.proximo);
        n.start(t0);
        f.proximo = t0 + buf.duration;
        f.fontes.push(n);
        f.tocando++;
        if (!f.comecou) setTimeout(comecar, Math.max(0, (t0 - audioCtx.currentTime) * 1000));
        n.onended = function () {
          f.tocando--;
          if (f.entregues >= frases.length && f.tocando === 0 && !f.caiu) fim();
        };
        f.entregues++;
        pedir(i + 1);
      }).catch(function () {
        if (f.cancelado) return;
        if (i === 0) {
          // Nada tocou ainda: devolve para o navegador falar tudo.
          vozMarcar(false);
          f.caiu = true;
          f.terminou = true;
          if (vozAtual === f) vozAtual = null;
          falarNavegador(texto, aoTerminar, aoComecar);
        } else {
          recuo(i);
        }
      });
    }
    pedir(0);
    return true;
  }

  function cancelarFala() {
    if (vozAtual) vozAtual.encerrar();
    if (temTTS) speechSynthesis.cancel();
  }

  function falar(texto, aoTerminar, aoComecar) {
    ELEMENTOS.jarvis.textContent = texto;
    Hud.log("< " + texto.slice(0, 90), "resp");
    if (texto && vozPodeTentar()) {
      cancelarFala();
      if (falarClonada(texto, aoTerminar, aoComecar)) return;
    }
    falarNavegador(texto, aoTerminar, aoComecar);
  }

  function falarNavegador(texto, aoTerminar, aoComecar) {
    if (!temTTS || !texto) {
      mudar("parado");
      if (aoComecar) aoComecar();
      if (aoTerminar) aoTerminar();
      return;
    }
    cancelarFala();
    var u = new SpeechSynthesisUtterance(texto);
    u.lang = "pt-BR";
    if (vozEscolhida) u.voice = vozEscolhida;
    u.rate = 1.0;
    u.pitch = 0.9;
    var terminou = false;
    var comecou = false;
    var batida = null;
    function iniciar() {
      if (comecou) return;
      comecou = true;
      mudar("falando");
      orb.pulso(0.9);
      batida = setInterval(function () { orb.pulso(0.35 + Math.random() * 0.4); }, 260);
      if (aoComecar) aoComecar();
    }
    function fim() {
      if (terminou) return;
      terminou = true;
      clearInterval(batida);
      if (!comecou && aoComecar) aoComecar();
      if (estado === "falando") mudar("parado");
      if (aoTerminar) aoTerminar();
    }
    u.onstart = iniciar;
    u.onboundary = function () { orb.pulso(0.65 + Math.random() * 0.4); };
    u.onend = fim;
    u.onerror = fim;
    speechSynthesis.speak(u);
    setTimeout(function () { if (!comecou && !speechSynthesis.speaking) fim(); }, 4000);
  }

  /* ---------- áudio e microfone ---------- */
  function garantirAudio() {
    if (!audioCtx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
    return audioCtx;
  }

  function abrirMicrofone() {
    if (stream) return Promise.resolve();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return Promise.resolve();
    return navigator.mediaDevices
      .getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
      .then(function (s) {
        stream = s;
        var ctx = garantirAudio();
        if (!ctx) return;
        var src = ctx.createMediaStreamSource(s);
        var an = ctx.createAnalyser();
        an.fftSize = 512;
        an.smoothingTimeConstant = 0.6;
        src.connect(an);
        orb.ligarAnalyser(an);
      })
      .catch(function () {
        aviso("O navegador bloqueou o microfone. Clique no cadeado ao lado do endereço e permita o microfone para esta página.", 9000);
      });
  }

  /* ---------- modo espera + palavra de ativação ---------- */
  function mostrarFase(fase) {
    ["espera", "boot", "hud"].forEach(function (f) { document.body.classList.toggle("fase-" + f, f === fase); });
    $("espera").hidden = fase !== "espera";
    $("boot").hidden = fase !== "boot";
    $("hud").hidden = fase !== "hud";
    $("barra").hidden = fase !== "hud";
  }

  function atualizarEspera() {
    var b = $("botaoArmar");
    var dica = $("esperaDica");
    if (!armado) {
      b.hidden = false;
      b.firstChild.textContent = lerFlag() ? "Clique para armar novamente" : "Clique para armar";
      dica.textContent = lerFlag()
        ? "O navegador pede um novo clique a cada visita para liberar microfone e áudio."
        : "O navegador precisa de um clique para liberar microfone e áudio.";
    } else {
      b.hidden = true;
      dica.textContent = temVoz ? "Armado. Diga “Jarvis, ligar” — ou clique aqui, ou aperte J." : "Armado. Sem reconhecimento de voz neste navegador: clique aqui ou aperte J.";
    }
  }

  function iniciarWake() {
    if (!temVoz || wakeAtivo || modo !== "espera" || !armado) return;
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    wake = new SR();
    wake.lang = "pt-BR";
    wake.continuous = true;
    wake.interimResults = true;
    wake.maxAlternatives = 3;
    wakeAtivo = true;
    wake.onresult = function (ev) {
      var partes = [];
      for (var i = Math.max(0, ev.results.length - 3); i < ev.results.length; i++) {
        for (var j = 0; j < ev.results[i].length; j++) partes.push(ev.results[i][j].transcript);
      }
      var ouvido = partes.join(" ");
      $("esperaOuvi").textContent = ev.results[ev.results.length - 1][0].transcript.trim();
      if (!acionado && ehAtivacao(ouvido)) {
        acionado = true;
        ligar();
      }
    };
    wake.onerror = function (ev) {
      if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
        wakeAtivo = false;
        armado = false;
        atualizarEspera();
        aviso("O navegador bloqueou o microfone. Permita o microfone no cadeado ao lado do endereço e clique para armar de novo.", 9000);
      } else if (ev.error === "network") {
        aviso("O reconhecimento de voz do navegador precisa de internet. Dá para ligar com a tecla J ou com um clique.", 7000);
      } else if (ev.error === "audio-capture") {
        aviso("Não encontrei um microfone neste computador.", 7000);
      }
    };
    wake.onend = function () {
      var ainda = wakeAtivo;
      wakeAtivo = false;
      if (ainda && modo === "espera" && armado) setTimeout(iniciarWake, 350);
    };
    try { wake.start(); } catch (e) { wakeAtivo = false; }
  }

  function pararWake() {
    wakeAtivo = false;
    if (wake) {
      wake.onend = null;
      wake.onresult = null;
      try { wake.abort(); } catch (e) {}
    }
    wake = null;
  }

  function armar() {
    if (armado) return;
    armado = true;
    gravarFlag();
    garantirAudio();
    atualizarEspera();
    abrirMicrofone().then(function () { iniciarWake(); });
  }

  function irParaEspera() {
    modo = "espera";
    acionado = false;
    autoEscuta = false;
    mostrarFase("espera");
    mudar("parado");
    $("esperaOuvi").textContent = "";
    atualizarEspera();
    iniciarWake();
  }

  /* ---------- abertura ---------- */
  function ligar() {
    if (modo !== "espera") return;
    modo = "boot";
    pararWake();
    garantirAudio();
    cancelarFala();
    mostrarFase("boot");
    Hud.iniciar(orb, temVoz);
    var status = fetch("/api/status", { cache: "no-store" })
      .then(function (r) { return r.json(); })
      .catch(function () { return null; });
    Abertura.temArquivo()
      .then(function (arq) {
        var musica = Abertura.iniciar(audioCtx, arq);
        return Boot.rodar({ status: status, musica: musica, temVoz: temVoz }).then(function (info) {
          entrarHud(info, musica);
        });
      })
      .catch(function () {
        entrarHud({ ressalvas: 0, st: null }, { reator: function () {}, fim: function () {} });
      });
  }

  function entrarHud(info, musica) {
    modo = "ligado";
    mostrarFase("hud");
    document.body.classList.add("revelando");
    setTimeout(function () { document.body.classList.remove("revelando"); }, 1600);
    musica.reator();
    Hud.atualizarStatus();
    Hud.log("Sistema armado e ligado", "sis");
    Hud.online(info.ressalvas === 0);
    mudar("parado");
    ELEMENTOS.voce.textContent = "";
    ELEMENTOS.jarvis.textContent = "";
    Hud.digitar(">> Bem-vindo de volta, senhor. " + (info.ressalvas ? "Sistemas online, com ressalvas." : "Todos os sistemas online."));
    var fala = info.ressalvas
      ? TEXTO_RESSALVAS.replace("{n}", String(info.ressalvas)).replace("{r}", info.ressalvas === 1 ? "ressalva" : "ressalvas")
      : TEXTO_BOAS_VINDAS;
    var fadeFeito = false;
    function fade() {
      if (fadeFeito) return;
      fadeFeito = true;
      musica.fim(1600);
    }
    setTimeout(fade, 6000);
    setTimeout(function () {
      falar(fala, function () {
        fade();
        autoEscuta = true;
        iniciarEscuta();
      }, fade);
    }, 1300);
  }

  function desligar() {
    autoEscuta = false;
    if (reconhecimento) { try { reconhecimento.abort(); } catch (e) {} }
    enviou = true;
    Panels.fechar();
    historico = [];
    falar("Entrando em modo de espera.", function () {
      enviou = false;
      irParaEspera();
    });
  }

  /* ---------- reconhecimento de comandos ---------- */
  function iniciarEscuta() {
    if (modo !== "ligado") return;
    if (!temVoz) {
      aviso("Sem reconhecimento de voz neste navegador. Use o Chrome ou o Edge, ou digite no campo abaixo.", 6000);
      ELEMENTOS.campo.focus();
      return;
    }
    if (estado === "ouvindo" || estado === "pensando") return;
    cancelarFala();
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    reconhecimento = new SR();
    var rec = reconhecimento;
    rec.lang = "pt-BR";
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;
    textoFinal = "";
    textoParcial = "";
    enviou = false;
    ELEMENTOS.voce.textContent = "";

    rec.onresult = function (ev) {
      var parcial = "";
      for (var i = ev.resultIndex; i < ev.results.length; i++) {
        var r = ev.results[i];
        if (r.isFinal) textoFinal += r[0].transcript;
        else parcial += r[0].transcript;
      }
      textoParcial = parcial;
      ELEMENTOS.voce.textContent = (textoFinal + parcial).trim();
      if (textoFinal.trim() && !espacoPressionado) concluir();
    };
    rec.onerror = function (ev) {
      if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
        autoEscuta = false;
        aviso("O navegador bloqueou o microfone. Clique no cadeado ao lado do endereço e permita o microfone para esta página.", 9000);
      } else if (ev.error === "network") {
        autoEscuta = false;
        aviso("O reconhecimento de voz do navegador precisa de internet. Verifique a conexão ou digite o pedido.", 7000);
      } else if (ev.error === "audio-capture") {
        autoEscuta = false;
        aviso("Não encontrei um microfone neste computador.", 7000);
      }
    };
    rec.onend = function () {
      if (rec !== reconhecimento) return;
      if (estado === "ouvindo") {
        var t = (textoFinal + textoParcial).trim();
        if (t && !enviou) enviar(t);
        else if (!enviou) {
          mudar("parado");
          reescutar();
        }
      }
    };

    mudar("ouvindo");
    abrirMicrofone().then(function () {
      if (estado !== "ouvindo" || rec !== reconhecimento) return;
      try { rec.start(); } catch (e) { mudar("parado"); }
    });
  }

  function reescutar() {
    if (!autoEscuta || modo !== "ligado") return;
    setTimeout(function () {
      if (autoEscuta && modo === "ligado" && estado === "parado" && !espacoPressionado && !enviou) iniciarEscuta();
    }, 450);
  }

  function concluir() {
    if (enviou) return;
    var t = (textoFinal + textoParcial).trim();
    try { reconhecimento.stop(); } catch (e) {}
    if (t) enviar(t);
  }

  function pararEscuta() {
    if (!reconhecimento) return;
    try { reconhecimento.stop(); } catch (e) {}
  }

  /* ---------- conversa ---------- */
  function limparPrefixo(texto) {
    return String(texto).replace(/^\s*(jarvis|jarbas|jarvi|jarvez|jervis|jarves)[\s,.:;!-]*/i, "").trim();
  }

  function enviar(texto) {
    texto = String(texto || "").trim();
    if (!texto || enviou) return;
    enviou = true;
    ELEMENTOS.voce.textContent = texto;
    ELEMENTOS.jarvis.textContent = "";
    Hud.log("> " + texto.slice(0, 90), "cmd");
    if (ehDesligar(texto)) {
      desligar();
      return;
    }
    var limpo = limparPrefixo(texto) || texto;
    mudar("pensando");
    var corpo = { texto: limpo, historico: historico.slice(-12), contexto: Panels.contexto() };
    fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(corpo),
    })
      .then(function (r) { return r.json(); })
      .then(function (r) {
        var fala = r.fala || "Pronto, senhor.";
        if (r.fechar) Panels.fechar();
        if (r.painel) Panels.mostrar(r.painel);
        if (r.acaoPainel) {
          var n = Panels.aplicar(r.acaoPainel);
          fala = fala.replace("{n}", String(n));
        }
        historico.push({ role: "user", content: limpo });
        historico.push({ role: "assistant", content: fala });
        if (historico.length > 12) historico = historico.slice(-12);
        enviou = false;
        falar(fala, function () { reescutar(); });
      })
      .catch(function () {
        enviou = false;
        mudar("parado");
        ELEMENTOS.jarvis.textContent = "Não consegui falar com o servidor do Jarvis, senhor. Ele está ligado?";
        Hud.log("! servidor do Jarvis sem resposta", "erro");
        aviso("O servidor do Jarvis não respondeu. Rode o JARVIS.bat de novo.", 7000);
      });
  }

  /* ---------- controles ---------- */
  $("botaoArmar").addEventListener("click", function (e) {
    e.stopPropagation();
    armar();
  });

  $("espera").addEventListener("click", function () {
    if (modo !== "espera") return;
    if (!armado) armar();
    else { acionado = true; ligar(); }
  });

  $("orbBotao").addEventListener("click", function () {
    if (modo !== "ligado") return;
    if (estado === "ouvindo") { autoEscuta = false; pararEscuta(); mudar("parado"); }
    else if (estado === "falando") { cancelarFala(); mudar("parado"); }
    else if (estado === "parado") { autoEscuta = true; iniciarEscuta(); }
  });

  function digitando(e) {
    var t = e.target;
    return t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
  }

  document.addEventListener("keydown", function (e) {
    if (digitando(e) || e.repeat) return;
    if (modo === "espera" && (e.key === "j" || e.key === "J")) {
      e.preventDefault();
      if (!armado) armar();
      acionado = true;
      ligar();
    }
  });

  document.addEventListener("keydown", function (e) {
    if (modo !== "ligado" || e.code !== "Space" || digitando(e) || e.repeat) return;
    e.preventDefault();
    espacoPressionado = true;
    if (estado === "parado" || estado === "falando") { autoEscuta = true; iniciarEscuta(); }
  });
  document.addEventListener("keyup", function (e) {
    if (e.code !== "Space" || !espacoPressionado) return;
    espacoPressionado = false;
    if (estado === "ouvindo") pararEscuta();
  });
  document.addEventListener("keydown", function (e) {
    if (e.code === "Space" && !digitando(e) && e.target && e.target.tagName === "BUTTON") e.preventDefault();
  }, true);

  $("barra").addEventListener("submit", function (e) {
    e.preventDefault();
    var t = ELEMENTOS.campo.value.trim();
    if (!t) return;
    ELEMENTOS.campo.value = "";
    cancelarFala();
    if (estado === "ouvindo") {
      var r = reconhecimento;
      reconhecimento = null;
      try { r.abort(); } catch (x) {}
    }
    enviou = false;
    enviar(t);
  });

  window.addEventListener("beforeunload", function () {
    cancelarFala();
    pararWake();
  });

  mostrarFase("espera");
  mudar("parado");
  atualizarEspera();
})();
