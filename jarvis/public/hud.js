(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", notation: "compact", maximumFractionDigits: 1 });
  var NUM = new Intl.NumberFormat("pt-BR");

  var orb = null;
  var voz = true;
  var tDigitar = null;
  var iniciado = false;
  var barras = [];
  var ultimoStatus = null;

  function pad(n) { return n < 10 ? "0" + n : String(n); }

  function relogio() {
    var d = new Date();
    $("relogio").textContent = pad(d.getHours()) + ":" + pad(d.getMinutes()) + ":" + pad(d.getSeconds());
    var data = d.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    var el = $("dataHoje");
    if (el.textContent !== data) el.textContent = data;
  }

  function linhaStatus(nome, ok, detalhe) {
    var li = document.createElement("li");
    var ponto = document.createElement("i");
    ponto.className = "dot " + (ok ? "ok" : "warn");
    var n = document.createElement("span");
    n.className = "st-nome";
    n.textContent = nome;
    var d = document.createElement("span");
    d.className = "st-det";
    d.textContent = detalhe;
    li.appendChild(ponto);
    li.appendChild(n);
    li.appendChild(d);
    return li;
  }

  function desenharStatus(st) {
    var ul = $("statusLista");
    ul.innerHTML = "";
    var l = ul.appendChild.bind(ul);
    if (!st) {
      l(linhaStatus("SERVIDOR", false, "sem resposta"));
      l(linhaStatus("VOZ", voz, voz ? "pt-BR ativo" : "indisponível"));
      return;
    }
    l(linhaStatus("CRM", st.crm.ok, st.crm.ok ? "porta 3002" : "fora do ar"));
    l(linhaStatus("BANCO", st.banco.ok, st.banco.ok ? "conectado" : "arquivo local"));
    l(linhaStatus("VOZ", voz, voz ? "pt-BR ativo" : "indisponível"));
    l(linhaStatus("AGENDA", st.agenda.ok, st.agenda.ok ? "ligada" : "não configurada"));
    l(linhaStatus("TICKTICK", st.ticktick.ok, st.ticktick.ok ? "ligado" : "não configurado"));
    l(linhaStatus("ESTUDOS", st.estudos.ok, st.estudos.ok ? "online" : "sem dados"));
    if (st.cerebroLocal) l(linhaStatus("CÉREBRO LOCAL (OpenJarvis)", st.cerebroLocal.ok, st.cerebroLocal.detalhe));
  }

  function kpi(valor, rotulo) {
    var d = document.createElement("div");
    d.className = "kpi-h";
    var b = document.createElement("b");
    b.textContent = valor;
    var s = document.createElement("span");
    s.textContent = rotulo;
    d.appendChild(b);
    d.appendChild(s);
    return d;
  }

  function desenharKpis(st) {
    var box = $("kpisHud");
    box.innerHTML = "";
    if (!st || !st.kpis) {
      box.appendChild(kpi("--", "base indisponível"));
      return;
    }
    box.appendChild(kpi(NUM.format(st.kpis.contas), "contas no funil"));
    box.appendChild(kpi(BRL.format(st.kpis.funil), "funil aberto"));
    box.appendChild(kpi(NUM.format(st.kpis.cidades), "cidades"));
    box.appendChild(kpi(NUM.format(st.kpis.travadas), "travadas"));
  }

  function atualizarStatus() {
    return fetch("/api/status", { cache: "no-store" })
      .then(function (r) { return r.json(); })
      .then(function (st) {
        ultimoStatus = st;
        desenharStatus(st);
        desenharKpis(st);
        return st;
      })
      .catch(function () {
        ultimoStatus = null;
        desenharStatus(null);
        desenharKpis(null);
        return null;
      });
  }

  function equalizador() {
    var eq = $("eq");
    for (var i = 0; i < 18; i++) {
      var b = document.createElement("i");
      eq.appendChild(b);
      barras.push(b);
    }
    function laco(agora) {
      var t = agora / 1000;
      var e = orb ? orb.energia() : 0.07;
      for (var i = 0; i < barras.length; i++) {
        var f = 0.5 + 0.5 * Math.abs(Math.sin(t * (4 + (i % 5)) + i * 0.8));
        barras[i].style.height = Math.round(10 + e * f * 90) + "%";
      }
      requestAnimationFrame(laco);
    }
    requestAnimationFrame(laco);
  }

  var Hud = {
    iniciar: function (o, temVoz) {
      orb = o;
      voz = temVoz;
      if (iniciado) return;
      iniciado = true;
      relogio();
      setInterval(relogio, 1000);
      equalizador();
      atualizarStatus();
      setInterval(atualizarStatus, 30000);
    },
    definirVoz: function (v) {
      voz = v;
      desenharStatus(ultimoStatus);
    },
    atualizarStatus: atualizarStatus,
    digitar: function (texto, aoFim) {
      var el = $("faixaTexto");
      clearInterval(tDigitar);
      el.textContent = "";
      var i = 0;
      tDigitar = setInterval(function () {
        i++;
        el.textContent = texto.slice(0, i);
        if (i >= texto.length) {
          clearInterval(tDigitar);
          if (aoFim) aoFim();
        }
      }, 28);
    },
    online: function (ok) {
      var el = $("faixaOnline");
      el.textContent = ok ? "ONLINE" : "RESSALVAS";
      el.className = "faixa-online" + (ok ? "" : " warn");
    },
    log: function (msg, tipo) {
      var ul = $("log");
      var d = new Date();
      var li = document.createElement("li");
      if (tipo) li.className = tipo;
      var h = document.createElement("time");
      h.textContent = pad(d.getHours()) + ":" + pad(d.getMinutes()) + ":" + pad(d.getSeconds());
      var m = document.createElement("span");
      m.textContent = msg;
      li.appendChild(h);
      li.appendChild(m);
      ul.appendChild(li);
      while (ul.children.length > 8) ul.removeChild(ul.firstChild);
      ul.scrollTop = ul.scrollHeight;
    },
  };

  window.Hud = Hud;
})();
