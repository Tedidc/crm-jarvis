(function () {
  "use strict";

  function h(tag, attrs, filhos) {
    var el = document.createElement(tag);
    if (attrs) {
      for (var k in attrs) {
        if (k === "class") el.className = attrs[k];
        else if (k === "texto") el.textContent = attrs[k];
        else if (k.slice(0, 2) === "on") el.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] != null && attrs[k] !== false) el.setAttribute(k, attrs[k]);
      }
    }
    (filhos || []).forEach(function (f) {
      if (f == null) return;
      el.appendChild(typeof f === "string" ? document.createTextNode(f) : f);
    });
    return el;
  }

  function norm(s) {
    return String(s == null ? "" : s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  }

  var BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

  var atual = null;
  var slot = null;
  var onFechar = null;

  function moldura(painel, extra) {
    var fechar = h("button", { class: "x", type: "button", "aria-label": "Fechar painel", texto: "×", onclick: function () { Panels.fechar(); } });
    var topo = h("div", { class: "painel-topo" }, [h("h2", { texto: painel.titulo || "" }), extra || null, fechar]);
    return topo;
  }

  var tipos = {};

  tipos.texto = function (p) {
    var corpo = h("div", { class: "painel-corpo" });
    var d = p.dados || {};
    if (d.blocos) {
      d.blocos.forEach(function (b) {
        corpo.appendChild(h("div", { class: "bloco" }, [h("h3", { texto: b.titulo }), h("p", { texto: b.texto })]));
      });
    } else {
      corpo.appendChild(h("div", { class: "bloco" }, [h("p", { texto: d.texto || "" })]));
    }
    return h("div", { class: "painel" }, [moldura(p), corpo]);
  };

  tipos.agenda = function (p) {
    var ev = (p.dados && p.dados.eventos) || [];
    var corpo = h("div", { class: "painel-corpo" });
    var ul = null;
    var ultimo = null;
    var semana = p.dados.periodo === "nesta semana";
    ev.forEach(function (e, i) {
      if (!ul || (semana && e.data !== ultimo)) {
        if (semana) corpo.appendChild(h("div", { class: "grupo", texto: e.data }));
        ul = h("ul", { class: "lista" });
        corpo.appendChild(ul);
        ultimo = e.data;
      }
      var hora = e.diaInteiro ? "Dia todo" : e.inicio + (e.fim ? " – " + e.fim : "");
      var li = h("li", { style: "animation-delay:" + i * 50 + "ms" }, [
        h("div", { class: "hora", texto: hora }),
        h("div", null, [h("div", { class: "item-titulo", texto: e.titulo }), e.local ? h("div", { class: "item-sub", texto: e.local }) : null]),
      ]);
      ul.appendChild(li);
    });
    return h("div", { class: "painel" }, [moldura(p), corpo]);
  };

  tipos.tarefas = function (p) {
    var itens = (p.dados && p.dados.itens) || [];
    var ul = h("ul", { class: "lista" });
    itens.forEach(function (t, i) {
      ul.appendChild(
        h("li", { style: "animation-delay:" + i * 40 + "ms" }, [
          h("div", { class: "hora", texto: t.prazo || "sem data" }),
          h("div", null, [
            h("div", { class: "item-titulo", texto: t.titulo }),
            h("div", { class: "item-sub" }, [
              h("span", { class: "chip", texto: t.projeto }),
              t.atrasada ? h("span", { class: "chip alerta", texto: "atrasada" }) : null,
              t.prioridade >= 3 ? h("span", { class: "chip", texto: "prioridade" }) : null,
            ]),
          ]),
        ]),
      );
    });
    return h("div", { class: "painel" }, [moldura(p), h("div", { class: "painel-corpo" }, [ul])]);
  };

  tipos.crm_lista = function (p) {
    var d = p.dados || {};
    var thead = h("thead", null, [h("tr", null, (d.colunas || []).map(function (c) { return h("th", { texto: c }); }))]);
    var tbody = h("tbody");
    (d.linhas || []).forEach(function (l, i) {
      tbody.appendChild(h("tr", { style: "animation-delay:" + i * 25 + "ms" }, l.map(function (c) { return h("td", { texto: String(c) }); })));
    });
    var corpo = h("div", { class: "painel-corpo" }, [
      d.resumo ? h("p", { class: "contagem", texto: d.resumo }) : null,
      h("div", { class: "rolagem" }, [h("table", null, [thead, tbody])]),
    ]);
    return h("div", { class: "painel" }, [moldura(p), corpo]);
  };

  function detalheDl(campos) {
    var dl = h("dl");
    (campos || []).forEach(function (c) {
      dl.appendChild(h("dt", { texto: c[0] }));
      dl.appendChild(h("dd", { texto: String(c[1]) }));
    });
    return dl;
  }

  function copiar(txt, botao) {
    function ok() {
      var antes = botao.textContent;
      botao.textContent = "Copiado";
      setTimeout(function () { botao.textContent = antes; }, 1500);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(ok, function () { fallback(); });
    } else fallback();
    function fallback() {
      var ta = h("textarea", { style: "position:fixed;opacity:0" });
      ta.value = txt;
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); ok(); } catch (e) {}
      ta.remove();
    }
  }

  tipos.crm_empresa = function (p) {
    var d = p.dados || {};
    var corpo = h("div", { class: "painel-corpo detalhe" }, [detalheDl(d.campos)]);
    if (d.historico && d.historico.length) {
      corpo.appendChild(h("div", { class: "grupo", texto: "Histórico" }));
      d.historico.forEach(function (x) { corpo.appendChild(h("div", { class: "item-sub", texto: x })); });
    }
    return h("div", { class: "painel" }, [moldura(p, d.subtitulo ? h("span", { class: "sub", texto: d.subtitulo }) : null), corpo]);
  };

  tipos.app = function (p) {
    var d = p.dados || {};
    var nova = h("a", { class: "botao claro", href: d.url, target: "_blank", rel: "noopener", texto: "Abrir em nova aba" });
    var corpo = h("div", { class: "painel-corpo app-corpo" });
    corpo.appendChild(
      h("div", { class: "app-nota" + (d.bloqueado ? " alerta" : ""), texto: d.bloqueado ? "Este site não permite aparecer dentro do Jarvis. Use o botão para abrir em nova aba." : d.nota || "" }),
    );
    if (!d.bloqueado) corpo.appendChild(h("iframe", { src: d.url, title: p.titulo, loading: "lazy", allow: "clipboard-write; fullscreen" }));
    return h("div", { class: "painel largo" }, [moldura(p, nova), corpo]);
  };

  tipos.estudos = tipos.app;

  tipos.tabela = function (p) {
    var d = p.dados;
    var estado = { texto: "", col: {}, idadeMin: null, ordem: { k: d.ordem.k, dir: d.ordem.dir } };
    var raiz = h("div", { class: "painel largo" });
    var corpo = h("div", { class: "painel-corpo" });
    var vista = h("div");
    var contagem = h("p", { class: "contagem" });
    var tbody = h("tbody");
    var thead = h("thead");
    var selects = {};
    var busca = h("input", { type: "search", placeholder: "Filtrar por texto…", "aria-label": "Filtrar por texto" });
    var limpar = h("button", { class: "link-botao", type: "button", texto: "Limpar filtros" });
    var ferramentas = h("div", { class: "tabela-ferramentas" }, [busca]);

    d.colunas.forEach(function (c) {
      if (!c.f) return;
      var vals = {};
      d.linhas.forEach(function (l) { if (l[c.k] != null && l[c.k] !== "" && l[c.k] !== "-") vals[l[c.k]] = 1; });
      var lista = Object.keys(vals).sort();
      if (lista.length < 2) return;
      var sel = h("select", { "aria-label": "Filtrar " + c.r }, [h("option", { value: "", texto: c.r + ": todos" })].concat(lista.map(function (v) { return h("option", { value: v, texto: v }); })));
      sel.addEventListener("change", function () {
        if (sel.value) estado.col[c.k] = sel.value; else delete estado.col[c.k];
        desenhar();
      });
      selects[c.k] = sel;
      ferramentas.appendChild(sel);
    });
    ferramentas.appendChild(limpar);

    busca.addEventListener("input", function () { estado.texto = busca.value; desenhar(); });
    limpar.addEventListener("click", function () { zerar(); desenhar(); });

    function zerar() {
      estado.texto = ""; estado.col = {}; estado.idadeMin = null;
      busca.value = "";
      for (var k in selects) selects[k].value = "";
    }

    function passa(l) {
      if (estado.idadeMin != null && !(l.idade != null && l.idade > estado.idadeMin)) return false;
      for (var k in estado.col) {
        var v = estado.col[k];
        var x = norm(l[k]);
        var nv = norm(v);
        if (k === "classe" ? x !== nv : x.indexOf(nv) < 0) return false;
      }
      if (estado.texto) {
        var alvo = norm([l.nome, l.cidade, l.natureza, l.produto, l.tipo, l.acesso].join(" "));
        var ws = norm(estado.texto).split(/\s+/).filter(Boolean);
        for (var i = 0; i < ws.length; i++) if (alvo.indexOf(ws[i]) < 0) return false;
      }
      return true;
    }

    function ordenar(arr) {
      var k = estado.ordem.k, dir = estado.ordem.dir === "asc" ? 1 : -1;
      var col = d.colunas.filter(function (c) { return c.k === k; })[0];
      var num = col && (col.t === "num" || col.t === "brl");
      return arr.slice().sort(function (a, b) {
        var x = a[k], y = b[k];
        var nx = x == null || x === "" || x === "-", ny = y == null || y === "" || y === "-";
        if (nx && ny) return 0;
        if (nx) return 1;
        if (ny) return -1;
        if (num) return (x - y) * dir;
        return String(x).localeCompare(String(y), "pt-BR") * dir;
      });
    }

    function celula(c, l) {
      var v = l[c.k];
      var td;
      if (c.t === "brl") td = h("td", { class: "dir", texto: v == null ? "-" : BRL.format(v) });
      else if (c.t === "num") td = h("td", { class: "dir", texto: v == null ? "-" : String(v) });
      else if (c.k === "acesso") {
        var cls = v === "Travado" ? "chip alerta" : v === "Acessível" ? "chip ok" : "chip";
        td = h("td", null, [v ? h("span", { class: cls, texto: v }) : "-"]);
      } else td = h("td", { class: c.k === "produto" ? "quebra" : "", texto: v == null || v === "" ? "-" : String(v) });
      return td;
    }

    var visiveis = 0;

    function desenhar() {
      thead.innerHTML = "";
      var tr = h("tr");
      d.colunas.forEach(function (c) {
        var ativo = estado.ordem.k === c.k;
        var th = h("th", { class: c.t !== "txt" ? "dir" : "", title: "Ordenar por " + c.r }, [c.r, ativo ? h("span", { class: "seta", texto: estado.ordem.dir === "asc" ? "▲" : "▼" }) : null]);
        th.addEventListener("click", function () {
          if (estado.ordem.k === c.k) estado.ordem.dir = estado.ordem.dir === "asc" ? "desc" : "asc";
          else estado.ordem = { k: c.k, dir: c.t === "txt" ? "asc" : "desc" };
          desenhar();
        });
        tr.appendChild(th);
      });
      thead.appendChild(tr);

      var linhas = ordenar(d.linhas.filter(passa));
      visiveis = linhas.length;
      tbody.innerHTML = "";
      linhas.slice(0, 300).forEach(function (l, i) {
        var row = h("tr", { class: "clicavel", tabindex: "0", style: "animation-delay:" + Math.min(i, 20) * 20 + "ms" }, d.colunas.map(function (c) { return celula(c, l); }));
        function abrir() { detalhe(l); }
        row.addEventListener("click", abrir);
        row.addEventListener("keydown", function (e) { if (e.key === "Enter") abrir(); });
        tbody.appendChild(row);
      });
      var soma = linhas.reduce(function (s, l) { return s + (l.valor || 0); }, 0);
      contagem.textContent = linhas.length + " de " + d.linhas.length + " linhas" + (soma ? " · " + BRL.format(soma) : "") + (linhas.length > 300 ? " · mostrando as 300 primeiras" : "");
    }

    function detalhe(l) {
      var voltar = h("button", { class: "link-botao voltar", type: "button", texto: "‹ Voltar à tabela" });
      voltar.addEventListener("click", function () { corpo.replaceChild(vista, det); });
      var det = h("div", { class: "detalhe" }, [voltar, h("h3", { texto: l.d.titulo }), detalheDl(l.d.campos)]);
      if (l.d.mensagem) {
        var btn = h("button", { class: "botao", type: "button", texto: "Copiar mensagem" });
        btn.addEventListener("click", function () { copiar(l.d.mensagem, btn); });
        det.appendChild(h("div", { class: "grupo", texto: "Mensagem pronta" }));
        det.appendChild(h("div", { class: "mensagem", texto: l.d.mensagem }));
        det.appendChild(h("div", { style: "margin-top:10px" }, [btn]));
      }
      corpo.replaceChild(det, vista);
    }

    var kpis = h("div", { class: "kpis" }, (d.kpis || []).map(function (k) { return h("div", { class: "kpi" }, [h("b", { texto: k[1] }), h("span", { texto: k[0] })]); }));
    vista.appendChild(kpis);
    vista.appendChild(ferramentas);
    vista.appendChild(contagem);
    vista.appendChild(h("div", { class: "rolagem" }, [h("table", null, [thead, tbody])]));
    corpo.appendChild(vista);
    raiz.appendChild(moldura(p, h("span", { class: "sub", texto: d.resumo && d.resumo.length < 60 ? d.resumo : "" })));
    raiz.appendChild(corpo);
    desenhar();

    function achaOpcao(sel, frag) {
      var nf = norm(frag);
      var op = Array.prototype.filter.call(sel.options, function (o) { return o.value && norm(o.value).indexOf(nf) >= 0; })[0];
      return op ? op.value : null;
    }

    raiz.__api = {
      contexto: function () {
        return { tipo: "tabela", fonte: d.fonte, chave: d.chave, filtros: JSON.parse(JSON.stringify(estado.col)), ordem: estado.ordem };
      },
      aplicar: function (acao) {
        if (corpo.firstChild !== vista) corpo.replaceChild(vista, corpo.firstChild);
        if (acao.limpar) zerar();
        if (acao.texto != null) { estado.texto = acao.texto; busca.value = acao.texto; }
        if (acao.filtros) {
          for (var k in acao.filtros) {
            var v = acao.filtros[k];
            if (k === "idadeMin") { estado.idadeMin = Number(v); continue; }
            var sel = selects[k];
            var val = sel ? achaOpcao(sel, String(v)) : null;
            if (sel && k !== "classe") { if (val) { estado.col[k] = val; sel.value = val; } else estado.col[k] = String(v); }
            else estado.col[k] = String(v);
            if (sel && k === "classe") sel.value = String(v);
          }
        }
        if (acao.ordem) estado.ordem = acao.ordem;
        desenhar();
        return visiveis;
      },
    };
    return raiz;
  }

  var Panels = {
    iniciar: function (el, aoFechar) {
      slot = el;
      onFechar = aoFechar;
    },
    mostrar: function (painel) {
      var fn = tipos[painel.tipo] || tipos.texto;
      var el = fn(painel);
      slot.innerHTML = "";
      slot.appendChild(el);
      atual = el;
      document.body.classList.add("tem-painel");
    },
    fechar: function () {
      if (!atual) return;
      var el = atual;
      atual = null;
      el.classList.add("saindo");
      document.body.classList.remove("tem-painel");
      setTimeout(function () { if (el.parentNode) el.remove(); }, 320);
      if (onFechar) onFechar();
    },
    contexto: function () {
      return atual && atual.__api ? atual.__api.contexto() : null;
    },
    aplicar: function (acao) {
      return atual && atual.__api ? atual.__api.aplicar(acao) : 0;
    },
    aberto: function () {
      return !!atual;
    },
  };

  window.Panels = Panels;
})();
