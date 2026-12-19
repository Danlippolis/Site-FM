/*
 * FM23 Positioning Viewer — seção Moneyball.
 * Lê relatórios de jogadores exportados do FM (Ctrl+P → Página Web), calcula métricas por 90 min,
 * percentis num grupo de comparação, score por perfil e o rendimento esperado para o custo.
 * No navegador monta a interface; no Node (testes) exporta só as funções de leitura e cálculo.
 */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var LS_DATA = 'fm23-moneyball-data-v1', LS_SET = 'fm23-moneyball-settings-v1', LS_VIEW = 'fm23-active-view';
  var SAMPLE = {"name":"volante.html","header":["Rec","Inf","Nac","Clube","Idade","Nome","Valor Estimado","Altura","Expira","Salário","Cl Med","Jogos","Mins","HdJ","Amr","Vermelhos","Gl Err","Gls","Ast","Fls","Pens","Pens M","FC","T Desa","Des G","Remates","Rem %","M Des","Crt","Crt D","Alívios","Distância","Cabs","Cab A","OCG","Pass D","Pas A","Ps C","% Passe"],"rows":[["- -  -","","MON","Cagliari","21","Florian Antognelli","€140m - €425m","178 cm","30/6/2028","€12,000 p/m","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-"],["- -  -","","ITA","Parma","21","Michele Costanza","€65m - €210m","176 cm","30/6/2027","€4,700 p/m","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-"],["- - 18 -","","BRA","Nottingham Forest","25","Danilo","€38M - €60M","176 cm","30/6/2029","€322,000 p/m","7.15","5 (1)","379","0","1","0","0","1","0","5","0","0","3","19","17","2","1","89%","5","0","4,00","47,5 km","4","12","2","5","243","215","88%"],["- -  -","","ARG","Crystal Palace","24","Santiago Hezze","€41M - €50M","177 cm","30/6/2029","€162,000 p/m","6.96","3 (2)","329","1","1","0","0","0","1","5","0","0","1","20","13","1","0","65%","6","1","2,00","45,3 km","13","17","2","5","236","202","86%"],["- -  -","","SWE","Bologna","21","Demirel Hodžić","€9m - €90m","186 cm","30/6/2027","€3,900 p/m","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-"],["- -  -","","FRA","Bétis","24","Tom Lacoux","€17M - €26M","182 cm","30/6/2030","€103,000 p/m","7.04","5","364","0","0","0","0","1","0","7","0","0","2","17","12","7","2","71%","6","0","0,00","52,9 km","8","13","1","3","385","346","90%"],["- -  -","","ITA","Genoa","22","Andrea Palella","€30m - €95m","186 cm","30/6/2027","€5,750 p/m","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-"],["- -  -","Emp","ITA","Cagliari","23","Giorgio Savini","€1,5m - €14m","179 cm","30/6/2028","€31,000 p/m","6.30","0 (1)","49","0","0","0","0","0","0","1","0","0","0","0","-","1","0","-","2","0","1,00","6,2 km","2","4","0","1","23","19","83%"],["- -  -","","ESP","Leeds United","21","Mahamadou Susoho","Desconhecido","177 cm","30/6/2027","€7,500 p/m","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-"],["- -  -","Int","BFA","Middlesbrough","21","Yacou Traoré","€900m - €2M","180 cm","30/6/2029","€8,750 p/m","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-","-"],["- -  -","","ESP","Fulham","24","Beñat Turrientes","€7M - €11M","179 cm","30/6/2029","€108,000 p/m","6.00","0 (1)","35","0","0","0","0","0","0","1","0","0","0","2","2","0","-","100%","1","0","0,00","5,7 km","1","3","0","0","21","20","95%"],["- -  -","Les","URU","Chelsea","25","Manuel Ugarte","Não está à venda","182 cm","30/6/2031","€1,540,000 p/m","6.80","6","456","0","2","0","1","0","0","13","0","0","3","15","12","3","0","80%","7","1","2,00","61,5 km","12","22","3","5","350","316","90%"],["- -  -","","ESP","Athletic Bilbao","25","Unai Vencedor","€77M - €98M","176 cm","30/6/2031","€659,000 p/m","6.73","3","270","0","0","0","0","0","0","9","0","0","1","12","10","2","0","83%","6","0","0,00","33,6 km","3","10","1","1","196","180","92%"]]};

  function lsGet(k) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : null; } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* armazenamento indisponível */ } }
  function norm(s) { return String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim(); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fin(x) { return typeof x === 'number' && isFinite(x); }

  // ---------- leitura do relatório ----------

  // Nome da coluna no FM23 (pt-PT, como nas vistas) e no FM em inglês. A primeira que existir vence.
  var ALIASES = {
    name: ['nome', 'name', 'jogador', 'player'], club: ['clube', 'club', 'equipa', 'equipe', 'team'],
    nat: ['nac', 'nat', 'nacionalidade', 'nationality'], age: ['idade', 'age'], inf: ['inf'], rec: ['rec'],
    pos: ['posicao', 'position', 'pos'], foot: ['pe preferido', 'preferred foot'],
    value: ['valor estimado', 'transfer value', 'valor', 'value'], wage: ['salario', 'wage', 'salary'],
    height: ['altura', 'height'], expires: ['expira', 'expires', 'fim de contrato'],
    rating: ['cl med', 'av rat', 'nota media'], apps: ['jogos', 'apps'], mins: ['mins', 'minutos', 'minutes'],
    pom: ['hdj', 'pom', 'player of the match'], yel: ['amr', 'yel', 'amarelos'], red: ['vermelhos', 'red', 'verm'],
    err: ['gl err', 'gl mst', 'erros'], gls: ['gls', 'golos', 'gols', 'goals'], ast: ['ast', 'assists', 'assistencias'],
    fls: ['fls', 'fouls'], fa: ['fc', 'fa'], pens: ['pens', 'pens t'], pensS: ['pens m', 'pens s'],
    tklA: ['t desa', 'tck a'], tklW: ['des g', 'tck w', 'tck c'], tklR: ['m des', 'tck r'],
    shots: ['remates', 'shots'], shotsOT: ['rem %', 'sht', 'remates a baliza'],
    int: ['crt', 'int'], keyTkl: ['crt d', 'k tck'], clr: ['alivios', 'clear', 'clr'], dist: ['distancia', 'distance'],
    hdrW: ['cabs', 'hdrs', 'cab g'], hdrA: ['cab a', 'hdrs a', 'aer a'], ccc: ['ocg', 'ch c', 'ccc'], kp: ['pass d', 'k pas'],
    pasA: ['pas a'], pasC: ['ps c'], pasR: ['% passe', 'pas %'], xg: ['xg'], crA: ['cr t', 'cr a'], crC: ['cr c'],
    drb: ['fnt', 'drb'], off: ['fj', 'off'],
    conc: ['sofr', 'conc'], svh: ['ds', 'svh'], svt: ['dft', 'svt'], svp: ['dfa', 'svp'],
    cs: ['sem golos sofridos', 'clean sheets', 'cln'], penF: ['pen. enfrentados', 'pens faced'], penSv: ['pen. defendidos', 'pens saved']
  };
  var NUMERIC = ['rating', 'pom', 'yel', 'red', 'err', 'gls', 'ast', 'fls', 'fa', 'pens', 'pensS', 'tklA', 'tklW', 'shots', 'int', 'keyTkl', 'clr',
    'hdrW', 'hdrA', 'ccc', 'kp', 'pasA', 'pasC', 'xg', 'crA', 'crC', 'drb', 'off', 'conc', 'svh', 'svt', 'svp', 'cs', 'penF', 'penSv', 'mins', 'age'];

  function numTok(t) {
    var neg = t.charAt(0) === '-'; if (neg) t = t.slice(1);
    var c = t.indexOf(',') >= 0, d = t.indexOf('.') >= 0, v;
    if (c && d) v = t.lastIndexOf(',') > t.lastIndexOf('.') ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
    else if (c) v = /^\d{1,3}(,\d{3})+$/.test(t) ? t.replace(/,/g, '') : t.replace(',', '.');
    else if (d) v = /^\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, '') : t;
    else v = t;
    var n = parseFloat(v);
    return neg ? -n : n;
  }
  function parseNum(raw) {
    if (raw == null) return NaN;
    var s = String(raw).replace(/\u00a0/g, ' ').trim();
    if (!s || /^[-–—]+$/.test(s)) return NaN;
    var m = s.match(/-?\d[\d.,]*/);
    return m ? numTok(m[0]) : NaN;
  }
  function parsePct(raw) {
    var n = parseNum(raw);
    if (!fin(n)) return NaN;
    return String(raw).indexOf('%') >= 0 || n > 1 ? n / 100 : n;
  }
  // No FM em português "m" minúsculo é mil e "M" é milhão (€900m - €2M).
  function moneyPart(t) {
    var m = String(t).match(/(-?\d[\d.,]*)\s*(mil|mi|bi|[kKmMbB])?/);
    if (!m) return NaN;
    var n = numTok(m[1]), s = m[2] || '';
    var mult = s === 'M' || s === 'mi' ? 1e6 : s === 'b' || s === 'B' || s === 'bi' ? 1e9 : s ? 1e3 : 1;
    return n * mult;
  }
  function currencyOf(s) { var m = String(s || '').match(/R\$|€|£|US\$|\$|¥|CHF/); return m ? m[0] : ''; }
  function parseWage(raw) {
    var s = String(raw || '').replace(/\u00a0/g, ' ');
    var v = moneyPart(s);
    if (!fin(v)) return NaN;
    if (/p\/?\s?(s|w)\b|semana|week|pw\b/i.test(s)) return v * 52 / 12;
    if (/p\/?\s?a\b|\bano\b|year|pa\b/i.test(s)) return v / 12;
    return v; // p/m (mensal) é o formato recomendado
  }
  function parseValue(raw) {
    var s = String(raw || '').replace(/\u00a0/g, ' ').trim();
    var out = { lo: NaN, hi: NaN, mid: NaN, note: '' };
    if (!s || s === '-') return out;
    if (!/\d/.test(s)) { out.note = s; return out; }
    var parts = s.split(/\s[-–]\s/);
    out.lo = moneyPart(parts[0]);
    out.hi = parts[1] ? moneyPart(parts[1]) : out.lo;
    if (fin(out.lo) && fin(out.hi)) out.mid = (out.lo + out.hi) / 2;
    return out;
  }
  function parseHeight(raw) {
    var s = String(raw || '');
    var ft = s.match(/(\d)\s*'\s*(\d{1,2})/);
    if (ft) return Math.round((+ft[1] * 12 + +ft[2]) * 2.54);
    var n = parseNum(s);
    if (!fin(n)) return NaN;
    return n < 3 ? Math.round(n * 100) : n;
  }
  function parseDate(raw) {
    var s = String(raw || '').trim(), m;
    if ((m = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})/))) return Date.UTC(+m[3], +m[2] - 1, +m[1]);
    if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})/))) return Date.UTC(+m[1], +m[2] - 1, +m[3]);
    return NaN;
  }
  function parseApps(raw) {
    var s = String(raw || ''), m = s.match(/(\d+)\s*\((\d+)\)/);
    if (m) return { starts: +m[1], subs: +m[2] };
    var n = parseNum(s);
    return { starts: n, subs: fin(n) ? 0 : NaN };
  }

  function tableFromHtml(text) {
    var doc = new DOMParser().parseFromString(text, 'text/html');
    var tables = Array.prototype.slice.call(doc.querySelectorAll('table'));
    if (!tables.length) return null;
    var t = tables.sort(function (a, b) { return b.rows.length - a.rows.length; })[0];
    var rows = Array.prototype.map.call(t.rows, function (tr) {
      return Array.prototype.map.call(tr.cells, function (c) { return c.textContent.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim(); });
    });
    var hi = rows.findIndex(function (r) { return r.some(function (c) { return norm(c) === 'nome' || norm(c) === 'name'; }); });
    if (hi < 0) return null;
    return { header: rows[hi], rows: rows.slice(hi + 1).filter(function (r) { return r.length >= rows[hi].length * 0.6; }) };
  }

  function recordsFrom(tbl, fileName) {
    var idx = {}, hn = tbl.header.map(norm);
    Object.keys(ALIASES).forEach(function (k) {
      for (var i = 0; i < ALIASES[k].length; i++) {
        var j = hn.indexOf(ALIASES[k][i]);
        if (j >= 0) { idx[k] = j; break; }
      }
    });
    if (idx.name == null) throw new Error('não achei a coluna "Nome"');
    var cur = '';
    var recs = tbl.rows.map(function (row) {
      var get = function (k) { return idx[k] == null ? undefined : row[idx[k]]; };
      var r = { src: [fileName] };
      ['name', 'club', 'nat', 'inf', 'pos', 'foot'].forEach(function (k) { r[k] = (get(k) || '').trim(); });
      NUMERIC.forEach(function (k) { r[k] = parseNum(get(k)); });
      r.wageM = parseWage(get('wage'));
      var v = parseValue(get('value')); r.valLo = v.lo; r.valHi = v.hi; r.val = v.mid; r.valNote = v.note;
      cur = cur || currencyOf(get('wage')) || currencyOf(get('value'));
      r.height = parseHeight(get('height'));
      r.expires = parseDate(get('expires'));
      var a = parseApps(get('apps')); r.starts = a.starts; r.subs = a.subs;
      r.apps = fin(a.starts) ? a.starts + (a.subs || 0) : NaN;
      var d = get('dist'); r.dist = parseNum(d); if (/mi\b/i.test(d || '') && fin(r.dist)) r.dist *= 1.609;
      r.tklR = parsePct(get('tklR'));
      r.pasR = parsePct(get('pasR'));
      var so = get('shotsOT');
      r.shotsOT = so != null && so.indexOf('%') >= 0 ? (fin(r.shots) ? Math.round(r.shots * parsePct(so)) : NaN) : parseNum(so);
      // FM22 não tem desarmes tentados: deduz pela taxa de acerto.
      if ((!fin(r.tklA) || (r.tklA === 0 && r.tklW > 0)) && fin(r.tklW) && r.tklR > 0) r.tklA = Math.round(r.tklW / r.tklR);
      if (!fin(r.tklW) && fin(r.tklA) && fin(r.tklR)) r.tklW = Math.round(r.tklA * r.tklR);
      if (!fin(r.pasC) && fin(r.pasA) && fin(r.pasR)) r.pasC = Math.round(r.pasA * r.pasR);
      r.isGK = idx.conc != null || idx.svh != null;
      return r;
    }).filter(function (r) { return r.name; });
    return { recs: recs, currency: cur, cols: Object.keys(idx), isGK: idx.conc != null || idx.svh != null };
  }

  function keyOf(r) { return norm(r.name) + '|' + norm(r.club) + '|' + (fin(r.age) ? r.age : ''); }
  function merge(a, b) {
    Object.keys(b).forEach(function (k) {
      if (k === 'src') { b.src.forEach(function (s) { if (a.src.indexOf(s) < 0) a.src.push(s); }); return; }
      var av = a[k], bv = b[k];
      if (typeof bv === 'number') { if (!fin(av) && fin(bv)) a[k] = bv; }
      else if (typeof bv === 'boolean') { a[k] = av || bv; }
      else if (!av && bv) a[k] = bv;
    });
  }

  // ---------- métricas ----------

  function per(x, p) { return fin(x) && p.mins > 0 ? x / (p.mins / 90) : NaN; }
  function div(a, b) { return fin(a) && fin(b) && b > 0 ? a / b : NaN; }
  function add() { var s = 0; for (var i = 0; i < arguments.length; i++) { if (!fin(arguments[i])) return NaN; s += arguments[i]; } return s; }
  function saves(p) { return add(p.svh || 0, p.svt || 0, p.svp || 0); }
  function hasSaves(p) { return fin(p.svh) || fin(p.svt) || fin(p.svp); }
  var PEN_XG = 0.79; // xG de um pênalti usado na planilha

  // dir: 1 = quanto mais, melhor; -1 = quanto menos, melhor. kind: 'p' percentual, 'r' nota, 'n' por 90
  var M = {
    rating: { l: 'Nota média', s: 'Nota', kind: 'r', dir: 1, v: function (p) { return p.rating; } },
    pomPct: { l: 'Homem do jogo (% dos jogos)', s: 'HdJ %', kind: 'p', dir: 1, v: function (p) { return div(p.pom, p.apps); } },
    gls90: { l: 'Gols /90', s: 'Gols/90', dir: 1, v: function (p) { return per(p.gls, p); } },
    npg90: { l: 'Gols sem pênalti /90', s: 'Gols s/ pên/90', dir: 1, v: function (p) { return per(add(p.gls, -(p.pensS || 0)), p); } },
    ast90: { l: 'Assistências /90', s: 'Ast/90', dir: 1, v: function (p) { return per(p.ast, p); } },
    ga90: { l: 'Gols + assistências /90', s: 'G+A/90', dir: 1, v: function (p) { return per(add(p.gls, p.ast), p); } },
    xg90: { l: 'xG /90', s: 'xG/90', dir: 1, v: function (p) { return per(p.xg, p); } },
    npxg90: { l: 'xG sem pênalti /90', s: 'npxG/90', dir: 1, v: function (p) { return per(fin(p.xg) ? Math.max(0, p.xg - PEN_XG * (p.pens || 0)) : NaN, p); } },
    gmxg: { l: 'Gols acima do xG /90', s: 'G−xG/90', dir: 1, v: function (p) { return per(add(p.gls, -p.xg), p); } },
    shots90: { l: 'Finalizações /90', s: 'Fin/90', dir: 1, v: function (p) { return per(p.shots, p); } },
    sot90: { l: 'Finalizações no gol /90', s: 'No gol/90', dir: 1, v: function (p) { return per(p.shotsOT, p); } },
    sotPct: { l: 'Finalizações no gol (%)', s: 'No gol %', kind: 'p', dir: 1, min: 'shots', v: function (p) { return div(p.shotsOT, p.shots); } },
    conv: { l: 'Conversão (gols ÷ finalizações)', s: 'Conv %', kind: 'p', dir: 1, min: 'shots', v: function (p) { return div(p.gls, p.shots); } },
    kp90: { l: 'Passes decisivos /90', s: 'Pass D/90', dir: 1, v: function (p) { return per(p.kp, p); } },
    ccc90: { l: 'Chances claras criadas /90', s: 'OCG/90', dir: 1, v: function (p) { return per(p.ccc, p); } },
    crC90: { l: 'Cruzamentos certos /90', s: 'Cruz C/90', dir: 1, v: function (p) { return per(p.crC, p); } },
    crPct: { l: 'Acerto de cruzamento (%)', s: 'Cruz %', kind: 'p', dir: 1, min: 'crA', v: function (p) { return div(p.crC, p.crA); } },
    drb90: { l: 'Fintas /90', s: 'Fnt/90', dir: 1, v: function (p) { return per(p.drb, p); } },
    pasA90: { l: 'Passes tentados /90', s: 'Pass T/90', dir: 1, v: function (p) { return per(p.pasA, p); } },
    pasC90: { l: 'Passes certos /90', s: 'Pass C/90', dir: 1, v: function (p) { return per(p.pasC, p); } },
    pasPct: { l: 'Acerto de passe (%)', s: 'Passe %', kind: 'p', dir: 1, min: 'pasA', v: function (p) { return div(p.pasC, p.pasA); } },
    tklW90: { l: 'Desarmes ganhos /90', s: 'Des G/90', dir: 1, v: function (p) { return per(p.tklW, p); } },
    tklA90: { l: 'Desarmes tentados /90', s: 'Des T/90', dir: 1, v: function (p) { return per(p.tklA, p); } },
    tklPct: { l: 'Acerto de desarme (%)', s: 'Des %', kind: 'p', dir: 1, min: 'tklA', v: function (p) { return fin(p.tklR) && !fin(p.tklA) ? p.tklR : div(p.tklW, p.tklA); } },
    int90: { l: 'Interceptações /90', s: 'Int/90', dir: 1, v: function (p) { return per(p.int, p); } },
    keyTkl90: { l: 'Desarmes decisivos /90', s: 'Des D/90', dir: 1, v: function (p) { return per(p.keyTkl, p); } },
    clr90: { l: 'Alívios /90', s: 'Alív/90', dir: 1, v: function (p) { return per(p.clr, p); } },
    rec90: { l: 'Bolas recuperadas /90 (desarmes + interceptações)', s: 'Recup/90', dir: 1, v: function (p) { return per(add(p.tklW, p.int), p); } },
    hdrW90: { l: 'Cabeceios ganhos /90', s: 'Cab G/90', dir: 1, v: function (p) { return per(p.hdrW, p); } },
    hdrPct: { l: 'Cabeceios ganhos (%)', s: 'Cab %', kind: 'p', dir: 1, min: 'hdrA', v: function (p) { return div(p.hdrW, p.hdrA); } },
    dist90: { l: 'Distância /90 (km)', s: 'km/90', dir: 1, v: function (p) { return per(p.dist, p); } },
    fls90: { l: 'Faltas cometidas /90', s: 'Faltas/90', dir: -1, v: function (p) { return per(p.fls, p); } },
    fa90: { l: 'Faltas sofridas /90', s: 'F sofr/90', dir: 1, v: function (p) { return per(p.fa, p); } },
    err90: { l: 'Erros que deram gol /90', s: 'Erros/90', dir: -1, v: function (p) { return per(p.err, p); } },
    cards90: { l: 'Cartões /90 (vermelho vale 2)', s: 'Cart/90', dir: -1, v: function (p) { return per(add(p.yel, 2 * (p.red || 0)), p); } },
    lost90: { l: 'Posse desperdiçada /90 (passes, cabeceios e chutes errados)', s: 'Perdas/90', dir: -1, v: function (p) {
      if (!fin(p.pasA) || !fin(p.pasC)) return NaN;
      var x = p.pasA - p.pasC;
      if (fin(p.hdrA) && fin(p.hdrW)) x += p.hdrA - p.hdrW;
      if (fin(p.shots) && fin(p.shotsOT)) x += p.shots - p.shotsOT;
      return per(x, p);
    } },
    savePct: { l: 'Defesas ÷ chutes no gol (%)', s: 'Def %', kind: 'p', dir: 1, v: function (p) { if (!hasSaves(p)) return NaN; var s = saves(p); return div(s, s + (p.conc || 0)); } },
    saves90: { l: 'Defesas /90', s: 'Def/90', dir: 1, v: function (p) { return hasSaves(p) ? per(saves(p), p) : NaN; } },
    conc90: { l: 'Gols sofridos /90', s: 'Sofr/90', dir: -1, v: function (p) { return per(p.conc, p); } },
    csPct: { l: 'Jogos sem sofrer gol (%)', s: 'S/ sofrer %', kind: 'p', dir: 1, v: function (p) { return div(p.cs, p.apps); } },
    penSvPct: { l: 'Pênaltis defendidos (%)', s: 'Pên def %', kind: 'p', dir: 1, v: function (p) { return div(p.penSv, p.penF); } }
  };

  var PROFILES = {
    geral: { l: 'Geral (qualquer posição)', d: 'Nota média, participação em gols, recuperação e passe. Use para misturar posições.', m: [['rating', 2], ['pomPct', 1], ['ga90', 1], ['kp90', 1], ['rec90', 1], ['pasPct', 1], ['lost90', 0.5]], file: /overall|geral|elenco|estat/ },
    gk: { l: 'Goleiro', d: 'Taxa de defesas, gols sofridos, jogos sem sofrer gol e erros.', m: [['savePct', 3], ['conc90', 2], ['saves90', 1.5], ['csPct', 1.5], ['err90', 1], ['pasPct', 1], ['rating', 1]], file: /goleir|guarda|gk|keeper/ },
    cb: { l: 'Zagueiro', d: 'Jogo aéreo, interceptação, desarme, alívios e passe; erros pesam contra.', m: [['hdrW90', 1.5], ['hdrPct', 1.5], ['int90', 1.5], ['tklW90', 1], ['tklPct', 1], ['keyTkl90', 1], ['clr90', 1], ['pasPct', 1], ['err90', 1], ['lost90', 0.5]], file: /zagueir|central|defes|cb\b/ },
    fb: { l: 'Lateral / Ala', d: 'Defesa pelo lado somada a cruzamento, criação e fôlego.', m: [['tklW90', 1], ['tklPct', 1], ['int90', 1], ['crC90', 1.2], ['kp90', 1.2], ['ccc90', 1], ['drb90', 0.8], ['ast90', 1], ['pasPct', 0.8], ['dist90', 0.8]], file: /lateral|ala\b|alas\b|fullback|wing.?back/ },
    dm: { l: 'Volante', d: 'Recuperar a bola e entregar sem perder: desarme, interceptação, passe seguro e poucas perdas.', m: [['tklW90', 1.5], ['tklPct', 1], ['int90', 1.5], ['keyTkl90', 1], ['hdrW90', 0.8], ['pasC90', 1], ['pasPct', 1.2], ['lost90', 1], ['fls90', 0.5], ['dist90', 0.5]], file: /volante|vol\b|dm\b|defensive/ },
    b2b: { l: 'Box-to-box', d: 'Cobertura de campo: recupera, carrega, cria e chega na área.', m: [['rec90', 1.5], ['dist90', 1.2], ['pasC90', 1], ['pasPct', 0.8], ['kp90', 1], ['ga90', 1.2], ['shots90', 0.6], ['hdrW90', 0.5], ['drb90', 0.6], ['tklPct', 0.6]], file: /box/ },
    am: { l: 'Armador / Meia criativo', d: 'Criação: passes decisivos, chances claras, assistências e volume de passe com segurança.', m: [['kp90', 1.5], ['ccc90', 1.5], ['ast90', 1.2], ['pasC90', 1], ['pasPct', 1], ['drb90', 0.8], ['npg90', 0.8], ['crC90', 0.5], ['lost90', 0.7]], file: /armador|meia|criativ|playmaker|ap\b/ },
    w: { l: 'Extremo / Ponta', d: 'Um contra um, cruzamento, criação e gol vindo do lado.', m: [['drb90', 1.2], ['crC90', 1], ['kp90', 1], ['ccc90', 1], ['ast90', 1], ['npg90', 1.2], ['npxg90', 1], ['sotPct', 0.6], ['dist90', 0.5]], file: /extremo|ponta|winger/ },
    st: { l: 'Atacante', d: 'Gols sem pênalti, xG, eficiência na finalização e participação no jogo.', m: [['npg90', 2], ['npxg90', 1.5], ['conv', 1], ['sot90', 1], ['gmxg', 0.8], ['ast90', 0.8], ['ccc90', 0.6], ['hdrW90', 0.6], ['drb90', 0.5]], file: /avancad|atacante|striker|forward|centroavante/ }
  };
  var PROFILE_ORDER = ['geral', 'gk', 'cb', 'fb', 'dm', 'b2b', 'am', 'w', 'st'];
  var MIN_ATTEMPTS = 5; // abaixo disso uma taxa (%) não entra no percentil

  // ---------- estado ----------

  var state = lsGet(LS_DATA) || { players: [], files: [], currency: '' };
  var set = Object.assign({ profile: 'geral', source: '', minMins: 270, cost: 'wage', ageMax: '', gameDate: '', search: '', sel: null, sortKey: 'score', sortDir: -1 }, lsGet(LS_SET) || {});
  var calc = null; // resultado do último cálculo

  function save() { lsSet(LS_DATA, state); }
  function saveSet() { lsSet(LS_SET, set); }

  function addFile(name, text) {
    var tbl = tableFromHtml(text);
    if (!tbl) throw new Error('nenhuma tabela de jogadores encontrada');
    var res = recordsFrom(tbl, name);
    if (!res.recs.length) throw new Error('a tabela está vazia');
    state.players.forEach(function (p) { p.src = p.src.filter(function (s) { return s !== name; }); });
    state.players = state.players.filter(function (p) { return p.src.length; });
    var byKey = {};
    state.players.forEach(function (p) { byKey[keyOf(p)] = p; });
    res.recs.forEach(function (r) { var k = keyOf(r); if (byKey[k]) merge(byKey[k], r); else { byKey[k] = r; state.players.push(r); } });
    state.files = state.files.filter(function (f) { return f.name !== name; });
    var prof = detectProfile(name, res.isGK);
    state.files.push({ name: name, count: res.recs.length, profile: prof });
    if (!state.currency) state.currency = res.currency;
    return { count: res.recs.length, profile: prof, missing: ['mins', 'wage'].filter(function (k) { return res.cols.indexOf(k) < 0; }) };
  }
  function detectProfile(name, isGK) {
    if (isGK) return 'gk';
    var n = norm(name);
    for (var i = 1; i < PROFILE_ORDER.length; i++) { var k = PROFILE_ORDER[i]; if (PROFILES[k].file.test(n)) return k; }
    return PROFILES.geral.file.test(n) ? 'geral' : '';
  }
  function removeFile(name) {
    state.players.forEach(function (p) { p.src = p.src.filter(function (s) { return s !== name; }); });
    state.players = state.players.filter(function (p) { return p.src.length; });
    state.files = state.files.filter(function (f) { return f.name !== name; });
    if (set.source === name) set.source = '';
    if (!state.players.length) state.currency = '';
    save(); saveSet(); renderAll();
  }
  function idOf(p) { return keyOf(p); }

  // ---------- cálculo ----------

  function costOf(p, mode) {
    var wageY = fin(p.wageM) ? p.wageM * 12 : NaN;
    if (mode === 'value') return p.val;
    if (mode === 'total') return fin(wageY) ? wageY + (fin(p.val) ? p.val / 4 : 0) : NaN;
    return wageY;
  }
  function attemptsOk(p, def) { return !def.min || (fin(p[def.min]) && p[def.min] >= MIN_ATTEMPTS); }

  function compute() {
    var prof = PROFILES[set.profile] || PROFILES.geral;
    var withStats = [], noStats = [];
    state.players.forEach(function (p) {
      if (set.source && p.src.indexOf(set.source) < 0) return;
      (p.mins > 0 ? withStats : noStats).push(p);
    });
    var pool = withStats.filter(function (p) { return p.mins >= set.minMins; });
    var keys = prof.m.map(function (x) { return x[0]; });
    var vals = {}, pcts = {}, medians = {};
    keys.forEach(function (k) {
      var def = M[k], arr = [];
      pool.forEach(function (p) { var v = def.v(p); if (fin(v) && attemptsOk(p, def)) arr.push(v); });
      arr.sort(function (a, b) { return a - b; });
      vals[k] = arr;
      medians[k] = arr.length ? (arr.length % 2 ? arr[(arr.length - 1) / 2] : (arr[arr.length / 2 - 1] + arr[arr.length / 2]) / 2) : NaN;
    });
    function pctOf(k, v) {
      var arr = vals[k], def = M[k];
      if (!fin(v) || arr.length < 2) return NaN;
      var below = 0, eq = 0;
      for (var i = 0; i < arr.length; i++) { if (arr[i] < v) below++; else if (arr[i] === v) eq++; }
      var pc = Math.min(100, Math.max(0, (below + Math.max(0, eq - 1) / 2) / (arr.length - 1) * 100));
      return def.dir < 0 ? 100 - pc : pc;
    }
    var totalW = prof.m.reduce(function (s, x) { return s + x[1]; }, 0);
    var rows = withStats.map(function (p) {
      var inPool = p.mins >= set.minMins, row = { p: p, id: idOf(p), inPool: inPool, v: {}, pc: {}, cost: costOf(p, set.cost) };
      var sw = 0, sx = 0;
      keys.forEach(function (k, i) {
        var def = M[k], v = def.v(p);
        row.v[k] = v;
        var pc = attemptsOk(p, def) ? pctOf(k, v) : NaN;
        row.pc[k] = pc;
        if (fin(pc)) { sw += prof.m[i][1]; sx += prof.m[i][1] * pc; }
      });
      row.cov = sw / totalW;
      row.score = sw && row.cov >= 0.5 ? sx / sw : NaN;
      return row;
    });
    // custo esperado: score ~ a + b·ln(custo), só com quem entra no grupo
    var fitRows = rows.filter(function (r) { return r.inPool && fin(r.score) && r.cost > 0; });
    var fit = null;
    if (fitRows.length >= 4) {
      var n = fitRows.length, mx = 0, my = 0;
      fitRows.forEach(function (r) { mx += Math.log(r.cost); my += r.score; });
      mx /= n; my /= n;
      var sxy = 0, sxx = 0;
      fitRows.forEach(function (r) { var dx = Math.log(r.cost) - mx; sxy += dx * (r.score - my); sxx += dx * dx; });
      var b = sxx > 0 ? sxy / sxx : 0;
      fit = { a: my - b * mx, b: b, n: n };
      var ss = 0;
      fitRows.forEach(function (r) { r.resid = r.score - (fit.a + fit.b * Math.log(r.cost)); ss += r.resid * r.resid; });
      fit.sd = Math.sqrt(ss / Math.max(1, n - 2));
      fit.thr = Math.max(6, 0.6 * fit.sd);
      rows.forEach(function (r) {
        if (!fin(r.resid) && fin(r.score) && r.cost > 0) r.resid = r.score - (fit.a + fit.b * Math.log(r.cost));
        r.cls = !fin(r.resid) ? '' : r.resid >= fit.thr ? 'good' : r.resid <= -fit.thr ? 'bad' : 'mid';
      });
    }
    var ranked = rows.filter(function (r) { return r.inPool && fin(r.score); }).sort(function (a, b) { return b.score - a.score; });
    ranked.forEach(function (r, i) { r.rank = i + 1; });
    calc = { prof: prof, keys: keys, rows: rows, pool: pool, noStats: noStats, withStats: withStats, fit: fit, medians: medians, ranked: ranked, pctOf: pctOf };
    // seleção: mantém só quem existe; sem seleção, os 2 melhores
    var ids = {}; rows.forEach(function (r) { ids[r.id] = r; });
    if (!Array.isArray(set.sel)) set.sel = ranked.slice(0, 2).map(function (r) { return r.id; });
    else set.sel = set.sel.filter(function (id) { return ids[id]; }).slice(0, 3);
    calc.byId = ids;
  }

  // ---------- formatação ----------

  var nf = function (d) { return new Intl.NumberFormat('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d }); };
  var NF = [nf(0), nf(1), nf(2)];
  function fmtMetric(k, v) {
    if (!fin(v)) return '—';
    var def = M[k];
    if (def.kind === 'p') return NF[0].format(v * 100) + '%';
    if (def.kind === 'r') return NF[2].format(v);
    return NF[Math.abs(v) >= 10 ? 1 : 2].format(v);
  }
  function cur() { return state.currency || '€'; }
  function fmtMoney(v) {
    if (!fin(v)) return '—';
    var a = Math.abs(v), s;
    if (a >= 1e6) s = (a >= 1e8 ? NF[0] : NF[1]).format(v / 1e6).replace(/,0$/, '') + ' mi';
    else if (a >= 1e3) s = (a >= 1e5 ? NF[0] : NF[1]).format(v / 1e3).replace(/,0$/, '') + ' mil';
    else s = NF[0].format(v);
    return cur() + ' ' + s;
  }
  function fmtDate(t) { if (!fin(t)) return '—'; var d = new Date(t); return ('0' + d.getUTCDate()).slice(-2) + '/' + ('0' + (d.getUTCMonth() + 1)).slice(-2) + '/' + d.getUTCFullYear(); }
  function monthsLeft(p) {
    if (!set.gameDate || !fin(p.expires)) return NaN;
    var g = Date.parse(set.gameDate + 'T00:00:00Z');
    return fin(g) ? (p.expires - g) / (30.44 * 864e5) : NaN;
  }
  function pctBg(pc) {
    if (!fin(pc)) return '';
    var d = (pc - 50) / 50, a = Math.min(0.42, Math.abs(d) * 0.42);
    return 'background:rgba(var(' + (d >= 0 ? '--mb-pos' : '--mb-neg') + '),' + a.toFixed(3) + ')';
  }
  function residBg(r) {
    if (!fin(r)) return '';
    var a = Math.min(0.42, Math.abs(r) / 25 * 0.42);
    return 'background:rgba(var(' + (r >= 0 ? '--mb-pos' : '--mb-neg') + '),' + a.toFixed(3) + ')';
  }
  function signed(v, d) { return fin(v) ? (v > 0 ? '+' : v < 0 ? '−' : '') + NF[d == null ? 0 : d].format(Math.abs(v)) : '—'; }
  var INF = { les: 'lesionado', emp: 'emprestado', int: 'na seleção', sus: 'suspenso', ind: 'indisponível', tl: 'na lista de transferências', ld: 'disponível para empréstimo', prt: 'Prt' };
  function infTag(p) {
    if (!p.inf) return '';
    var k = norm(p.inf), t = INF[k] || p.inf;
    return ' <span class="mb-tag' + (k === 'les' || k === 'sus' ? ' warn' : '') + '" title="Coluna Inf: ' + esc(p.inf) + '">' + esc(t) + '</span>';
  }
  var SER = ['var(--mb-s1)', 'var(--mb-s2)', 'var(--mb-s3)'];

  // ---------- tooltip ----------

  var tip = null;
  function showTip(html, ev) {
    tip = tip || $('mbTip');
    tip.innerHTML = html; tip.hidden = false;
    var x = ev.clientX + 14, y = ev.clientY + 14, w = tip.offsetWidth, h = tip.offsetHeight;
    if (x + w > window.innerWidth - 8) x = ev.clientX - w - 14;
    if (y + h > window.innerHeight - 8) y = ev.clientY - h - 14;
    tip.style.left = Math.max(8, x) + 'px'; tip.style.top = Math.max(8, y) + 'px';
  }
  function hideTip() { if (tip) tip.hidden = true; }

  // ---------- render ----------

  function renderAll() {
    renderFiles();
    renderControls();
    var has = state.players.length > 0;
    $('mbEmpty').hidden = has;
    $('mbMain').hidden = !has;
    if (!has) { $('mbKpis').innerHTML = ''; return; }
    compute();
    saveSet();
    renderKpis();
    renderScatter();
    renderCompare();
    renderRead();
    renderTable();
    renderNoStats();
  }

  function renderFiles() {
    $('mbFiles').innerHTML = state.files.map(function (f) {
      return '<span class="mb-chip" title="' + esc(f.name) + '"><b>' + esc(f.name) + '</b> ' + f.count + ' jog.' +
        (f.profile ? ' · ' + esc(PROFILES[f.profile].l.split(' /')[0]) : '') +
        '<button type="button" data-rm="' + esc(f.name) + '" aria-label="Remover ' + esc(f.name) + '">✕</button></span>';
    }).join('');
  }

  function renderControls() {
    var ps = $('mbProfile');
    if (!ps.options.length) ps.innerHTML = PROFILE_ORDER.map(function (k) { return '<option value="' + k + '">' + esc(PROFILES[k].l) + '</option>'; }).join('');
    ps.value = set.profile;
    $('mbProfileDesc').textContent = (PROFILES[set.profile] || PROFILES.geral).d + ' Score = média ponderada dos percentis no grupo de comparação (0 a 100).';
    var src = $('mbSource');
    src.innerHTML = '<option value="">Todos os arquivos</option>' + state.files.map(function (f) { return '<option value="' + esc(f.name) + '">Só ' + esc(f.name) + '</option>'; }).join('');
    src.value = state.files.some(function (f) { return f.name === set.source; }) ? set.source : '';
    $('mbMin').value = set.minMins;
    $('mbMinOut').textContent = set.minMins + ' min (≈ ' + NF[0].format(set.minMins / 90) + ' jogos)';
    $('mbCost').value = set.cost;
    $('mbAge').value = set.ageMax;
    $('mbDate').value = set.gameDate;
    $('mbSearch').value = set.search;
  }

  function kpi(k, v, s) { return '<div class="mb-kpi"><div class="k">' + k + '</div><div class="v">' + v + '</div><div class="s">' + s + '</div></div>'; }
  function renderKpis() {
    var c = calc, best = c.ranked[0];
    var bargains = c.rows.filter(function (r) { return r.inPool && fin(r.resid); }).sort(function (a, b) { return b.resid - a.resid; });
    var bg = bargains[0];
    $('mbKpis').innerHTML =
      kpi('Jogadores', NF[0].format(c.withStats.length + c.noStats.length), c.withStats.length + ' com minutos · ' + c.noStats.length + ' sem') +
      kpi('Grupo de comparação', NF[0].format(c.pool.length), 'com ' + set.minMins + '+ min' + (c.pool.length < 8 ? ' · grupo pequeno' : '')) +
      kpi('Melhor score', best ? NF[0].format(best.score) : '—', best ? esc(best.p.name) + ' · ' + esc(best.p.club) : 'sem dados suficientes') +
      kpi('Maior barganha', bg ? signed(bg.resid) + ' pts' : '—', bg ? esc(bg.p.name) + ' · ' + fmtMoney(bg.cost) + (set.cost === 'value' ? ' de valor' : '/ano') : 'precisa de 4+ jogadores com custo');
  }

  function niceTicks(lo, hi) {
    var out = [], k = Math.floor(Math.log10(lo)), steps = [1, 2, 5];
    for (var e = k; e <= Math.ceil(Math.log10(hi)); e++) steps.forEach(function (s) { var v = s * Math.pow(10, e); if (v >= lo && v <= hi) out.push(v); });
    if (out.length > 7) out = out.filter(function (v) { var m = v / Math.pow(10, Math.floor(Math.log10(v))); return m === 1 || m === 5 || out.length <= 7; });
    if (out.length > 7) out = out.filter(function (v) { return v / Math.pow(10, Math.floor(Math.log10(v))) === 1; });
    return out;
  }

  function renderScatter() {
    var el = $('mbScatter'), c = calc;
    var pts = c.rows.filter(function (r) { return r.inPool && fin(r.score) && r.cost > 0; });
    var note = $('mbScatterNote'), costName = { wage: 'salário anual', total: 'salário anual + valor ÷ 4', value: 'valor estimado' }[set.cost];
    if (pts.length < 2) {
      el.innerHTML = '<p class="hint">Preciso de pelo menos 2 jogadores com score e ' + costName + ' para montar o gráfico.</p>';
      $('mbScatterLegend').innerHTML = ''; note.textContent = ''; return;
    }
    var W = Math.max(320, el.clientWidth || 640), H = Math.round(Math.min(420, Math.max(280, W * 0.56)));
    var m = { l: 40, r: 18, t: 14, b: 40 }, iw = W - m.l - m.r, ih = H - m.t - m.b;
    var lo = Infinity, hi = 0;
    pts.forEach(function (r) { lo = Math.min(lo, r.cost); hi = Math.max(hi, r.cost); });
    if (hi / lo < 4) { var mid = Math.sqrt(lo * hi); lo = mid / 2.2; hi = mid * 2.2; } else { lo /= 1.35; hi *= 1.35; }
    var X = function (v) { return m.l + (Math.log(v) - Math.log(lo)) / (Math.log(hi) - Math.log(lo)) * iw; };
    var Y = function (v) { return m.t + (1 - v / 100) * ih; };
    var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Score do perfil por ' + costName + ', escala logarítmica">';
    [0, 25, 50, 75, 100].forEach(function (v) { s += '<line class="grid" x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + Y(v) + '" y2="' + Y(v) + '"/><text x="' + (m.l - 6) + '" y="' + (Y(v) + 4) + '" text-anchor="end">' + v + '</text>'; });
    niceTicks(lo, hi).forEach(function (v) { s += '<line class="grid" x1="' + X(v) + '" x2="' + X(v) + '" y1="' + m.t + '" y2="' + (m.t + ih) + '"/><text x="' + X(v) + '" y="' + (H - m.b + 16) + '" text-anchor="middle">' + esc(fmtMoney(v).replace(cur() + ' ', '')) + '</text>'; });
    s += '<line class="axis" x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + (m.t + ih) + '" y2="' + (m.t + ih) + '"/>';
    s += '<text x="' + (m.l + iw / 2) + '" y="' + (H - 6) + '" text-anchor="middle">' + esc(costName[0].toUpperCase() + costName.slice(1)) + ' (' + esc(cur()) + ', escala log)</text>';
    s += '<text x="12" y="' + (m.t + ih / 2) + '" text-anchor="middle" transform="rotate(-90 12 ' + (m.t + ih / 2) + ')">Score do perfil</text>';
    var f = c.fit;
    if (f) {
      var band = [], step = 24;
      for (var i = 0; i <= step; i++) { var cx = Math.exp(Math.log(lo) + (Math.log(hi) - Math.log(lo)) * i / step); band.push([X(cx), f.a + f.b * Math.log(cx)]); }
      var clampY = function (v) { return Y(Math.max(0, Math.min(100, v))); };
      s += '<path class="band" d="M' + band.map(function (b) { return b[0].toFixed(1) + ' ' + clampY(b[1] + f.thr).toFixed(1); }).join('L') + 'L' + band.slice().reverse().map(function (b) { return b[0].toFixed(1) + ' ' + clampY(b[1] - f.thr).toFixed(1); }).join('L') + 'Z"/>';
      s += '<path class="fit" d="M' + band.map(function (b) { return b[0].toFixed(1) + ' ' + clampY(b[1]).toFixed(1); }).join('L') + '"/>';
    }
    var color = function (r) { return r.cls === 'good' ? 'var(--mb-s1)' : r.cls === 'bad' ? 'var(--mb-s2)' : 'var(--mb-neutral)'; };
    var order = pts.slice().sort(function (a, b) { return (set.sel.indexOf(a.id) >= 0) - (set.sel.indexOf(b.id) >= 0); });
    order.forEach(function (r) {
      var sel = set.sel.indexOf(r.id) >= 0;
      s += '<circle class="dot' + (sel ? ' sel' : '') + '" cx="' + X(r.cost).toFixed(1) + '" cy="' + Y(r.score).toFixed(1) + '" r="' + (sel ? 6.5 : 5) + '" fill="' + color(r) + '"/>';
    });
    // rótulos: selecionados + 3 maiores barganhas
    var lab = pts.filter(function (r) { return set.sel.indexOf(r.id) >= 0; });
    pts.filter(function (r) { return r.cls === 'good'; }).sort(function (a, b) { return b.resid - a.resid; }).slice(0, 3).forEach(function (r) { if (lab.indexOf(r) < 0) lab.push(r); });
    var placed = pts.map(function (r) { return [X(r.cost) - 6, Y(r.score) - 6, X(r.cost) + 6, Y(r.score) + 6]; });
    lab.forEach(function (r) {
      var x = X(r.cost), y0 = Y(r.score), w = r.p.name.length * 6.6 + 4, anchor = x > W - w - 20 ? 'end' : 'start', tx = anchor === 'end' ? x - 9 : x + 9;
      var bx0 = anchor === 'end' ? tx - w : tx, y = y0 - 9;
      var hits = function (yy) { return placed.some(function (q) { return bx0 < q[2] && bx0 + w > q[0] && yy - 11 < q[3] && yy + 3 > q[1]; }); };
      var cands = [y0 - 9, y0 + 16, y0 - 23, y0 + 30], ok = false;
      for (var k = 0; k < cands.length; k++) { if (!hits(cands[k])) { y = cands[k]; ok = true; break; } }
      if (!ok && set.sel.indexOf(r.id) < 0) return;
      placed.push([bx0, y - 11, bx0 + w, y + 3]);
      s += '<text class="lbl" x="' + tx.toFixed(1) + '" y="' + y.toFixed(1) + '" text-anchor="' + anchor + '">' + esc(r.p.name) + '</text>';
    });
    pts.forEach(function (r, i) { s += '<circle class="hit" data-i="' + i + '" cx="' + X(r.cost).toFixed(1) + '" cy="' + Y(r.score).toFixed(1) + '" r="11"/>'; });
    s += '</svg>';
    el.innerHTML = s;
    el._pts = pts;
    $('mbScatterLegend').innerHTML = f ?
      '<span><i style="background:var(--mb-s1)"></i>Barganha: rende ' + NF[0].format(f.thr) + '+ pts acima do esperado</span>' +
      '<span><i style="background:var(--mb-neutral)"></i>Dentro do esperado</span>' +
      '<span><i style="background:var(--mb-s2)"></i>Caro para o que rende</span>' +
      '<span><i class="line"></i>Score esperado para o custo</span>' : '<span>Com menos de 4 jogadores com custo não dá para estimar o esperado.</span>';
    note.textContent = f ? 'Linha tracejada: score médio esperado para cada nível de custo, ajustado nos ' + f.n + ' jogadores do grupo. Quanto mais acima dela, mais o jogador rende pelo que custa. Clique num ponto para comparar.' : '';
  }

  function scatterTip(r) {
    var p = r.p;
    return '<b>' + esc(p.name) + '</b> <span class="m">' + esc(p.club) + (fin(p.age) ? ' · ' + p.age + ' anos' : '') + '</span><br>' +
      'Score: <b>' + NF[0].format(r.score) + '</b>' + (r.rank ? ' <span class="m">(' + r.rank + 'º)</span>' : '') + '<br>' +
      ({ wage: 'Salário anual', total: 'Custo anual est.', value: 'Valor' }[set.cost]) + ': ' + fmtMoney(r.cost) + '<br>' +
      (fin(r.resid) ? 'Vs. esperado: <b>' + signed(r.resid) + ' pts</b><br>' : '') +
      '<span class="m">' + NF[0].format(p.mins) + ' min</span>';
  }

  function radarSvg(rows, keys) {
    var N = keys.length, S = 380, cx = S / 2, cy = S / 2 + 4, R = 118;
    var ang = function (i) { return -Math.PI / 2 + i * 2 * Math.PI / N; };
    var pt = function (i, v) { return [cx + Math.cos(ang(i)) * R * v / 100, cy + Math.sin(ang(i)) * R * v / 100]; };
    var s = '<svg viewBox="0 0 ' + S + ' ' + (S + 8) + '" role="img" aria-label="Radar de percentis do perfil">';
    [25, 50, 75, 100].forEach(function (v) {
      s += '<polygon class="ring' + (v === 50 ? ' mid' : '') + '" points="' + keys.map(function (k, i) { return pt(i, v).map(function (n) { return n.toFixed(1); }).join(','); }).join(' ') + '"/>';
    });
    keys.forEach(function (k, i) {
      var e = pt(i, 100), l = pt(i, 122), a = Math.cos(ang(i));
      s += '<line class="spoke" x1="' + cx + '" y1="' + cy + '" x2="' + e[0].toFixed(1) + '" y2="' + e[1].toFixed(1) + '"/>';
      s += '<text x="' + l[0].toFixed(1) + '" y="' + (l[1] + 4).toFixed(1) + '" text-anchor="' + (a > 0.3 ? 'start' : a < -0.3 ? 'end' : 'middle') + '">' + esc(M[k].s) + '</text>';
    });
    rows.forEach(function (r, j) {
      var poly = keys.map(function (k, i) { return pt(i, fin(r.pc[k]) ? Math.max(2, r.pc[k]) : 0).map(function (n) { return n.toFixed(1); }).join(','); }).join(' ');
      s += '<polygon class="area" points="' + poly + '" fill="' + SER[j] + '" stroke="' + SER[j] + '"/>';
    });
    rows.forEach(function (r, j) {
      keys.forEach(function (k, i) {
        if (!fin(r.pc[k])) return;
        var q = pt(i, Math.max(2, r.pc[k]));
        s += '<circle class="vx" cx="' + q[0].toFixed(1) + '" cy="' + q[1].toFixed(1) + '" r="4" fill="' + SER[j] + '"/>';
        s += '<circle class="hit" data-r="' + j + '" data-k="' + k + '" cx="' + q[0].toFixed(1) + '" cy="' + q[1].toFixed(1) + '" r="9"/>';
      });
    });
    return s + '</svg>';
  }

  function renderCompare() {
    var c = calc, rows = set.sel.map(function (id) { return c.byId[id]; }).filter(Boolean);
    $('mbSelList').innerHTML = rows.length ? rows.map(function (r, j) {
      return '<span class="mb-sel"><i style="background:' + SER[j] + '"></i>' + esc(r.p.name) + '<button type="button" data-unsel="' + esc(r.id) + '" aria-label="Tirar ' + esc(r.p.name) + ' da comparação">✕</button></span>';
    }).join('') : '<span class="hint" style="margin:0">Clique em jogadores no ranking ou no gráfico.</span>';
    var radar = $('mbRadar');
    if (!rows.length) { radar.innerHTML = ''; $('mbCmp').innerHTML = ''; return; }
    radar.innerHTML = radarSvg(rows, c.keys);
    radar._rows = rows;
    var h = '<table class="mb-cmp"><thead><tr><th>Métrica</th>' + rows.map(function (r, j) { return '<th><span style="color:' + SER[j] + '">●</span> ' + esc(r.p.name.split(' ').slice(-1)[0]) + '</th>'; }).join('') + '<th>Mediana</th></tr></thead><tbody>';
    h += '<tr><td><b>Score</b></td>' + rows.map(function (r) { return '<td><b>' + (fin(r.score) ? NF[0].format(r.score) : '—') + '</b></td>'; }).join('') + '<td></td></tr>';
    c.keys.forEach(function (k) {
      h += '<tr><td title="' + esc(M[k].l) + '">' + esc(M[k].l) + (M[k].dir < 0 ? ' <small>(menor é melhor)</small>' : '') + '</td>' + rows.map(function (r) {
        return '<td style="' + pctBg(r.pc[k]) + '">' + fmtMetric(k, r.v[k]) + (fin(r.pc[k]) ? ' <small>p' + NF[0].format(r.pc[k]) + '</small>' : '') + '</td>';
      }).join('') + '<td class="dim">' + fmtMetric(k, c.medians[k]) + '</td></tr>';
    });
    h += '<tr><td>Minutos</td>' + rows.map(function (r) { return '<td>' + NF[0].format(r.p.mins) + '</td>'; }).join('') + '<td></td></tr>';
    h += '<tr><td>Salário anual</td>' + rows.map(function (r) { return '<td>' + fmtMoney(r.p.wageM * 12) + '</td>'; }).join('') + '<td></td></tr>';
    h += '</tbody></table>';
    $('mbCmp').innerHTML = h;
  }

  function renderRead() {
    var c = calc, rows = set.sel.map(function (id) { return c.byId[id]; }).filter(Boolean);
    if (!rows.length) { $('mbRead').innerHTML = '<p class="hint" style="margin:0">Selecione um jogador para ver a leitura.</p>'; return; }
    $('mbRead').innerHTML = '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:16px">' + rows.map(function (r, j) { return readOne(r, j); }).join('') + '</div>';
  }

  function readOne(r, j) {
    var c = calc, p = r.p, items = [];
    var pcs = c.keys.map(function (k) { return { k: k, pc: r.pc[k], v: r.v[k] }; }).filter(function (x) { return fin(x.pc); });
    var strong = pcs.filter(function (x) { return x.pc >= 75; }).sort(function (a, b) { return b.pc - a.pc; }).slice(0, 4);
    var weak = pcs.filter(function (x) { return x.pc <= 25; }).sort(function (a, b) { return a.pc - b.pc; }).slice(0, 3);
    var li = function (x) { return esc(M[x.k].l) + ': ' + fmtMetric(x.k, x.v) + ' (p' + NF[0].format(x.pc) + ')'; };
    if (fin(r.score)) items.push('Score <b>' + NF[0].format(r.score) + '</b> no perfil ' + esc(c.prof.l) + (r.rank ? ', ' + r.rank + 'º de ' + c.ranked.length : ' (fora do grupo: menos de ' + set.minMins + ' min)') + '.');
    else items.push('Sem score: faltam dados para ' + NF[0].format((1 - r.cov) * 100) + '% do peso do perfil.');
    if (fin(r.resid)) {
      var tag = r.cls === 'good' ? '<span class="mb-tag good">barganha</span>' : r.cls === 'bad' ? '<span class="mb-tag bad">caro para o que rende</span>' : '<span class="mb-tag">preço justo</span>';
      items.push(tag + ' Rende ' + signed(r.resid) + ' pts em relação ao esperado para quem custa ' + fmtMoney(r.cost) + (set.cost === 'value' ? '' : '/ano') + '.');
    }
    if (strong.length) items.push('<b>Fortes:</b> ' + strong.map(li).join('; ') + '.');
    if (weak.length) items.push('<b>Fracos:</b> ' + weak.map(li).join('; ') + '.');
    if (r.cov < 1) items.push('Sem dado no relatório para: ' + c.keys.filter(function (k) { return !fin(r.pc[k]); }).map(function (k) { return M[k].s; }).join(', ') + '.');
    if (p.mins < 900) items.push('<span class="mb-tag warn">amostra pequena</span> ' + NF[0].format(p.mins) + ' min (≈ ' + NF[0].format(p.mins / 90) + ' jogos completos): trate como indício, não conclusão.');
    var ga = add(p.gls || 0, p.ast || 0), rec = add(p.tklW, p.int), wy = p.wageM * 12;
    if (fin(wy) && ['st', 'w', 'am', 'b2b', 'fb'].indexOf(set.profile) >= 0 && ga > 0) items.push('Custo em salário por gol ou assistência no período: ' + fmtMoney(wy / ga) + ' (salário anual ÷ ' + ga + ').');
    if (fin(wy) && ['dm', 'cb', 'b2b', 'fb'].indexOf(set.profile) >= 0 && rec > 0) items.push('Salário anual por bola recuperada no período: ' + fmtMoney(wy / rec) + ' (' + rec + ' recuperações).');
    var ml = monthsLeft(p);
    if (fin(ml)) items.push(ml <= 0 ? '<span class="mb-tag warn">contrato vencido</span>' : ml <= 12 ? '<span class="mb-tag good">contrato acaba em ' + NF[0].format(ml) + ' meses</span> pode sair mais barato ou de graça.' : 'Contrato até ' + fmtDate(p.expires) + ' (' + NF[1].format(ml / 12) + ' anos).');
    else if (fin(p.expires)) items.push('Contrato até ' + fmtDate(p.expires) + '. Informe a data do save para contar o tempo restante.');
    if (p.valNote) items.push('Valor: ' + esc(p.valNote) + '.');
    return '<div><h3><span style="color:' + SER[j] + '">●</span> ' + esc(p.name) + ' <span class="hint" style="font-weight:400">' + esc(p.club) + (fin(p.age) ? ' · ' + p.age + ' anos' : '') + (p.nat ? ' · ' + esc(p.nat) : '') + '</span>' + infTag(p) + '</h3><ul>' +
      items.map(function (t) { return '<li>' + t + '</li>'; }).join('') + '</ul></div>';
  }

  function renderTable() {
    var c = calc, q = norm(set.search), ageMax = +set.ageMax || 0;
    var rows = c.rows.filter(function (r) {
      if (ageMax && fin(r.p.age) && r.p.age > ageMax) return false;
      if (q && norm(r.p.name + ' ' + r.p.club + ' ' + r.p.nat).indexOf(q) < 0) return false;
      return true;
    });
    var cols = [
      { k: 'sel', l: '', cls: 'l' },
      { k: 'rank', l: '#', get: function (r) { return r.rank || Infinity; }, dir: 1 },
      { k: 'name', l: 'Jogador', cls: 'l', get: function (r) { return norm(r.p.name); }, dir: 1 },
      { k: 'age', l: 'Idade', get: function (r) { return r.p.age; }, dir: 1 },
      { k: 'mins', l: 'Min', get: function (r) { return r.p.mins; } },
      { k: 'score', l: 'Score', get: function (r) { return r.score; } },
      { k: 'resid', l: 'Vs. custo', title: 'Pontos de score acima (+) ou abaixo (−) do esperado para o custo', get: function (r) { return r.resid; } },
      { k: 'wage', l: 'Salário/ano', get: function (r) { return r.p.wageM * 12; } },
      { k: 'val', l: 'Valor', get: function (r) { return r.p.val; } },
      { k: 'exp', l: 'Contrato', get: function (r) { return r.p.expires; }, dir: 1 }
    ].concat(c.keys.map(function (k) { return { k: 'm:' + k, l: M[k].s, title: M[k].l + (M[k].dir < 0 ? ' (menor é melhor)' : ''), get: function (r) { return fin(r.pc[k]) ? r.pc[k] : -1; } }; }));
    var sc = cols.filter(function (x) { return x.k === set.sortKey; })[0] || cols[5];
    rows.sort(function (a, b) {
      if (a.inPool !== b.inPool) return a.inPool ? -1 : 1;
      var va = sc.get(a), vb = sc.get(b), fa = typeof va === 'string' || fin(va), fb = typeof vb === 'string' || fin(vb);
      if (fa !== fb) return fa ? -1 : 1;
      if (va === vb) return (b.score || -1) - (a.score || -1);
      return (va < vb ? -1 : 1) * set.sortDir;
    });
    var h = '<thead><tr>' + cols.map(function (col) {
      var sorted = col.k === set.sortKey ? (set.sortDir < 0 ? 'descending' : 'ascending') : null;
      return '<th class="' + (col.cls || '') + '"' + (col.get ? ' data-sort="' + col.k + '"' : '') + (sorted ? ' aria-sort="' + sorted + '"' : '') + (col.title ? ' title="' + esc(col.title) + '"' : '') + '>' + esc(col.l) + '</th>';
    }).join('') + '</tr></thead><tbody>';
    rows.forEach(function (r) {
      var p = r.p, on = set.sel.indexOf(r.id) >= 0, ml = monthsLeft(p);
      h += '<tr data-id="' + esc(r.id) + '" class="' + (on ? 'on' : '') + '">' +
        '<td class="l"><input type="checkbox" tabindex="-1" aria-label="Comparar ' + esc(p.name) + '"' + (on ? ' checked' : '') + '></td>' +
        '<td class="dim">' + (r.rank || '—') + '</td>' +
        '<td class="l"><span class="pn">' + esc(p.name) + '</span>' + infTag(p) + '<span class="pc">' + esc(p.club) + (p.nat ? ' · ' + esc(p.nat) : '') + '</span></td>' +
        '<td>' + (fin(p.age) ? p.age : '—') + '</td>' +
        '<td class="' + (r.inPool ? '' : 'dim') + '" title="' + (r.inPool ? '' : 'Abaixo do mínimo de minutos: fora do grupo') + '">' + NF[0].format(p.mins) + '</td>' +
        '<td' + (r.inPool ? '' : ' class="dim" title="Fora do grupo (poucos minutos): score só indicativo"') + '>' + (fin(r.score) ? '<span class="mb-scorecell"' + (r.inPool ? '' : ' style="opacity:.55"') + '><span class="mb-scorebar"><i style="width:' + r.score.toFixed(0) + '%"></i></span><b>' + NF[0].format(r.score) + '</b></span>' : '<span class="na">—</span>') + (r.cov < 0.999 && fin(r.score) ? ' <span class="mb-tag" title="Faltam métricas do perfil no relatório">parcial</span>' : '') + '</td>' +
        (r.inPool ? '<td style="' + residBg(r.resid) + '">' + signed(r.resid) + '</td>' : '<td class="dim" title="Fora do grupo">' + signed(r.resid) + '</td>') +
        '<td>' + fmtMoney(p.wageM * 12) + '</td>' +
        '<td title="' + esc(fin(p.valLo) ? fmtMoney(p.valLo) + ' a ' + fmtMoney(p.valHi) : p.valNote) + '">' + (fin(p.val) ? fmtMoney(p.val) : '<span class="na">' + esc(p.valNote || '—') + '</span>') + '</td>' +
        '<td>' + fmtDate(p.expires) + (fin(ml) && ml <= 12 ? ' <span class="mb-tag ' + (ml <= 0 ? 'warn' : 'good') + '">' + (ml <= 0 ? 'vencido' : NF[0].format(ml) + ' m') + '</span>' : '') + '</td>' +
        c.keys.map(function (k) { return '<td style="' + pctBg(r.pc[k]) + '" title="' + (fin(r.pc[k]) ? 'Percentil ' + NF[0].format(r.pc[k]) : 'Fora do percentil') + '">' + fmtMetric(k, r.v[k]) + '</td>'; }).join('') +
        '</tr>';
    });
    h += '</tbody>';
    $('mbTable').innerHTML = h;
    $('mbTableHint').textContent = '· ' + rows.length + ' jogador' + (rows.length === 1 ? '' : 'es') + (rows.length < c.rows.length ? ' (filtrado)' : '');
  }

  function renderNoStats() {
    var list = calc.noStats;
    $('mbNoStatsCard').hidden = !list.length;
    if (!list.length) return;
    $('mbNoStats').innerHTML = '<thead><tr><th>Jogador</th><th>Clube</th><th>Idade</th><th>Salário/ano</th><th>Valor</th><th>Contrato</th></tr></thead><tbody>' +
      list.map(function (p) {
        return '<tr><td><b>' + esc(p.name) + '</b>' + infTag(p) + '</td><td>' + esc(p.club) + '</td><td>' + (fin(p.age) ? p.age : '—') + '</td><td>' + fmtMoney(p.wageM * 12) + '</td><td>' + (fin(p.val) ? fmtMoney(p.val) : esc(p.valNote || '—')) + '</td><td>' + fmtDate(p.expires) + '</td></tr>';
      }).join('') + '</tbody>';
  }

  // ---------- eventos ----------

  function toggleSel(id) {
    set.sel = set.sel || [];
    var i = set.sel.indexOf(id);
    if (i >= 0) set.sel.splice(i, 1);
    else { set.sel.push(id); if (set.sel.length > 3) set.sel.shift(); }
    saveSet(); renderAll();
  }

  function msg(text, err) { var m = $('mbMsg'); m.textContent = text; m.className = 'mb-msg ' + (err ? 'err' : 'ok'); }

  function loadFiles(files) {
    var list = Array.prototype.slice.call(files || []);
    if (!list.length) return;
    var done = 0, ok = [], bad = [], lastProf = '';
    list.forEach(function (file) {
      var rd = new FileReader();
      rd.onload = function () {
        try {
          var res = addFile(file.name, String(rd.result));
          ok.push(file.name + ' (' + res.count + ')' + (res.missing.length ? ' sem coluna de ' + res.missing.map(function (k) { return k === 'mins' ? 'minutos' : 'salário'; }).join(' e ') : ''));
          if (res.profile) lastProf = res.profile;
        } catch (e) { bad.push(file.name + ': ' + e.message); }
        if (++done === list.length) finish();
      };
      rd.onerror = function () { bad.push(file.name + ': não consegui ler'); if (++done === list.length) finish(); };
      rd.readAsText(file);
    });
    function finish() {
      if (lastProf) set.profile = lastProf;
      set.sel = null;
      save();
      msg((ok.length ? 'Carregado: ' + ok.join(', ') + '. ' : '') + (bad.length ? 'Erro: ' + bad.join('; ') : ''), bad.length && !ok.length);
      renderAll();
    }
  }

  function loadSample() {
    try {
      var res = recordsFrom({ header: SAMPLE.header, rows: SAMPLE.rows }, SAMPLE.name);
      var fake = '<table><tr>' + SAMPLE.header.map(function (h) { return '<th>' + esc(h) + '</th>'; }).join('') + '</tr>' +
        SAMPLE.rows.map(function (r) { return '<tr>' + r.map(function (c) { return '<td>' + esc(c) + '</td>'; }).join('') + '</tr>'; }).join('') + '</table>';
      addFile(SAMPLE.name, fake);
      set.profile = 'dm'; set.minMins = 180; set.sel = null; set.source = '';
      save();
      msg('Exemplo carregado: ' + res.recs.length + ' volantes, ' + res.recs.filter(function (r) { return r.mins > 0; }).length + ' com minutos.');
      renderAll();
    } catch (e) { msg('Erro no exemplo: ' + e.message, true); }
  }

  function bind() {
    var drop = $('mbDrop'), file = $('mbFile');
    $('mbPick').addEventListener('click', function () { file.click(); });
    file.addEventListener('change', function () { loadFiles(file.files); file.value = ''; });
    ['dragenter', 'dragover'].forEach(function (t) { drop.addEventListener(t, function (e) { e.preventDefault(); drop.classList.add('over'); }); });
    ['dragleave', 'drop'].forEach(function (t) { drop.addEventListener(t, function (e) { e.preventDefault(); drop.classList.remove('over'); }); });
    drop.addEventListener('drop', function (e) { loadFiles(e.dataTransfer && e.dataTransfer.files); });
    $('mbSample').addEventListener('click', loadSample);
    $('mbSample2').addEventListener('click', loadSample);
    var clearArm = 0;
    $('mbClear').addEventListener('click', function () {
      var b = $('mbClear');
      if (!state.players.length) return;
      if (Date.now() - clearArm > 4000) {
        clearArm = Date.now(); b.textContent = 'Clique de novo para apagar';
        setTimeout(function () { b.textContent = 'Limpar tudo'; }, 4000);
        return;
      }
      clearArm = 0; b.textContent = 'Limpar tudo';
      state = { players: [], files: [], currency: '' }; set.sel = null; set.source = '';
      save(); msg(''); renderAll();
    });
    $('mbFiles').addEventListener('click', function (e) { var b = e.target.closest('[data-rm]'); if (b) removeFile(b.getAttribute('data-rm')); });
    $('mbProfile').addEventListener('change', function (e) { set.profile = e.target.value; set.sortKey = 'score'; set.sortDir = -1; renderAll(); });
    $('mbSource').addEventListener('change', function (e) { set.source = e.target.value; renderAll(); });
    $('mbMin').addEventListener('input', function (e) { set.minMins = +e.target.value; renderAll(); });
    $('mbCost').addEventListener('change', function (e) { set.cost = e.target.value; renderAll(); });
    $('mbAge').addEventListener('input', function (e) { set.ageMax = e.target.value; renderAll(); });
    $('mbDate').addEventListener('change', function (e) { set.gameDate = e.target.value; renderAll(); });
    $('mbSearch').addEventListener('input', function (e) { set.search = e.target.value; saveSet(); renderTable(); });

    $('mbTable').addEventListener('click', function (e) {
      var th = e.target.closest('th[data-sort]');
      if (th) {
        var k = th.getAttribute('data-sort');
        if (set.sortKey === k) set.sortDir = -set.sortDir;
        else { set.sortKey = k; set.sortDir = ['rank', 'name', 'age', 'exp'].indexOf(k) >= 0 ? 1 : -1; }
        saveSet(); renderTable(); return;
      }
      var tr = e.target.closest('tr[data-id]');
      if (tr) toggleSel(tr.getAttribute('data-id'));
    });
    $('mbSelList').addEventListener('click', function (e) { var b = e.target.closest('[data-unsel]'); if (b) toggleSel(b.getAttribute('data-unsel')); });

    var sc = $('mbScatter');
    sc.addEventListener('mousemove', function (e) {
      var h = e.target.closest('.hit');
      if (!h || !sc._pts) return hideTip();
      showTip(scatterTip(sc._pts[+h.getAttribute('data-i')]), e);
    });
    sc.addEventListener('mouseleave', hideTip);
    sc.addEventListener('click', function (e) { var h = e.target.closest('.hit'); if (h && sc._pts) { hideTip(); toggleSel(sc._pts[+h.getAttribute('data-i')].id); } });

    var rd = $('mbRadar');
    rd.addEventListener('mousemove', function (e) {
      var h = e.target.closest('.hit');
      if (!h || !rd._rows) return hideTip();
      var r = rd._rows[+h.getAttribute('data-r')], k = h.getAttribute('data-k');
      showTip('<b>' + esc(r.p.name) + '</b><br>' + esc(M[k].l) + '<br>' + fmtMetric(k, r.v[k]) + ' · percentil <b>' + NF[0].format(r.pc[k]) + '</b><br><span class="m">Mediana do grupo: ' + fmtMetric(k, calc.medians[k]) + '</span>', e);
    });
    rd.addEventListener('mouseleave', hideTip);

    var lastW = 0;
    if (window.ResizeObserver) new ResizeObserver(function () {
      var w = sc.clientWidth;
      if (!$('mbView').hidden && calc && Math.abs(w - lastW) > 8) { lastW = w; renderScatter(); }
    }).observe(sc);
  }

  // ---------- troca de seção ----------

  function setView(v) {
    var mb = v === 'mb';
    $('mbView').hidden = !mb;
    var lay = $('layout'); if (lay) lay.hidden = mb;
    var tp = $('togglePanel'); if (tp) tp.hidden = mb;
    Array.prototype.forEach.call(document.querySelectorAll('.vs-btn'), function (b) { b.setAttribute('aria-selected', String(b.getAttribute('data-view') === v)); });
    try { localStorage.setItem(LS_VIEW, v); } catch (e) { /* sem armazenamento */ }
    hideTip();
    if (mb) renderAll();
  }

  function init() {
    if (!$('mbView')) return;
    bind();
    Array.prototype.forEach.call(document.querySelectorAll('.vs-btn'), function (b) {
      b.addEventListener('click', function () { setView(b.getAttribute('data-view')); });
    });
    var v = 'pos';
    try { v = localStorage.getItem(LS_VIEW) || 'pos'; } catch (e) { /* padrão */ }
    if (/moneyball/i.test(location.hash)) v = 'mb';
    setView(v === 'mb' ? 'mb' : 'pos');
  }
  var api = {
    numTok: numTok, parseNum: parseNum, parsePct: parsePct, moneyPart: moneyPart, parseWage: parseWage, parseValue: parseValue,
    parseHeight: parseHeight, parseDate: parseDate, parseApps: parseApps, recordsFrom: recordsFrom, METRICS: M, PROFILES: PROFILES, SAMPLE: SAMPLE,
    // calcula o ranking para uma lista de jogadores, sem DOM nem armazenamento
    analyze: function (players, settings) {
      state = { players: players, files: [], currency: '€' };
      set = Object.assign({ profile: 'geral', source: '', minMins: 270, cost: 'wage', sel: null }, settings || {});
      compute();
      return calc;
    }
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
