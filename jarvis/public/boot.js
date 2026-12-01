(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var T_INICIO = 1800;
  var T_LINHA = 1000;
  var T_PROG_INI = 500;
  var T_TOTAL = 8700;

  function linhas(st, temVoz) {
    var semServidor = !st;
    var cidades = st && st.kpis ? st.kpis.cidades : 185;
    return [
      { texto: "Inicializando núcleo neural…", ok: true },
      semServidor
        ? { texto: "Conectando à base do CRM… sem resposta do servidor", ok: false }
        : st.banco.ok
        ? { texto: "Conectando à base do CRM…", ok: true }
        : { texto: "Conectando à base do CRM… banco fora, usando arquivo local", ok: false },
      !st || !st.kpis
        ? { texto: "Carregando território… base indisponível", ok: false }
        : { texto: "Carregando território — " + cidades + " cidades…", ok: true },
      !st || (st.agenda.ok && st.ticktick.ok)
        ? { texto: "Sincronizando agenda e TickTick…", ok: !!st }
        : {
            texto:
              "Sincronizando agenda e TickTick… " +
              (!st.agenda.ok && !st.ticktick.ok ? "nenhum dos dois configurado" : !st.agenda.ok ? "agenda não configurada" : "TickTick não configurado"),
            ok: false,
          },
      !st || st.estudos.ok
        ? { texto: "Módulo de estudos online…", ok: !!st }
        : { texto: "Módulo de estudos online… dados locais ausentes", ok: false },
      !st || !st.cerebroLocal
        ? { texto: "Cérebro local (OpenJarvis)… não configurado", ok: false }
        : { texto: "Cérebro local (OpenJarvis)… " + st.cerebroLocal.detalhe, ok: st.cerebroLocal.ok },
      temVoz ? { texto: "Reconhecimento de voz pt-BR ativo…", ok: true } : { texto: "Reconhecimento de voz indisponível neste navegador", ok: false },
    ];
  }

  function digitarLinha(li, texto, ms, fim) {
    var corpo = li.querySelector(".txt");
    var i = 0;
    var passo = Math.max(8, ms / Math.max(1, texto.length));
    var iv = setInterval(function () {
      i++;
      corpo.textContent = texto.slice(0, i);
      if (i >= texto.length) {
        clearInterval(iv);
        fim();
      }
    }, passo);
  }

  var Boot = {
    rodar: function (op) {
      return new Promise(function (resolve) {
        var lista = $("bootLista");
        var prog = $("bootProg");
        var pct = $("bootPct");
        var titulo = $("bootTitulo");
        lista.innerHTML = "";
        prog.style.width = "0%";
        pct.textContent = "0%";
        titulo.classList.remove("on");
        void titulo.offsetWidth;
        titulo.classList.add("on");

        var st = null;
        var pronto = false;
        var resultado = { ressalvas: 0, st: null };
        op.status.then(function (s) { st = s; resultado.st = s; pronto = true; });

        var inicio = performance.now();
        var ivProg = setInterval(function () {
          var t = performance.now() - inicio - T_PROG_INI;
          var f = Math.min(1, Math.max(0, t / (T_TOTAL - T_PROG_INI)));
          var e = f < 0.5 ? 2 * f * f : 1 - Math.pow(-2 * f + 2, 2) / 2;
          var v = Math.round(100 * (0.15 * f + 0.85 * e));
          prog.style.width = v + "%";
          pct.textContent = v + "%";
        }, 50);

        function quandoPronto(cb, tentativas) {
          if (pronto || tentativas > 8) return cb();
          setTimeout(function () { quandoPronto(cb, tentativas + 1); }, 200);
        }

        for (var n = 0; n < 6; n++) {
          (function (idx) {
            setTimeout(function () { quandoPronto(function () {
              var it = linhas(st, op.temVoz)[idx];
              var li = document.createElement("li");
              var mk = document.createElement("span");
              mk.className = "mk";
              mk.textContent = "›";
              var txt = document.createElement("span");
              txt.className = "txt";
              li.appendChild(mk);
              li.appendChild(txt);
              lista.appendChild(li);
              digitarLinha(li, it.texto, 520, function () {
                li.className = it.ok ? "ok" : "warn";
                mk.textContent = it.ok ? "✓" : "⚠";
                if (!it.ok) resultado.ressalvas++;
                if (op.musica && op.musica.linha) op.musica.linha(it.ok);
              });
            }, 0); }, T_INICIO + idx * T_LINHA);
          })(n);
        }

        setTimeout(function () {
          clearInterval(ivProg);
          prog.style.width = "100%";
          pct.textContent = "100%";
          var espera = 0;
          (function aguardar() {
            if (pronto || espera > 15) return resolve(resultado);
            espera++;
            setTimeout(aguardar, 200);
          })();
        }, T_TOTAL);
      });
    },
  };

  window.Boot = Boot;
})();
