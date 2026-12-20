/*
 * FM23 Positioning Viewer — motor de posicionamento (funções puras).
 * Modelo heurístico baseado em regras; NÃO é uma simulação do motor do FM.
 *
 * Coordenadas normalizadas 0–100: x 0 = lateral esquerda, y 0 = próprio gol.
 * Funciona como script clássico no navegador (window.FMEngine) e como módulo CommonJS no Node.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.FMEngine = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // sem a bola (pressão alta, bloco médio, bloco baixo) e com a bola (saída, progressão, ataque)
  var PHASES = ['pressao', 'defendendo', 'bloco_baixo', 'saindo', 'progressao', 'ataque'];
  var BAND_ORDER = ['GK', 'D', 'DM', 'M', 'AM', 'ST'];
  var LANE_ORDER = ['L', 'CL', 'C', 'CR', 'R'];
  var CENTRAL_LANES = ['CL', 'C', 'CR'];
  var DUTIES = {
    D: { label: 'Defender', en: 'Defend' },
    S: { label: 'Apoio', en: 'Support' },
    A: { label: 'Ataque', en: 'Attack' },
    Au: { label: 'Automático', en: 'Automatic' },
    St: { label: 'Stopper', en: 'Stopper' },
    Co: { label: 'Cobertura', en: 'Cover' }
  };

  // ---------- slots ----------

  function slotInfo(formations, slot) {
    var s = formations.slots[slot];
    if (!s) throw new Error('Slot desconhecido: ' + slot);
    var x;
    if (s.band === 'GK') x = 50;
    else if (s.band === 'ST') x = formations.stLaneX[s.lane];
    else x = formations.laneX[s.lane];
    var side = s.lane === 'L' || s.lane === 'CL' ? 'L' : s.lane === 'C' ? 'C' : 'R';
    return { slot: slot, band: s.band, lane: s.lane, x: x, y: formations.bandY[s.band], side: side };
  }

  function slotOrder(formations, slot) {
    var s = formations.slots[slot];
    return BAND_ORDER.indexOf(s.band) * 10 + LANE_ORDER.indexOf(s.lane);
  }

  /** Numeração 1..11: GK primeiro, depois por faixa (trás → frente) e corredor (esq → dir). */
  function numberPlayers(players, formations) {
    var sorted = players
      .map(function (p, i) { return { i: i, o: slotOrder(formations, p.slot) }; })
      .sort(function (a, b) { return a.o - b.o; });
    var nums = new Array(players.length);
    sorted.forEach(function (s, k) { nums[s.i] = k + 1; });
    return nums;
  }

  function rolesForSlot(roles, slot) {
    return Object.keys(roles).filter(function (k) {
      return (roles[k].slots || []).indexOf(slot) >= 0;
    });
  }

  function isCentreBack(formations, slot) {
    var s = formations.slots[slot];
    return s && s.band === 'D' && CENTRAL_LANES.indexOf(s.lane) >= 0;
  }

  // ---------- validação ----------

  function validate(players, data) {
    var formations = data.formations, roles = data.roles;
    var errors = [], warnings = [];
    if (!Array.isArray(players)) return { ok: false, errors: ['Lista de jogadores inválida.'], warnings: [] };
    if (players.length !== 11) errors.push('A tática precisa de exatamente 11 jogadores (tem ' + players.length + ').');

    var seen = {}, gk = 0, centralByBand = {}, cbCount = 0;
    players.forEach(function (p) {
      if (!p || !formations.slots[p.slot]) { errors.push('Slot desconhecido: ' + (p && p.slot)); return; }
      if (seen[p.slot]) errors.push('Slot repetido: ' + p.slot);
      seen[p.slot] = true;
      var s = formations.slots[p.slot];
      if (s.band === 'GK') gk++;
      if (CENTRAL_LANES.indexOf(s.lane) >= 0 && s.band !== 'GK') {
        centralByBand[s.band] = (centralByBand[s.band] || 0) + 1;
      }
      if (isCentreBack(formations, p.slot)) cbCount++;

      var role = roles[p.role];
      if (!role) { errors.push(p.slot + ': função desconhecida "' + p.role + '".'); return; }
      if ((role.slots || []).indexOf(p.slot) < 0) errors.push(p.slot + ': ' + role.label + ' não é válida neste slot.');
      if (!role.duties || !role.duties[p.duty]) errors.push(p.slot + ': tarefa "' + p.duty + '" inválida para ' + role.label + '.');
    });
    if (gk !== 1) errors.push('A tática precisa de exatamente 1 goleiro (tem ' + gk + ').');
    Object.keys(centralByBand).forEach(function (b) {
      if (centralByBand[b] > 3) errors.push('No máximo 3 jogadores centrais na faixa ' + b + '.');
    });
    players.forEach(function (p) {
      var role = roles[p.role];
      if (role && role.requiresBack3 && cbCount !== 3) {
        warnings.push(p.slot + ': ' + role.label + ' só faz sentido numa linha de 3 zagueiros.');
      }
      if (!formations.slots[p.slot]) return;
      var pis = (data.playerInstructions || {}).instructions || {};
      var info = slotInfo(formations, p.slot);
      if (p.traits && p.traits.length) {
        var tdefs = (data.playerTraits || {}).traits || {};
        var applied = resolvePlayerInstructions(p, info, pis, roles).applied;
        var t = resolveTraits(p, info, tdefs, applied.concat(lockedFor(roles, p)));
        t.unknown.forEach(function (k) { warnings.push(p.slot + ': característica desconhecida "' + k + '".'); });
        t.ignored.forEach(function (i) { warnings.push(p.slot + ': "' + tdefs[i.key].label + '" sem efeito — ' + i.reason + '.'); });
      }
      if (!p.instructions || !p.instructions.length) return;
      var r = resolvePlayerInstructions(p, info, pis, roles);
      r.unknown.forEach(function (k) { warnings.push(p.slot + ': instrução individual desconhecida "' + k + '".'); });
      r.ignored.forEach(function (i) { warnings.push(p.slot + ': "' + pis[i.key].label + '" ignorada — ' + i.reason + '.'); });
    });
    return { ok: errors.length === 0, errors: errors, warnings: warnings };
  }

  // ---------- instruções de equipe ----------

  function pick(def, idx) {
    if (idx == null || !def.options[idx]) idx = def.default;
    return def.options[idx];
  }

  function resolveInstructions(instructions, ti) {
    ti = ti || {};
    var flags = {};
    Object.keys(instructions.flags || {}).forEach(function (k) {
      flags[k] = ti.flags && k in ti.flags ? !!ti.flags[k] : !!instructions.flags[k].default;
    });
    return {
      mentalityDy: pick(instructions.mentality, ti.mentality).dy,
      defLineY: pick(instructions.defensiveLine, ti.defensiveLine).y,
      loeDy: pick(instructions.lineOfEngagement, ti.lineOfEngagement).dy,
      widthFactor: pick(instructions.widthInPossession, ti.widthInPossession).factor,
      defWidthFactor: instructions.defensiveWidth ? pick(instructions.defensiveWidth, ti.defensiveWidth).factor : null,
      crosses: instructions.crosses ? pick(instructions.crosses, ti.crosses).run || null : null,
      mentalityIdx: instructions.mentality.options[ti.mentality] ? ti.mentality : instructions.mentality.default,
      ballSide: ti.ballSide === 'L' || ti.ballSide === 'R' ? ti.ballSide : 'C',
      runs: {
        L: instructions.runsLeft ? pick(instructions.runsLeft, ti.runsLeft).run || null : null,
        R: instructions.runsRight ? pick(instructions.runsRight, ti.runsRight).run || null : null
      },
      flags: flags
    };
  }

  /** Bola no lado `side` ('L' | 'C' | 'R') na fase: posição da bola e parâmetros de deslocamento. */
  function ballSideCfg(formations, phase, side) {
    var cfg = formations.ballSide, ph = formations.phases[phase];
    var base = (ph && ph.ball) || null;
    if (!cfg || !side || side === 'C' || !cfg.x || cfg.x[side] == null) return { ball: base, active: false };
    var g = isWithBall(formations, phase) ? 'com' : 'sem';
    return {
      active: true, bx: cfg.x[side],
      k: (cfg.shift || {})[g] || 0, tuck: (cfg.farTuck || {})[g] || 0, gk: cfg.gk == null ? 1 : cfg.gk,
      ball: base ? { x: cfg.x[side], y: base.y } : null
    };
  }

  /** Desliza o time para o lado da bola; sem a bola, quem está no lado oposto também fecha para o meio. */
  function applyBallSide(list, bs) {
    if (!bs.active) return;
    var dir = bs.bx - 50;
    list.forEach(function (p) {
      var d = bs.k * dir * (p.band === 'GK' ? bs.gk : 1);
      if (p.band !== 'GK' && bs.tuck && (p.x - 50) * dir < 0) d += (50 - p.x) * bs.tuck;
      p.x += d;
      p.latShift = (p.latShift || 0) + d;
      p.ballShift = d;
    });
  }

  /**
   * Overlap/underlap (instrução de equipe, por lado): o defensor mais recuado do corredor daquele lado
   * (lateral ou ala) sobe e vai por fora (overlap) ou por dentro (underlap). Só nas fases-base com bola;
   * a Progressão herda pela mistura.
   */
  function applyFlankRuns(list, phase, ti, instructions, roles) {
    var cfg = instructions.flankRuns;
    if (!cfg || !ti.runs) return;
    ['L', 'R'].forEach(function (side) {
      var run = ti.runs[side], def = run && cfg[run], eff = def && def[phase];
      if (!eff) return;
      var cands = list.filter(function (p) {
        return p.side === side && (p.lane === 'L' || p.lane === 'R') && (p.band === 'D' || p.band === 'DM') &&
          (cfg.exclude || []).indexOf(p.role) < 0;
      }).sort(function (a, b) { return BAND_ORDER.indexOf(a.band) - BAND_ORDER.indexOf(b.band); });
      var p = cands[0];
      if (!p) return;
      p.run = run;
      if (eff.dy) p.dy += eff.dy;
      var mirror = side === 'R', lx = mirror ? 100 - p.bx : p.bx;
      if (eff.outsideTo != null && lx > eff.outsideTo) { lx = eff.outsideTo; p.inside = 0; }
      if (eff.insideTo != null && lx < eff.insideTo) lx = eff.insideTo;
      p.bx = mirror ? 100 - lx : lx;
    });
  }

  // ---------- regras de função ----------

  /**
   * Tarefa efetiva para buscar regras: "Automático" segue a mentalidade
   * (engine.autoDutyByMentality), a menos que a própria tarefa Au tenha regra para a fase.
   */
  function effectiveDuty(roles, p, phase, ti, eng) {
    var role = roles[p.role];
    if (!role || p.duty !== 'Au') return p.duty;
    var own = role.duties.Au && role.duties.Au[phase];
    var map = eng && eng.autoDutyByMentality;
    if ((own && Object.keys(own).length) || !map) return 'Au';
    var d = map[ti.mentalityIdx];
    return role.duties[d] ? d : 'Au';
  }

  /**
   * Função que precisa de um slot livre ao lado para ter o comportamento próprio (ex.: no FM23 o
   * Ala Invertido só fecha para dentro com o slot de volante do seu lado livre). Sem ele, usa as
   * regras de fallbackRole na mesma tarefa. `needsOccupiedSlot` é o inverso: exige ao menos um dos
   * slots ocupado (o Ala Invertido precisa de um ponta/meia aberto à frente, Book of Roles).
   * Devolve a chave da função cujas regras valem.
   */
  function ruleRole(roles, p, occupied) {
    var role = roles[p.role];
    if (!role || !occupied) return p.role;
    var free = role.needsFreeSlot, taken = role.needsOccupiedSlot, fb = null, why = null;
    if (free && (free[p.side] || []).some(function (s) { return occupied[s]; })) {
      fb = free.fallbackRole; why = 'dm_slot';
    } else if (taken && taken[p.side] && !taken[p.side].some(function (s) { return occupied[s]; })) {
      fb = taken.fallbackRole; why = 'no_wide_ahead';
    }
    if (!fb) return p.role;
    p.fallback = fb;
    p.fallbackWhy = why;
    return roles[fb] ? fb : p.role;
  }

  function getRule(roles, p, phase, flags, duty, occupied) {
    var role = roles[ruleRole(roles, p, occupied)];
    var dutyRules = role && role.duties && (role.duties[duty || p.duty] || role.duties[p.duty]);
    var rule = dutyRules && dutyRules[phase];
    return resolveRule(rule, p, flags, occupied);
  }

  /**
   * Resolve as variações de uma regra para o jogador:
   *  - if (flag) / onlyBands: se não valem, usa `else` (outra regra) ou nenhuma;
   *  - byBand: a parte da faixa sobrescreve a base (ex.: DLP no volante x no meio-campo);
   *  - byLane: { wide, central } — a parte do corredor (aberto L/R ou central) sobrescreve a base;
   *  - withSlots: { slots, bands?, add } — se algum dos slots estiver ocupado na formação (e o jogador estiver
   *    numa das faixas), `add` sobrescreve (ex.: Mezzala mais alta na saída quando há volante atrás, FM23);
   *  - ifSideEmpty: { L: [...], R: [...], bands?, add } — se nenhum dos slots do lado do jogador estiver ocupado
   *    (e ele estiver numa das faixas), `add` sobrescreve (ex.: CJA (S) da meia abre só com o corredor vazio).
   */
  function resolveRule(rule, p, flags, occupied) {
    if (!rule) return null;
    var applies = (!rule.if || flags[rule.if]) && (!rule.onlyBands || rule.onlyBands.indexOf(p.band) >= 0);
    if (!applies) return rule.else ? resolveRule(rule.else, p, flags, occupied) : null;
    if (!rule.byBand && !rule.byLane && !rule.else && !rule.withSlots && !rule.ifSideEmpty) return rule;
    var merged = {};
    Object.keys(rule).forEach(function (k) { if (['byBand', 'byLane', 'else', 'withSlots', 'ifSideEmpty'].indexOf(k) < 0) merged[k] = rule[k]; });
    var ws = rule.withSlots;
    var wsOn = ws && occupied && (ws.slots || []).some(function (s) { return occupied[s]; }) && (!ws.bands || ws.bands.indexOf(p.band) >= 0);
    var se = rule.ifSideEmpty;
    var seOn = se && occupied && (p.side === 'L' || p.side === 'R') && (!se.bands || se.bands.indexOf(p.band) >= 0) &&
      !(se[p.side] || []).some(function (s) { return occupied[s]; });
    [rule.byBand && rule.byBand[p.band],
     rule.byLane && rule.byLane[p.lane === 'L' || p.lane === 'R' ? 'wide' : 'central'],
     wsOn ? ws.add : null,
     seOn ? se.add : null].forEach(function (extra) {
      Object.keys(extra || {}).forEach(function (k) { merged[k] = extra[k]; });
    });
    return merged;
  }

  // ---------- instruções individuais (PIs) ----------

  var BAND_NAMES = { GK: 'goleiro', D: 'defesa', DM: 'meio-defensivo', M: 'meio', AM: 'meia ofensivo', ST: 'ataque' };

  /** A instrução `def` está disponível para o jogador `p` no slot descrito por `info`? */
  /** Instruções que a função+tarefa já traz embutidas no jogo (campo "locked" da tarefa em roles.json). */
  function lockedFor(roles, p) {
    var role = roles && roles[p.role];
    var duty = role && role.duties && role.duties[p.duty];
    return (duty && duty.locked) || [];
  }

  function piAvailability(def, p, info, roles, key) {
    var locked = lockedFor(roles, p);
    if (key && locked.indexOf(key) >= 0) return { ok: false, locked: true, reason: 'já embutida na função' };
    var clash = (def.excludes || []).filter(function (k) { return locked.indexOf(k) >= 0; })[0];
    if (clash) return { ok: false, reason: 'conflita com uma instrução embutida na função' };
    if (def.notBands && def.notBands.indexOf(info.band) >= 0) return { ok: false, reason: 'não disponível para ' + BAND_NAMES[info.band] };
    if (def.bands && def.bands.indexOf(info.band) < 0) return { ok: false, reason: 'só para ' + def.bands.map(function (b) { return BAND_NAMES[b]; }).join('/') };
    if (def.lanes && def.lanes.indexOf(info.lane) < 0) return { ok: false, reason: 'não disponível neste corredor' };
    if (def.sides && def.sides.indexOf(info.side) < 0) return { ok: false, reason: 'só para jogadores com lado definido (não central)' };
    if (def.excludeRoles && def.excludeRoles.indexOf(p.role) >= 0) return { ok: false, reason: 'já embutida na função' };
    return { ok: true };
  }

  /** Separa as PIs do jogador em aplicadas, ignoradas (indisponíveis/conflitantes) e desconhecidas. */
  function resolvePlayerInstructions(p, info, pis, roles) {
    var applied = [], ignored = [], unknown = [];
    (p.instructions || []).forEach(function (k) {
      var def = pis[k];
      if (!def) { unknown.push(k); return; }
      var av = piAvailability(def, p, info, roles, k);
      if (!av.ok) { ignored.push({ key: k, reason: av.reason }); return; }
      var clash = applied.filter(function (a) {
        return (def.excludes || []).indexOf(a) >= 0 || (pis[a].excludes || []).indexOf(k) >= 0;
      })[0];
      if (clash) { ignored.push({ key: k, reason: 'conflita com "' + pis[clash].label + '"' }); return; }
      applied.push(k);
    });
    return { applied: applied, ignored: ignored, unknown: unknown };
  }

  // ---------- características do jogador (Player Traits) ----------

  /**
   * Características ativas: disponíveis no slot, sem conflito entre si e não anuladas por
   * uma instrução individual/embutida listada em overriddenBy (o manual: "can be overridden by Player Instructions").
   */
  function resolveTraits(p, info, defs, activePIs) {
    var applied = [], ignored = [], unknown = [];
    (p.traits || []).forEach(function (k) {
      var def = defs[k];
      if (!def) { unknown.push(k); return; }
      var av = piAvailability(def, p, info);
      if (!av.ok) { ignored.push({ key: k, reason: av.reason }); return; }
      var over = (def.overriddenBy || []).filter(function (x) { return activePIs.indexOf(x) >= 0; })[0];
      if (over) { ignored.push({ key: k, reason: 'uma instrução (individual ou embutida na função) prevalece', overriddenBy: over }); return; }
      var clash = applied.filter(function (a) {
        return (def.excludes || []).indexOf(a) >= 0 || (defs[a].excludes || []).indexOf(k) >= 0;
      })[0];
      if (clash) { ignored.push({ key: k, reason: 'conflita com "' + defs[clash].label + '"' }); return; }
      applied.push(k);
    });
    return { applied: applied, ignored: ignored, unknown: unknown };
  }

  // ---------- efeitos especiais ----------

  function centreBacks(list) {
    return list.filter(function (p) { return p.isCB; }).sort(function (a, b) { return a.baseX - b.baseX; });
  }

  var EFFECTS = {
    /** DCs abrem para x 25/75 e y 13 (Half-Back e, opcionalmente, DLP-D). */
    split_cbs_wide: function (list) {
      var dcs = centreBacks(list);
      if (!dcs.length) return;
      dcs.forEach(function (d) { d.by = 13; });
      if (dcs.length >= 2) {
        dcs[0].bx = 25;
        dcs[dcs.length - 1].bx = 75;
      }
    },
    /** Com um Ala Invertido de um lado, o DC daquele lado abre +5 em x na saída de bola. */
    fullback_hold: function (list, phase, source) {
      if (phase !== 'saindo' || source.side === 'C') return;
      var dcs = centreBacks(list);
      if (!dcs.length) return;
      var target = source.side === 'L' ? dcs[0] : dcs[dcs.length - 1];
      if (target.side !== source.side) return;
      target.bx += source.side === 'L' ? -5 : 5;
    },
    /**
     * Half Back com Alas (ou Alas Completos) em Apoio/Ataque: no ataque sobe até o terço adversário
     * (Book of Roles: "when using support or attacking wingbacks the HB can push into the opponents third").
     */
    hb_push_with_wingbacks: function (list, phase, source) {
      if (phase !== 'ataque') return;
      var wingBacks = list.some(function (p) {
        return (p.role === 'wing_back' || p.role === 'complete_wing_back') && (p.effDuty === 'S' || p.effDuty === 'A');
      });
      if (wingBacks) source.by = 64;
    },
    /** Lateral Invertido entra na linha dos zagueiros: os DCs deslizam para o lado oposto, formando uma linha de 3. */
    ifb_back_three: function (list, phase, source) {
      if (source.side === 'C') return;
      var shift = source.side === 'L' ? 10 : -10;
      centreBacks(list).forEach(function (d) { d.bx += shift; });
    }
  };

  function registerEffect(name, fn) { EFFECTS[name] = fn; }

  // ---------- colisão / clamp ----------

  /**
   * Afasta pares a menos de minDist. `aspect` = [ax, ay] mede a distância num espaço escalado
   * (ex.: [0.68, 1.05] = metros num campo 68×105); [1, 1] = unidades normalizadas puras.
   */
  function resolveCollisions(pts, minDist, iterations, aspect) {
    minDist = minDist == null ? 6 : minDist;
    iterations = iterations == null ? 5 : iterations;
    var ax = aspect ? aspect[0] : 1, ay = aspect ? aspect[1] : 1;
    for (var it = 0; it < iterations; it++) {
      var moved = false;
      for (var i = 0; i < pts.length; i++) {
        for (var j = i + 1; j < pts.length; j++) {
          var a = pts[i], b = pts[j];
          var vx = (b.x - a.x) * ax, vy = (b.y - a.y) * ay;
          var d = Math.sqrt(vx * vx + vy * vy);
          if (d >= minDist) continue;
          var ux, uy;
          if (d < 1e-6) { ux = (i + j) % 2 ? 1 : -1; uy = 0; } // vetor determinístico p/ pontos coincidentes
          else { ux = vx / d; uy = vy / d; }
          var push = (minDist - d) / 2;
          a.x -= ux * push / ax; a.y -= uy * push / ay;
          b.x += ux * push / ax; b.y += uy * push / ay;
          moved = true;
        }
      }
      if (!moved) break;
    }
    return pts;
  }

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  /** Zona de liberdade (elipse rx × ry, unidades normalizadas) em volta da posição média. */
  function addZone(p, rx, ry) {
    if (!p.zone) p.zone = { rx: 0, ry: 0 };
    p.zone.rx = Math.max(p.zone.rx, rx);
    p.zone.ry = Math.max(p.zone.ry, ry);
  }

  /**
   * Faixa de ocupação da função (Book of Roles): o corredor/bolsão em que Mezzala, Carrilero,
   * Raumdeuter, Falso 9 e Trequartista trabalham. Distinta da elipse de deambular (`zone`).
   * `occupy.lane`: half | flank | pocket | drop | holes. x escrito para a esquerda e espelhado.
   */
  function occupyLaneX(lane, side, bounds) {
    var b = bounds || [20.35, 36.53, 63.47, 79.65];
    if (lane === 'half') {
      if (side === 'L') return [b[0], b[1]];
      if (side === 'R') return [b[2], b[3]];
      return [b[1], b[2]];
    }
    if (lane === 'flank') {
      if (side === 'L') return [14, b[1] + 2];
      if (side === 'R') return [100 - (b[1] + 2), 86];
      return [b[0], b[3]];
    }
    if (lane === 'pocket') {
      if (side === 'L') return [6, b[1]];
      if (side === 'R') return [b[2], 94];
      return [b[0], b[3]];
    }
    if (lane === 'drop') return [32, 68];
    if (lane === 'holes') {
      if (side === 'L') return [22, 50];
      if (side === 'R') return [50, 78];
      return [28, 72];
    }
    return null;
  }

  function dutyOccupy(roles, p) {
    var key = p.fallback || p.role;
    var role = roles[key] || roles[p.role];
    var duty = role && role.duties && (role.duties[p.effDuty] || role.duties[p.duty]);
    return duty && duty.occupy ? duty.occupy : null;
  }

  function attachOccupy(list, data) {
    var roles = data.roles, bounds = data.formations && data.formations.corridors && data.formations.corridors.bounds;
    list.forEach(function (p) {
      p.occupy = null;
      var def = dutyOccupy(roles, p);
      if (!def || !def.lane) return;
      var xs = occupyLaneX(def.lane, p.side, bounds);
      if (!xs) return;
      var back = def.back == null ? (def.lane === 'drop' ? 16 : 8) : def.back;
      var fwd = def.fwd == null ? (def.lane === 'drop' ? 6 : 8) : def.fwd;
      p.occupy = {
        lane: def.lane,
        label: def.label || def.lane,
        x0: Math.round(clamp(xs[0], 2, 98) * 10) / 10,
        x1: Math.round(clamp(xs[1], 2, 98) * 10) / 10,
        y0: Math.round(clamp(p.y - back, 8, 96) * 10) / 10,
        y1: Math.round(clamp(p.y + fwd, 8, 98) * 10) / 10
      };
    });
  }

  /**
   * Ajustes ligados ao lado da bola, depois do deslize coletivo:
   *  - Construtor Recuado (S) acompanha um pouco mais o lado da bola;
   *  - Ala (A) no lado oposto, no ataque, segura a altura em vez de colar na linha de fundo.
   */
  function applyBallSideRoles(list, bs, phase, withBall) {
    if (!bs.active) return;
    var toward = bs.bx < 50 ? -1 : 1;
    list.forEach(function (p) {
      if (withBall && p.role === 'deep_lying_playmaker' && (p.effDuty || p.duty) === 'S') {
        p.x += toward * 6;
        p.latShift = (p.latShift || 0) + toward * 6;
      }
      if (phase === 'ataque' && p.role === 'wing_back' && (p.effDuty || p.duty) === 'A') {
        var opposite = (bs.bx < 50 && p.side === 'R') || (bs.bx > 50 && p.side === 'L');
        if (opposite) p.y -= 8;
      }
    });
  }

  // ---------- pipeline ----------

  /**
   * Calcula as posições de uma fase.
   * Ordem efetiva: base(slot) → fase da equipe → override/delta da função → efeitos
   *                → instruções de equipe (aplicadas como deslocamento sobre o resultado)
   *                → deltas da função → colisão → clamp.
   * As instruções vêm depois do override para que mentalidade/linha/largura
   * continuem valendo para jogadores com posição absoluta na regra.
   */
  function isWithBall(formations, phase) {
    var ph = formations.phases[phase];
    return ph && ph.withBall != null ? !!ph.withBall : phase !== 'defendendo';
  }

  /**
   * Fase derivada de outra(s) (data.formations.phases[fase].derive):
   *  - blend: mistura posição a posição duas fases já calculadas (ex.: progressão = entre saída e ataque);
   *  - from: desloca uma fase por faixa, ancora a linha D, estreita e soma o efeito de pressão.
   * Regras de função com a chave desta fase entram como deslocamento extra (dx espelhado, dy).
   */
  /**
   * Estrutura de pressão (FMScout, "How to press in FM": um 4-2-3-1 tende a pressionar em 4-4-2):
   * com um centroavante só e um meia central, o meia sobe ao lado dele; os meias abertos recuam
   * para a linha do meio-campo.
   */
  function applyPressShape(list, cfg) {
    if (cfg.backFourOnly) {
      var defs = list.filter(function (p) { return p.band === 'D'; });
      if (defs.length !== 4) return;
    }
    var st = list.filter(function (p) { return p.band === 'ST'; });
    var amc = list.filter(function (p) { return p.band === 'AM' && p.side === 'C' || p.band === 'AM' && (p.lane === 'CL' || p.lane === 'CR'); });
    if (st.length !== 1 || amc.length !== 1) return;
    var s = st[0], a = amc[0];
    a.y = s.y - (cfg.partnerGap || 4);
    a.x = s.x + (s.x <= 50 ? 1 : -1) * (cfg.partnerX || 10);
    var mids = list.filter(function (p) { return p.band === 'DM' || p.band === 'M'; });
    var lineY = mids.length ? mids.reduce(function (t, p) { return t + p.y; }, 0) / mids.length : null;
    list.forEach(function (p) {
      if (p.band === 'AM' && (p.lane === 'L' || p.lane === 'R')) p.y = lineY != null ? lineY + (cfg.wideAboveMid || 4) : p.y - 8;
    });
  }

  /**
   * Sem a bola, impede buraco grande entre linhas: se uma faixa fica mais de maxGap à frente da anterior,
   * ela e quem está à frente recuam juntos, mantendo a ordem.
   */
  function connectDefensiveLines(list, maxGap) {
    if (maxGap == null) return;
    var order = ['D', 'DM', 'M', 'AM', 'ST'];
    var prevTop = null;
    order.forEach(function (band) {
      var ps = list.filter(function (p) { return p.band === band; });
      if (!ps.length) return;
      var lo = Math.min.apply(null, ps.map(function (p) { return p.y; }));
      var allow = band === 'ST' ? maxGap + 6 : maxGap;
      if (prevTop != null && lo - prevTop > allow) {
        var drop = lo - prevTop - allow;
        list.forEach(function (p) {
          if (p.band !== 'GK' && p.y >= lo - 0.05) p.y -= drop;
        });
        ps = list.filter(function (p) { return p.band === band; });
      }
      prevTop = Math.max.apply(null, ps.map(function (p) { return p.y; }));
    });
  }

  /** Na pressão alta, segura a linha de frente para o bloco não partir e o ataque não colar no gol adversário. */
  function capPressFront(list, cap) {
    if (cap == null) return;
    var front = list.filter(function (p) { return p.band === 'ST' || p.band === 'AM'; });
    if (!front.length) return;
    var top = Math.max.apply(null, front.map(function (p) { return p.y; }));
    if (top <= cap) return;
    // comprime só o excesso, para funções diferentes não caírem na mesma altura
    var floor = cap - 8;
    front.forEach(function (p) {
      if (p.y <= floor) return;
      p.y = floor + (p.y - floor) * (cap - floor) / (top - floor);
    });
  }

  /**
   * Forma sem a bola: alas na faixa de volante (WBL/WBR) encaixam na última linha (wideDmLine = quanto
   * à frente dela; linha de 5) e os demais jogadores de linha ficam pelo menos minGap à frente da defesa
   * (quem pressiona menos não "entra" na zaga).
   */
  function applyDefShape(list, cfg) {
    if (!cfg || (cfg.wideDmLine == null && cfg.minGap == null)) return;
    var ds = list.filter(function (p) { return p.band === 'D'; });
    if (!ds.length) return;
    var line = Math.min.apply(null, ds.map(function (p) { return p.y; }));
    list.forEach(function (p) {
      if (p.band === 'GK' || p.band === 'D') return;
      var before = p.y;
      if (p.band === 'DM' && (p.lane === 'L' || p.lane === 'R') && cfg.wideDmLine != null) p.y = line + cfg.wideDmLine;
      else if (cfg.minGap != null && p.y < line + cfg.minGap) p.y = line + cfg.minGap;
      // mantém a inversa do modo editar consistente
      if (p.y !== before && p.dy != null) p.dy += p.y - before;
    });
  }

  /**
   * Cruzamentos (instrução de equipe do FM23, perto do próprio gol): "impedir na origem" põe os defensores
   * dos corredores (laterais/alas) mais abertos, saindo no homem que cruza; "defender o cruzamento" fecha a
   * linha por dentro. Vale nas fases listadas em crosses.phases.
   */
  function applyCrosses(list, phase, ti, instructions) {
    var cfg = instructions.crosses;
    if (!cfg || !ti.crosses || (cfg.phases || []).indexOf(phase) < 0) return;
    var eff = (cfg.effects || {})[ti.crosses];
    if (!eff) return;
    list.forEach(function (p) {
      var back = p.band === 'D' || (p.band === 'DM' && (p.lane === 'L' || p.lane === 'R'));
      if (!back || p.side === 'C') return;
      var toCentre = p.side === 'L' ? 1 : -1;
      if (eff.wideOut && (p.lane === 'L' || p.lane === 'R')) p.x -= toCentre * eff.wideOut;
      if (eff.allIn) p.x += toCentre * eff.allIn;
    });
  }

  function computeDerived(players, phase, data, tiState) {
    var formations = data.formations, roles = data.roles;
    var ph = formations.phases[phase], d = ph.derive;
    var eng = data.instructions.engine || {};
    var ti = resolveInstructions(data.instructions, tiState);
    var list;
    if (d.blend) {
      var A = computePhase(players, d.blend[0], data, tiState).players;
      var B = computePhase(players, d.blend[1], data, tiState).players;
      var t = d.t == null ? 0.5 : d.t;
      list = B.map(function (pb, i) {
        var pa = A[i], p = Object.assign({}, pb);
        p.x = pa.x + (pb.x - pa.x) * t;
        p.y = pa.y + (pb.y - pa.y) * t;
        p.zone = pb.zone || pa.zone;
        p.occupy = pb.occupy || pa.occupy;
        p.offside = false;
        return p;
      });
    } else {
      list = computePhase(players, d.from, data, tiState).players.map(function (p) { return Object.assign({}, p, { offside: false }); });
      // o bloco se move junto: a última linha vai para lineY (absoluto) ou sobe lineShift; as distâncias
      // até ela são mantidas (compress = 1) ou encurtadas (compress < 1, ex.: bloco baixo com linhas próximas)
      var defs = list.filter(function (p) { return p.band === 'D'; });
      if (!defs.length) defs = list.filter(function (p) { return p.band !== 'GK'; });
      var lineOld = Math.min.apply(null, defs.map(function (p) { return p.y; }));
      var anchor = d.lineY != null ? d.lineY - lineOld : d.lineShift || 0;
      var comp = d.compress == null ? 1 : d.compress;
      list.forEach(function (p) {
        if (p.band === 'GK') { p.y += (d.shiftByBand && d.shiftByBand.GK) || 0; return; }
        p.y = lineOld + anchor + (p.y - lineOld) * comp + ((d.shiftByBand && d.shiftByBand[p.band]) || 0);
        if (d.widthScale) p.x = 50 + (p.x - 50) * d.widthScale;
      });
      if (d.pressShape) applyPressShape(list, d.pressShape);
      applyDefShape(list, d);
      if (d.capFrontY != null) capPressFront(list, d.capFrontY);
      if (phase === 'pressao') {
        var sts = list.filter(function (p) { return p.band === 'ST'; });
        var amc = list.filter(function (p) { return p.band === 'AM' && (p.side === 'C' || p.lane === 'CL' || p.lane === 'CR'); });
        var backFour = list.filter(function (p) { return p.band === 'D'; }).length === 4;
        if (!backFour && sts.length === 1 && amc.length === 1 && sts[0].y - amc[0].y < 8) {
          amc[0].y = sts[0].y - 8;
          if (Math.abs(amc[0].x - sts[0].x) < 4) amc[0].x += amc[0].x <= 50 ? 6 : -6;
        }
      }
      connectDefensiveLines(list, d.maxLineGap);
      // urgência de pressão depois do teto, para "pressionar mais/menos" continuar visível
      if (d.press) {
        list.forEach(function (p) {
          if (p.band === 'D' || p.band === 'GK') return;
          var keys = (p.instructions || []).concat(p.locked || []);
          if (keys.indexOf('close_down_more') >= 0) p.y += d.press.more || 0;
          if (keys.indexOf('close_down_less') >= 0) p.y += d.press.less || 0;
        });
        applyDefShape(list, d);
      }
      applyCrosses(list, phase, ti, data.instructions);
    }
    var occD = {};
    players.forEach(function (p) { occD[p.slot] = true; });
    list.forEach(function (p) {
      p.derivedDx = 0; p.derivedDy = 0;
      var rule = getRule(roles, p, phase, ti.flags, p.effDuty, occD);
      if (!rule) return;
      p.rule = rule;
      if (rule.dx && p.side !== 'C') { p.derivedDx = rule.dx; p.x += p.side === 'R' ? -rule.dx : rule.dx; }
      if (rule.dy) { p.derivedDy = rule.dy; p.y += rule.dy; }
    });
    resolveCollisions(list, eng.collisionMinDist, eng.collisionIterations, eng.collisionAspect);
    var lo = (eng.clamp || [2, 98])[0], hi = (eng.clamp || [2, 98])[1], minOut = eng.outfieldMinY == null ? 8 : eng.outfieldMinY;
    list.forEach(function (p) {
      p.x = Math.round(clamp(p.x, lo, hi) * 10) / 10;
      p.y = Math.round(clamp(p.y, p.band === 'GK' ? lo : minOut, hi) * 10) / 10;
    });
    attachOccupy(list, data);
    return { phase: phase, players: list, ball: ballSideCfg(formations, phase, ti.ballSide).ball, warnings: [], derived: true };
  }

  function computePhase(players, phase, data, tiState) {
    var formations = data.formations, roles = data.roles, instructions = data.instructions;
    var ph = formations.phases[phase];
    if (!ph) throw new Error('Fase desconhecida: ' + phase);
    if (ph.derive) return computeDerived(players, phase, data, tiState);
    var eng = instructions.engine || {};
    var ti = resolveInstructions(instructions, tiState);
    var withBall = isWithBall(formations, phase);
    var nums = numberPlayers(players, formations);
    var pis = (data.playerInstructions || {}).instructions || {};
    var tdefs = (data.playerTraits || {}).traits || {};
    var defaultLineY = formations.phases.defendendo.y.D;
    var defLineWithBall = eng.defLineWithBallFactor == null ? 1 : eng.defLineWithBallFactor;

    // 1. posição base + transformação de fase
    var list = players.map(function (p, i) {
      var info = slotInfo(formations, p.slot);
      return {
        index: i, num: nums[i], slot: p.slot, role: p.role, duty: p.duty,
        band: info.band, lane: info.lane, side: info.side,
        baseX: info.x, baseY: info.y,
        isCB: isCentreBack(formations, p.slot),
        bx: 50 + (info.x - 50) * (withBall || ti.defWidthFactor == null ? ph.width : ti.defWidthFactor),
        by: ph.y[info.band],
        dx: 0, dy: 0, inside: 0, outside: 0, latShift: 0, rule: null,
        instructions: resolvePlayerInstructions(p, info, pis, roles).applied,
        locked: lockedFor(roles, p).slice(),
        traits: [],
        zone: null, occupy: null, touch: null, effDuty: p.duty
      };
    });

    if (ph.cbSplit) {
      var dcs = centreBacks(list), xs = ph.cbSplit[String(dcs.length)];
      if (xs) dcs.forEach(function (d, k) { d.bx = xs[k]; });
    }

    // 2. regras de função + tarefa (x escrito para o lado esquerdo, espelhado à direita)
    var pending = [];
    var occupied = {};
    players.forEach(function (p) { occupied[p.slot] = true; });
    list.forEach(function (p) {
      p.effDuty = effectiveDuty(roles, p, phase, ti, eng);
      var rule = getRule(roles, p, phase, ti.flags, p.effDuty, occupied);
      if (!rule) return;
      p.rule = rule;
      var mirror = p.side === 'R';
      if (rule.x != null && p.side !== 'C') p.bx = mirror ? 100 - rule.x : rule.x;
      if (rule.y != null) p.by = rule.y;
      if (rule.dx && p.side !== 'C') p.dx = mirror ? -rule.dx : rule.dx;
      if (rule.dy) p.dy = rule.dy;
      if (rule.inside && p.side !== 'C') p.inside = rule.inside === true ? (eng.insideDefault || 8) : rule.inside;
      if (rule.outside && p.side !== 'C') p.outside = rule.outside;
      if (rule.roam) addZone(p, rule.roam, rule.roam);
      if (rule.lateral) addZone(p, rule.lateral, rule.lateralY || 3);
      (rule.effects || []).forEach(function (e) { pending.push({ name: e, source: p }); });
    });

    // 2b. instruções individuais: somam deltas por fase (dx espelhado; inside/outside relativos ao centro).
    //     As embutidas na função só contribuem com zonas (deambular/corredores): o deslocamento delas
    //     já está nas regras da função em roles.json.
    //     Características do jogador (traits) entram do mesmo jeito, depois das instruções.
    list.forEach(function (p) {
      var wideLane = p.lane === 'L' || p.lane === 'R';
      var src = players[p.index];
      p.traits = resolveTraits(src, slotInfo(formations, p.slot), tdefs, p.instructions.concat(p.locked)).applied;
      var noChannels = p.traits.some(function (k) { return tdefs[k].suppressChannels; });
      var moves = p.instructions.map(function (k) { return pis[k]; }).concat(p.traits.map(function (k) { return tdefs[k]; }));
      moves.forEach(function (def) {
        var eff = def.phases && def.phases[phase];
        if (!eff) return;
        if (eff.dx && p.side !== 'C') p.dx += p.side === 'R' ? -eff.dx : eff.dx;
        if (eff.dy) p.dy += eff.dy;
        if (eff.inside && p.side !== 'C') p.inside += eff.inside;
        if (eff.touchline != null && wideLane) p.touch = eff.touchline;
        else if (eff.wideInside && wideLane) { if (!noChannels) p.inside += eff.wideInside; }
        else if (eff.outside && p.side !== 'C' && !(noChannels && eff.centerSpread)) p.outside += eff.outside;
      });
      p.locked.map(function (k) { return pis[k]; }).concat(moves).forEach(function (def) {
        var eff = def && def.phases && def.phases[phase];
        if (!eff) return;
        if (eff.roam) addZone(p, eff.roam, eff.roam);
        if (eff.centerSpread && p.side === 'C' && !noChannels) addZone(p, eff.centerSpread, eff.centerSpreadY || 4);
      });
    });

    // 2c. overlap/underlap (instrução de equipe por lado)
    if (withBall) applyFlankRuns(list, phase, ti, instructions, roles);

    // 3. efeitos sobre outros jogadores
    var warnings = [];
    pending.forEach(function (e) {
      var fn = EFFECTS[e.name];
      if (fn) fn(list, phase, e.source);
      else warnings.push('Efeito desconhecido: ' + e.name);
    });

    // 4. instruções de equipe + deltas da função
    list.forEach(function (p) {
      p.tiW = withBall ? ti.widthFactor : 1;
      if (p.band === 'GK') p.tiDy = 0;
      else if (withBall) {
        // a linha defensiva também define a altura dos defensores com a bola (manual do FM23)
        // a linha defensiva com a bola move o bloco de trás central: zagueiros e volantes (que a acompanham
        // para não ficarem colados nos zagueiros). Laterais e alas (corredores L/R) sobem pela função e pela
        // mentalidade, não pela altura da linha.
        var rearCentral = (p.band === 'D' || p.band === 'DM') && p.lane !== 'L' && p.lane !== 'R';
        p.tiDy = ti.mentalityDy + (rearCentral ? (ti.defLineY - defaultLineY) * defLineWithBall : 0);
      }
      else {
        // linha de pressão: AM/ST sobem inteiro; meio e volantes acompanham em parte, para o bloco não partir
        var loeShare = p.band === 'AM' || p.band === 'ST' ? 1 : p.band === 'M' ? 0.5 : p.band === 'DM' ? 0.25 : 0;
        p.tiDy = (ti.defLineY - ph.y.D) + ti.loeDy * loeShare;
      }

      var x = 50 + (p.bx - 50) * p.tiW + p.dx;
      var y = p.by + p.tiDy + p.dy;
      if (p.side !== 'C' && (p.inside || p.outside)) {
        var toCentre = p.side === 'L' ? 1 : -1;
        var shift = -p.outside * toCentre;
        var after = x + shift;
        // "para dentro" nunca cruza o meio do campo
        var room = Math.max(0, toCentre * (50 - after));
        shift += toCentre * Math.min(p.inside, room);
        x += shift;
        p.latShift = shift;
      }
      if (p.touch != null) {
        // "Abrir mais" num jogador aberto: colado na linha lateral
        var tx = p.side === 'R' ? 100 - p.touch : p.touch;
        p.latShift += tx - x;
        x = tx;
      }
      p.x = x; p.y = y;
    });

    // 4a. forma sem a bola (alas na linha de 5, volantes à frente da zaga)
    if (!withBall) {
      applyDefShape(list, ph);
      connectDefensiveLines(list, ph.maxLineGap);
    }

    // 4b. bola de um lado: o time desliza para ela
    var bs = ballSideCfg(formations, phase, ti.ballSide);
    applyBallSide(list, bs);
    applyBallSideRoles(list, bs, phase, withBall);

    // 5. colisão e clamp
    resolveCollisions(list, eng.collisionMinDist, eng.collisionIterations, eng.collisionAspect);
    var lo = (eng.clamp || [2, 98])[0], hi = (eng.clamp || [2, 98])[1], minOut = eng.outfieldMinY == null ? 8 : eng.outfieldMinY;
    list.forEach(function (p) {
      p.x = Math.round(clamp(p.x, lo, hi) * 10) / 10;
      // jogador de linha nunca dentro da pequena área do próprio gol
      p.y = Math.round(clamp(p.y, p.band === 'GK' ? lo : minOut, hi) * 10) / 10;
    });
    attachOccupy(list, data);

    return { phase: phase, players: list, ball: bs.ball, warnings: warnings };
  }

  function computeAll(players, data, tiState) {
    var out = {};
    PHASES.forEach(function (ph) { out[ph] = computePhase(players, ph, data, tiState); });
    return out;
  }

  // ---------- adversário ----------

  function opponentStyle(data, id) {
    var styles = (data.opponent && data.opponent.styles) || [];
    return styles.filter(function (s) { return s.id === id; })[0] || styles[0] || null;
  }

  /**
   * Funções típicas de um estilo de jogo aplicadas a uma formação (data.opponent.styles[].roles):
   * por grupo de slots, a lista é usada em sequência (esquerda → direita). Funções inválidas para
   * o slot ficam como estavam na formação.
   */
  function styleRoles(players, data, styleId) {
    var style = opponentStyle(data, styleId), groups = (data.opponent && data.opponent.roleGroups) || {};
    var formations = data.formations, roles = data.roles;
    if (!style || !style.roles) return players.map(function (p) { return Object.assign({}, p); });
    var groupOf = {};
    Object.keys(groups).forEach(function (g) { groups[g].forEach(function (slot) { groupOf[slot] = g; }); });
    var used = {};
    return players.slice()
      .map(function (p, i) { return { p: p, i: i }; })
      .sort(function (a, b) { return slotOrder(formations, a.p.slot) - slotOrder(formations, b.p.slot); })
      .map(function (o) {
        var p = Object.assign({}, o.p), g = groupOf[p.slot], list = g && style.roles[g];
        if (list && list.length) {
          var k = used[g] || 0; used[g] = k + 1;
          var pick = list[k % list.length].split('-'), rk = pick[0], dk = pick[1];
          var r = roles[rk];
          if (r && r.slots.indexOf(p.slot) >= 0 && r.duties[dk]) { p.role = rk; p.duty = dk; }
        }
        delete p.instructions; delete p.traits;
        return { p: p, i: o.i };
      })
      .sort(function (a, b) { return a.i - b.i; })
      .map(function (o) { return o.p; });
  }

  /**
   * Impedimento: quem ataca não passa do último defensor de linha rival (ignora o goleiro),
   * e a regra só vale no campo adversário. Mexe só nos atacantes. Retorna quantos foram contidos.
   */
  /**
   * Impedimento: ninguém passa da linha do último defensor (nem da linha do meio, que limita quando a defesa
   * dele está no nosso campo). Em vez de prender cada um exatamente na linha (o que achata funções diferentes
   * numa linha reta), comprime quem passaria da linha e quem está na faixa logo abaixo dela (OFFSIDE_BAND)
   * nesse espaço, proporcionalmente: o mais avançado fica na linha e a ordem entre eles se mantém.
   */
  var OFFSIDE_BAND = 15;
  function applyOffside(attackers, defenders, attackingUp) {
    var outfield = defenders.filter(function (p) { return p.band !== 'GK'; });
    if (!outfield.length) return 0;
    var field = attackers.filter(function (p) { return p.band !== 'GK'; });
    if (!field.length) return 0;
    // trabalha sempre "para cima": no outro sentido, espelha y
    var up = function (y) { return attackingUp ? y : 100 - y; };
    var line = attackingUp ? Math.max(50, Math.max.apply(null, outfield.map(function (p) { return p.y; })))
      : 100 - Math.min(50, Math.min.apply(null, outfield.map(function (p) { return p.y; })));
    var top = Math.max.apply(null, field.map(function (p) { return up(p.y); }));
    if (top <= line) return 0;
    var floor = line - OFFSIDE_BAND, n = 0;
    field.forEach(function (p) {
      var y = up(p.y);
      if (y <= floor) return;
      var ny = floor + (y - floor) * (line - floor) / (top - floor);
      if (y > line) { p.offside = true; n++; }
      p.y = attackingUp ? ny : 100 - ny;
    });
    return n;
  }

  /**
   * Calcula o adversário em cada uma das nossas fases, com o mesmo motor:
   * formação/funções dele + instruções de equipe do estilo, na fase correspondente
   * (data.opponent.phaseMap), deslocado em y pelo estilo e espelhado (ataca para baixo).
   */
  function computeOpponentPhase(oppPlayers, ourPhase, data, styleId, ballSide) {
    var cfg = data.opponent, map = cfg.phaseMap[ourPhase];
    var style = opponentStyle(data, styleId);
    // ele ataca no sentido contrário: a nossa esquerda é a direita dele
    var theirSide = ballSide === 'L' ? 'R' : ballSide === 'R' ? 'L' : 'C';
    var res = computePhase(oppPlayers, map.phase, data, Object.assign({}, style ? style.ti : {}, { ballSide: theirSide }));
    var shift = style && style.shifts ? style.shifts[ourPhase] || 0 : 0;
    if (typeof shift === 'object' && shift.lineY != null) {
      // ancora a linha de defensores dele numa altura fixa (ex.: bloco baixo com a bola no nosso terço final)
      var defs = res.players.filter(function (p) { return p.band === 'D'; });
      var avg = defs.length ? defs.reduce(function (t, p) { return t + p.y; }, 0) / defs.length : shift.lineY;
      shift = shift.lineY - avg;
    }
    var eng = data.instructions.engine || {};
    var lo = (eng.clamp || [2, 98])[0], hi = (eng.clamp || [2, 98])[1];
    var list = res.players.map(function (p) {
      p.team = 'opp';
      p.oppPhase = map.phase;
      if (p.band !== 'GK') p.y = clamp(p.y + shift, eng.outfieldMinY == null ? 8 : eng.outfieldMinY, hi);
      p.x = 100 - p.x;
      p.y = 100 - p.y;
      p.baseX = 100 - p.baseX;
      p.baseY = 100 - p.baseY;
      return p;
    });
    return { players: list, style: style, label: map.label };
  }

  /** Nosso time + adversário (opcional) nas 3 fases, com impedimento entre os dois. */
  function computeMatch(players, data, tiState, opp) {
    var out = computeAll(players, data, tiState);
    if (!opp || !opp.enabled || !data.opponent || !opp.players) return out;
    var eng = data.instructions.engine || {};
    var lo = (eng.clamp || [2, 98])[0], hi = (eng.clamp || [2, 98])[1];
    PHASES.forEach(function (ph) {
      var o = computeOpponentPhase(opp.players, ph, data, opp.styleId, tiState && tiState.ballSide);
      settleMatchPhase(out[ph].players, o.players, ph, data);
      out[ph].opponent = { players: o.players, style: o.style, label: o.label };
    });
    return out;
  }

  /** Impedimento entre os dois times numa fase (nós com a bola = atacamos para cima) e clamp final. */
  function settleMatchPhase(ours, theirs, ph, data) {
    var eng = data.instructions.engine || {};
    var lo = (eng.clamp || [2, 98])[0], hi = (eng.clamp || [2, 98])[1];
    if (data.opponent.offside) {
      var weAttack = isWithBall(data.formations, ph);
      var attackers = weAttack ? ours : theirs, defenders = weAttack ? theirs : ours;
      if (applyOffside(attackers, defenders, weAttack)) {
        resolveCollisions(attackers, eng.collisionMinDist, eng.collisionIterations, eng.collisionAspect);
        applyOffside(attackers, defenders, weAttack);
      }
    }
    // limite da pressão: quem pressiona vai até a última linha de jogadores de quem tem a bola,
    // mas não passa dela (não "marca o goleiro" dentro da área)
    var margin = eng.pressMargin == null ? 3 : eng.pressMargin;
    var withBall = isWithBall(data.formations, ph);
    var holders = (withBall ? ours : theirs).filter(function (p) { return p.band !== 'GK'; });
    var pressers = (withBall ? theirs : ours);
    if (holders.length) {
      var capped = 0;
      if (withBall) {
        var deepest = Math.min.apply(null, holders.map(function (p) { return p.y; })) - margin;
        pressers.forEach(function (p) { if (p.band !== 'GK' && p.y < deepest) { p.y = deepest; capped++; } });
      } else {
        var deepestTheirs = Math.max.apply(null, holders.map(function (p) { return p.y; })) + margin;
        pressers.forEach(function (p) { if (p.band !== 'GK' && p.y > deepestTheirs) { p.y = deepestTheirs; capped++; } });
      }
      if (capped) resolveCollisions(pressers, eng.collisionMinDist, eng.collisionIterations, eng.collisionAspect);
    }
    [ours, theirs].forEach(function (team) {
      team.forEach(function (p) {
        p.x = Math.round(clamp(p.x, lo, hi) * 10) / 10;
        p.y = Math.round(clamp(p.y, lo, hi) * 10) / 10;
      });
    });
  }

  /** Adversário calculado uma vez por fase (não depende das nossas funções); reaproveitado na busca. */
  function opponentCache(data, opp, phases) {
    if (!opp || !opp.enabled || !opp.players || !data.opponent) return null;
    var c = {};
    phases.forEach(function (ph) { c[ph] = computeOpponentPhase(opp.players, ph, data, opp.styleId); });
    return c;
  }

  // ---------- movimentos possíveis (além da posição média) ----------

  /** "in_behind:2|AM,ST" ou "cut_inside:2|wide" → { t, f, bands?, lane? } */
  function parseMove(s) {
    var parts = String(s).split('|'), head = parts[0].split(':');
    var m = { t: head[0], f: head[1] ? Number(head[1]) : 1 };
    parts.slice(1).forEach(function (q) {
      if (q === 'wide' || q === 'central') m.lane = q;
      else if (q === 'fm23') m.src = 'fm23'; // visto no jogo (medido), não está na descrição da função
      else if (q) m.bands = q.split(',');
    });
    return m;
  }

  /** Lista de movimentos (tipo + frequência + origem) de um jogador calculado, antes da geometria. */
  function movementList(p, M) {
    var role = p.fallback || p.role;
    var entry = (M.roles || {})[role] || {};
    var duty = p.effDuty || p.duty;
    var wide = p.lane === 'L' || p.lane === 'R';
    var byType = {};
    function put(m, src) {
      if (m.lane && (m.lane === 'wide') !== wide) return;
      if (m.bands && m.bands.indexOf(p.band) < 0) return;
      var cur = byType[m.t];
      if (!cur || m.f > cur.f) byType[m.t] = { t: m.t, f: m.f, src: m.src || src };
    }
    (entry['*'] || []).concat(entry[duty] || []).forEach(function (s) { put(parseMove(s), 'role'); });
    // instruções individuais e características mudam o repertório (embutidas na função contam como função)
    var mods = M.modifiers || {};
    var keys = [];
    (p.locked || []).forEach(function (k) { keys.push([k, 'role']); });
    (p.instructions || []).forEach(function (k) { keys.push([k, 'pi:' + k]); });
    (p.traits || []).forEach(function (k) { keys.push([k, 'trait:' + k]); });
    // as embutidas só acrescentam: o repertório da função já as considera (ex.: o BPD tem "Manter posição"
    // embutido para não subir no ataque, mas sai conduzindo). Instruções e características escolhidas
    // também removem, e uma remoção vence qualquer adição (ex.: Manter posição corta as corridas).
    keys.forEach(function (kv) {
      var mod = mods[kv[0]];
      if (mod) (mod.add || []).forEach(function (s) { put(parseMove(s), kv[1]); });
    });
    keys.forEach(function (kv) {
      var mod = mods[kv[0]];
      if (mod && kv[1] !== 'role') (mod.remove || []).forEach(function (t) { delete byType[t]; });
    });
    // cair no corredor e abrir pelos lados apontam para o mesmo lado: fica só o corredor
    if (byType.channel) delete byType.drift_wide;
    // subir pelo corredor e ir à linha de fundo também: fica o mais frequente (empate: linha de fundo)
    if (byType.overlap && byType.byline) delete byType[byType.overlap.f > byType.byline.f ? 'byline' : 'overlap'];
    // aberto que vai à linha de fundo já está atacando a profundidade pelo lado: a ruptura seria a mesma seta
    if (wide && byType.byline && byType.in_behind) delete byType.in_behind;
    return Object.keys(byType).map(function (k) { return byType[k]; });
  }

  /**
   * Movimentos possíveis de cada jogador numa fase calculada: para onde ele costuma ir a partir da posição
   * média (atacar o espaço, recuar para receber, cair no corredor, pressionar...). Não muda a posição: é o
   * repertório da função+tarefa (descrição do FM23 / Book of Roles), ajustado por instruções e características.
   * players: jogadores já calculados da fase; opts.opponent: jogadores calculados do adversário (opcional).
   * Retorna, por jogador, [{ type, label, short, cat, freq: 1|2, src, to: {x, y} }].
   */
  function movementOptions(players, phase, data, opts) {
    var M = data.movements;
    if (!M || !M.types) return players.map(function () { return []; });
    var withBall = isWithBall(data.formations, phase);
    var opp = ((opts && opts.opponent) || []).filter(function (q) { return q.band !== 'GK'; });
    // última linha de quem defende contra nós (com a bola) e a nossa linha defensiva (sem a bola)
    var oppLine = withBall && opp.length ? Math.max.apply(null, opp.map(function (q) { return q.y; })) : null;
    var ourD = players.filter(function (q) { return q.band === 'D'; });
    var ourLine = ourD.length ? Math.min.apply(null, ourD.map(function (q) { return q.y; })) : null;
    function lim(v, hi) { return Math.round(clamp(v, 3, hi || 97) * 10) / 10; }

    function targets(t, p) {
      var out = [];
      if (t.kind === 'forward') {
        var y = p.y + (t.dy || 10);
        if (t.toLine && oppLine != null) y = Math.max(p.y + (t.minDy || 4), oppLine + 4);
        if (t.cap != null) y = Math.min(y, t.cap);
        // já está no limite (ex.: atacante colado na linha de fundo): não há espaço para atacar
        if (y - p.y >= (t.minDy || 4)) out.push({ x: p.x, y: y });
      } else if (t.kind === 'back') {
        var dy = (t.dyByBand || {})[p.band];
        if (dy == null) dy = t.dy;
        if (dy) out.push({ x: p.x, y: Math.max(p.y + dy, 4) });
      } else if (t.kind === 'lane') {
        var sides = p.side === 'C' ? (t.central === 'both' ? ['L', 'R'] : []) : [p.side];
        if (t.wideOnly && !(p.lane === 'L' || p.lane === 'R')) sides = [];
        sides.forEach(function (s) {
          var tx = s === 'L' ? t.x[0] : t.x[1];
          var ty = p.y + (t.dy || 0);
          if (t.minY != null) ty = Math.max(ty, t.minY);
          if (t.cap != null) ty = Math.min(ty, Math.max(t.cap, p.y));
          // é um movimento de corredor: se ele já está nesse corredor, não há para onde ir
          // (subir pelo corredor e ir à linha de fundo contam pela subida)
          if (Math.abs(tx - p.x) < 6 && ty - p.y < 6) return;
          out.push({ x: tx, y: ty });
        });
      } else if (t.kind === 'box') {
        if (p.y < t.y - (t.minDy || 6)) out.push({ x: 50 + (p.x - 50) * (1 - (t.pull || 0.5)), y: t.y });
      } else if (t.kind === 'press') {
        // com o adversário na tela: vai no oponente mais próximo à frente, ao alcance; senão, sobe dy
        var best = null, bd = Infinity;
        opp.forEach(function (q) {
          if (q.y <= p.y) return;
          var d = dist(p, q);
          if (d < bd && d <= (t.reach || 16)) { bd = d; best = q; }
        });
        if (best) {
          var k = Math.max(0, (bd - 2.5) / bd);
          out.push({ x: p.x + (best.x - p.x) * k, y: p.y + (best.y - p.y) * k });
        } else if (!opp.length) out.push({ x: p.x, y: p.y + (t.dy || 8) });
      } else if (t.kind === 'sweep') {
        if (ourLine != null && ourLine - p.y >= (t.minGap || 8)) out.push({ x: 50 + (p.x - 50) * 0.5, y: ourLine - (t.gap || 4) });
      }
      return out;
    }

    return players.map(function (p) {
      if (p.band === 'GK' && !(M.roles[p.fallback || p.role])) return [];
      var res = [];
      movementList(p, M).forEach(function (m) {
        var t = M.types[m.t];
        if (!t || (t.phases || []).indexOf(phase) < 0) return;
        targets(t, p).forEach(function (to) {
          to = { x: lim(to.x), y: lim(to.y, 95) };
          if (Math.hypot(to.x - p.x, to.y - p.y) < 5) return;
          res.push({ type: m.t, label: t.label, short: t.short || t.label, cat: t.cat, freq: m.f, src: m.src, to: to });
        });
      });
      res.sort(function (a, b) { return b.freq - a.freq; });
      return res;
    });
  }

  /**
   * Quem ocupa o espaço que um jogador deixa ao recuar: para cada atacante/meia que recua (principal),
   * lista os colegas que atacam o espaço (ruptura ou chegada) na mesma fase. Book of Roles: F9/DLF/T pedem
   * corredores de trás (SV, SS, Mezzala, Atacante Interior).
   */
  function movementLinks(players, moves) {
    var runners = [];
    players.forEach(function (p, i) {
      if ((moves[i] || []).some(function (m) { return m.cat === 'profundidade'; })) runners.push(i);
    });
    return players.map(function (p, i) {
      var drops = (moves[i] || []).some(function (m) { return m.type === 'drop_deep' && m.freq >= 2; });
      if (!drops || (p.band !== 'ST' && p.band !== 'AM')) return null;
      return { fills: runners.filter(function (j) { return j !== i; }) };
    });
  }

  // ---------- notas de estrutura (Guide to Football, "tactical theory") ----------

  function c01(v) { return Math.max(0, Math.min(1, v)); }
  function hasKey(p, k) { return (p.instructions || []).indexOf(k) >= 0 || (p.locked || []).indexOf(k) >= 0 || (p.traits || []).indexOf(k) >= 0; }

  /**
   * Notas 0–100 por fase, com as definições do framework do Guide to Football:
   * com a bola — Penetração, Solidez e Apoio; sem a bola — Pressão, Cobertura e Compactação.
   * Calculadas só com as posições da fase, a bola da fase e as tarefas/instruções de cada jogador.
   */
  function structureScores(players, phase, data) {
    var ph = data.formations.phases[phase];
    var ball = ph.ball || { x: 50, y: 50 };
    var out = players.filter(function (p) { return p.band !== 'GK'; });
    var n = out.length || 1;
    var d = function (a, b) { return Math.hypot((a.x - b.x) * 0.68, (a.y - b.y) * 1.05); };
    var ys = out.map(function (p) { return p.y; });
    if (isWithBall(data.formations, phase)) {
      var top4 = out.slice().sort(function (a, b) { return b.y - a.y; }).slice(0, 4);
      var height = top4.reduce(function (t, p) { return t + p.y; }, 0) / top4.length;
      var final3 = out.filter(function (p) { return p.y >= 67; }).length;
      var commit = out.filter(function (p) {
        return p.duty === 'A' || ['get_further_forward', 'roam_from_position', 'gets_forward_whenever_possible', 'gets_into_opposition_area', 'arrives_late', 'makes_runs_in_behind'].some(function (k) { return hasKey(p, k); });
      }).length;
      var pen = 0.5 * c01((height - 40) / 45) + 0.3 * c01(final3 / 4) + 0.2 * c01(commit / 5);

      var line = Math.max(ball.y - 5, 30);
      var behind = out.filter(function (p) { return p.y < line; }).length;
      var restrain = out.filter(function (p) {
        return p.duty === 'D' || p.duty === 'Co' || p.duty === 'St' || hasKey(p, 'hold_position') || hasKey(p, 'stays_back');
      }).length;
      var sol = 0.6 * c01(behind / 4) + 0.4 * c01(restrain / 4);

      var lines = teamShape(out).lines;
      var means = lines.map(function (l) { return l.reduce(function (t, p) { return t + p.y; }, 0) / l.length; });
      var maxGap = 0;
      for (var i = 1; i < means.length; i++) maxGap = Math.max(maxGap, (means[i] - means[i - 1]) * 1.05);
      var near = out.filter(function (p) { return d(p, ball) <= 15; }).length;
      var sup = 0.5 * c01((30 - maxGap) / 15) + 0.5 * c01(near / 3);
      return { withBall: true, scores: [
        { key: 'penetracao', label: 'Penetração', value: Math.round(pen * 100), detail: 'os 4 mais avançados a ' + Math.round(height * 1.05) + ' m do nosso gol em média, ' + final3 + ' no terço final, ' + commit + ' com compromisso de avançar' },
        { key: 'solidez', label: 'Solidez', value: Math.round(sol * 100), detail: behind + ' atrás da linha da bola (ideal 4), ' + restrain + ' com contenção (Defender/Manter posição)' },
        { key: 'apoio', label: 'Apoio', value: Math.round(sup * 100), detail: 'maior buraco entre linhas ' + Math.round(maxGap) + ' m, ' + near + ' a até 15 m da bola' }
      ] };
    }
    var contest = out.filter(function (p) { return d(p, ball) <= 25; }).length;
    var pressers = out.filter(function (p) { return p.duty === 'St' || hasKey(p, 'close_down_more'); }).length;
    var pre = 0.7 * c01(contest / 3) + 0.3 * c01(pressers / 3);
    var last = Math.min.apply(null, ys);
    var ownHalf = out.filter(function (p) { return p.y <= 50; }).length;
    var cov = 0.5 * c01(1 - last / 50) + 0.5 * c01(ownHalf / 8);
    var len = (Math.max.apply(null, ys) - last) * 1.05;
    var xs = out.map(function (p) { return p.x; });
    var wid = (Math.max.apply(null, xs) - Math.min.apply(null, xs)) * 0.68;
    var nn = out.reduce(function (t, p) {
      return t + Math.min.apply(null, out.filter(function (q) { return q !== p; }).map(function (q) { return d(p, q); }));
    }, 0) / n;
    var cmp = 0.5 * c01((55 - len) / 30) + 0.3 * c01((60 - wid) / 25) + 0.2 * c01((18 - nn) / 10);
    return { withBall: false, scores: [
      { key: 'pressao', label: 'Pressão', value: Math.round(pre * 100), detail: contest + ' a até 25 m da bola, ' + pressers + ' com pressão embutida/instruída ou Stopper (mede quem disputa a bola, não a altura do bloco)' },
      { key: 'cobertura', label: 'Cobertura', value: Math.round(cov * 100), detail: 'última linha a ' + Math.round(last * 1.05) + ' m do gol, ' + ownHalf + ' no próprio campo' },
      { key: 'compactacao', label: 'Compactação', value: Math.round(cmp * 100), detail: 'bloco de ' + Math.round(len) + ' × ' + Math.round(wid) + ' m, ' + nn.toFixed(1) + ' m até o companheiro mais próximo em média' }
    ] };
  }

  // ---------- corredores ----------

  var DEFAULT_CORRIDORS = [20.35, 36.53, 63.47, 79.65];

  /** Índice do corredor (0 = lateral esquerdo … 4 = lateral direito) para um x normalizado. */
  function corridorOf(x, bounds) {
    var b = bounds || DEFAULT_CORRIDORS, i = 0;
    while (i < b.length && x >= b[i]) i++;
    return i;
  }

  /** Jogadores de linha por corredor (o goleiro fica de fora). Devolve [n0..n4]. */
  function corridorCounts(players, bounds) {
    var b = bounds || DEFAULT_CORRIDORS;
    var out = [];
    for (var i = 0; i <= b.length; i++) out.push(0);
    (players || []).forEach(function (p) {
      if (p.band === 'GK' || p.slot === 'GK') return;
      out[corridorOf(p.x, b)]++;
    });
    return out;
  }

  // ---------- equilíbrio da tática e sugestão de funções ----------

  function lanesOccupied(ps) {
    var lanes = [false, false, false, false, false];
    ps.forEach(function (p) { lanes[Math.min(4, Math.floor(p.x / 20))] = true; });
    return lanes.filter(Boolean).length;
  }
  function band01(v, lo, hi, zeroLo, zeroHi) {
    // 1 dentro de [lo, hi]; cai linearmente até 0 em zeroLo / zeroHi
    if (v >= lo && v <= hi) return 1;
    if (v < lo) return Math.max(0, (v - zeroLo) / (lo - zeroLo));
    return Math.max(0, (zeroHi - v) / (zeroHi - hi));
  }

  /**
   * Índice de equilíbrio (0–100) com critérios táticos gerais, medidos nas fases-base:
   * corredores ocupados e presença na área no ataque, proteção atrás da bola, linhas de passe na saída,
   * compactação do bloco médio, jogadores empilhados e distribuição de tarefas (manual do FM23:
   * mentalidade e fluidez equilibradas = 3 Defender, 4 Apoio, 3 Ataque).
   */
  var OPP_PHASES = ['progressao', 'ataque', 'defendendo', 'bloco_baixo'];

  function dist(a, b) { return Math.hypot((a.x - b.x) * 0.68, (a.y - b.y) * 1.05); }

  /**
   * Critérios contra o adversário (nas fases em que os dois se enfrentam): jogadores entre as linhas
   * dele, superioridade nas pontas, jogadores livres, atacantes dele vigiados e não amontoar na linha dele.
   */
  function opponentParts(players, data, tiState, cache, add) {
    var M = {};
    OPP_PHASES.forEach(function (ph) {
      var ours = computePhase(players, ph, data, tiState).players.map(function (p) { return Object.assign({}, p); });
      var theirs = cache[ph].players.map(function (p) { return Object.assign({}, p); });
      settleMatchPhase(ours, theirs, ph, data);
      M[ph] = { ours: ours.filter(function (p) { return p.band !== 'GK'; }), theirs: theirs.filter(function (p) { return p.band !== 'GK'; }) };
    });

    // 1) entre as linhas dele (defesa e linha seguinte), na progressão e no ataque
    var between = ['progressao', 'ataque'].map(function (ph) {
      var lines = teamShape(M[ph].theirs, { attackingDown: true }).lines;
      if (lines.length < 2) return 0;
      var mean = function (l) { return l.reduce(function (t, p) { return t + p.y; }, 0) / l.length; };
      var top = mean(lines[0]) - 2, bottom = mean(lines[1]) + 2;
      return M[ph].ours.filter(function (p) { return p.y > bottom && p.y < top; }).length;
    });
    var bscore = function (n) { return n === 2 || n === 3 ? 1 : n === 1 || n === 4 ? 0.6 : 0; };
    add('entrelinhas', 'Jogadores entre as linhas dele', 15, (bscore(between[0]) + bscore(between[1])) / 2,
      between[0] + ' na progressão e ' + between[1] + ' no ataque entre a defesa e o meio dele (ideal 2–3)', true);

    // 2) superioridade nas pontas no ataque
    var side = function (test) {
      var o = M.ataque.ours.filter(function (p) { return test(p.x) && p.y >= 60; }).length;
      var t = M.ataque.theirs.filter(function (p) { return test(p.x) && p.y >= 60; }).length;
      return { o: o, t: t, s: o === 0 ? 0 : o > t ? 1 : o === t ? 0.6 : 0.2 };
    };
    var L = side(function (x) { return x < 25; }), Rr = side(function (x) { return x > 75; });
    add('pontas', 'Superioridade nas pontas', 10, (L.s + Rr.s) / 2,
      'esquerda ' + L.o + ' × ' + L.t + ', direita ' + Rr.o + ' × ' + Rr.t + ' no terço final (nós × eles)', true);

    // 3) jogadores livres (>= 7 m do adversário mais próximo) do meio para frente
    var free = ['progressao', 'ataque'].map(function (ph) {
      return M[ph].ours.filter(function (p) {
        return p.y >= 45 && Math.min.apply(null, M[ph].theirs.map(function (q) { return dist(p, q); })) >= 7;
      }).length;
    });
    add('livres', 'Jogadores livres de marcação', 15, (Math.min(1, free[0] / 3) + Math.min(1, free[1] / 3)) / 2,
      free[0] + ' na progressão e ' + free[1] + ' no ataque a 7 m ou mais do adversário mais próximo (ideal 3+)', true);

    // 4) atacantes dele vigiados no bloco médio e no bloco baixo
    var watched = ['defendendo', 'bloco_baixo'].map(function (ph) {
      var fwd = M[ph].theirs.slice().sort(function (a, b) { return a.y - b.y; }).slice(0, 3);
      return fwd.filter(function (q) { return M[ph].ours.some(function (p) { return dist(p, q) <= 10; }); }).length;
    });
    add('vigiados', 'Atacantes dele vigiados', 15, (watched[0] + watched[1]) / 6,
      watched[0] + '/3 no bloco médio e ' + watched[1] + '/3 no bloco baixo com um dos nossos a até 10 m', true);

    // 6) tipo de atacante x altura da linha dele (FMScout, Strikers in-depth): contra linha alta,
    //    atacantes de ruptura; contra linha baixa/compacta, atacantes de ligação e referência
    var style = cache.ataque && cache.ataque.style, dl = style && style.ti ? style.ti.defensiveLine : 2;
    var RUNNERS = ['advanced_forward', 'poacher', 'pressing_forward', 'complete_forward'];
    var LINKERS = ['deep_lying_forward', 'target_forward', 'false_nine', 'trequartista', 'complete_forward'];
    var sts = players.filter(function (p) { return /^ST/.test(p.slot); });
    if (sts.length && dl !== 2) {
      var fav = dl >= 3 ? RUNNERS : LINKERS;
      var ok = sts.filter(function (p) { return fav.indexOf(p.role) >= 0; }).length;
      add('atacante', 'Atacante adequado à linha dele', 5, ok / sts.length,
        (dl >= 3 ? 'linha alta dele: rendem atacantes de ruptura (Avançado, Matador…)' : 'linha baixa dele: rendem atacantes de ligação/referência (Recuado, Pivô, Falso 9…)') +
        ' — ' + ok + ' de ' + sts.length, true);
    }

    // 5) não amontoar na linha de impedimento dele
    var held = M.ataque.ours.filter(function (p) { return p.offside; }).length;
    add('linha', 'Sem amontoar na linha dele', 5, held <= 2 ? 1 : held === 3 ? 0.5 : 0,
      held + ' jogador(es) contidos na linha de impedimento no ataque (ideal até 2)', true);
  }

  // ---------- alertas de combinação (Book of Roles) ----------

  /**
   * Riscos de combinação que dá para detectar pela escalação (textos em data/alerts.json).
   * oppPlayers (opcional): jogadores do adversário, para regras que dependem dele.
   * Devolve [{ id, slots, role, page, text }].
   */
  function tacticalAlerts(players, data, tiState, oppPlayers) {
    var cfg = data.alerts;
    if (!cfg || !cfg.rules) return [];
    var roles = data.roles, formations = data.formations;
    var ti = resolveInstructions(data.instructions, tiState);
    var map = (data.instructions.engine || {}).autoDutyByMentality;
    var ps = players.filter(function (p) { return formations.slots[p.slot] && roles[p.role] && p.slot !== 'GK'; }).map(function (p) {
      var info = slotInfo(formations, p.slot);
      var duty = p.duty === 'St' || p.duty === 'Co' ? 'D' : p.duty === 'Au' ? (map && map[ti.mentalityIdx]) || 'S' : p.duty;
      return { slot: p.slot, role: p.role, duty: duty, band: info.band, lane: info.lane, side: info.side, locked: lockedFor(roles, p) };
    });
    function has(p, k) { return p.locked.indexOf(k) >= 0; }
    function wide(p) { return p.lane === 'L' || p.lane === 'R'; }
    function other(side) { return side === 'L' ? 'R' : 'L'; }
    function byRole(r, side) { return ps.filter(function (p) { return p.role === r && (!side || p.side === side); }); }
    var out = [];
    function add(id, list) {
      var rule = cfg.rules[id];
      if (!rule) return;
      var slots = list.map(function (p) { return p.slot; });
      out.push({ id: id, slots: slots, role: rule.role, page: rule.page, text: rule.text.replace('{slots}', slots.join(' e ')) });
    }
    var holders = ps.filter(function (p) {
      return (p.band === 'DM' || (p.band === 'M' && !wide(p))) && (has(p, 'hold_position') || p.role === 'ball_winning_midfielder');
    });

    ps.forEach(function (p) {
      if (p.role === 'advanced_playmaker' && p.band === 'M' && p.side !== 'C' && ti.runs && ti.runs[p.side] === 'overlap') add('ap_overlap', [p]);
    });
    ['L', 'R'].forEach(function (side) {
      var iw = byRole('inverted_winger', side);
      if (iw.length && byRole('mezzala', side).length) add('mez_iw_same_side', byRole('mezzala', side).concat(iw));
      if (iw.length && byRole('box_to_box', side).length) add('iw_bbm_same_side', iw.concat(byRole('box_to_box', side)));
    });
    byRole('wide_playmaker').forEach(function (wp) {
      var dyn = ps.filter(function (q) {
        return q.side === other(wp.side) && (
          (q.duty === 'A' && ['mezzala', 'inverted_winger', 'inside_forward'].indexOf(q.role) >= 0) ||
          q.role === 'inverted_wing_back' || q.role === 'box_to_box');
      });
      if (dyn.length >= 2) add('wp_isolated', [wp].concat(dyn));
    });
    byRole('enganche').forEach(function (eg) {
      var movers = ps.filter(function (q) {
        return q !== eg && ['M', 'AM', 'ST'].indexOf(q.band) >= 0 && !has(q, 'hold_position') &&
          (q.duty === 'A' || has(q, 'get_further_forward') || has(q, 'move_into_channels') || has(q, 'roam_from_position'));
      });
      if (movers.length < 2) add('enganche_no_movers', [eg]);
    });
    var sts = ps.filter(function (p) { return p.band === 'ST'; });
    if (sts.length === 1 && sts[0].role === 'advanced_forward' &&
        !ps.some(function (q) { return wide(q) && (q.band === 'M' || q.band === 'AM') && q.duty === 'A'; })) add('af_lone', sts);
    var reg = byRole('regista'), ncb = byRole('no_nonsense_cb');
    if (reg.length && ncb.length && ti.mentalityIdx >= 4) add('regista_bypassed', reg.concat(ncb));
    var roamers = ps.filter(function (p) { return p.band === 'DM' && has(p, 'roam_from_position'); });
    if (roamers.length && !holders.length) add('roamer_unscreened', roamers);
    var mezA = byRole('mezzala').filter(function (p) { return p.duty === 'A'; });
    if (mezA.length && !holders.length) add('mezzala_no_cover', mezA);
    if (ti.loeDy > 0) {
      var tq = byRole('trequartista').filter(function (p) { return p.band === 'AM' && !wide(p); });
      if (tq.length) add('treq_press', tq);
    }
    byRole('wing_back').concat(byRole('complete_wing_back')).forEach(function (wb) {
      if (wb.duty !== 'A') return;
      if (!ps.some(function (q) { return q.side === wb.side && wide(q) && (q.band === 'M' || q.band === 'AM'); })) add('wb_attack_no_width', [wb]);
    });
    // Ala Completo (A): sem ninguém em Apoio/Defender do mesmo lado no meio-campo para ajudá-lo (Book of Roles, p. 25-26)
    byRole('complete_wing_back').forEach(function (cwb) {
      if (cwb.duty !== 'A') return;
      var help = ps.some(function (q) {
        return q !== cwb && q.side === cwb.side && ['DM', 'M', 'AM'].indexOf(q.band) >= 0 && (q.duty === 'S' || q.duty === 'D');
      });
      if (!help) add('cwb_attack_no_support', [cwb]);
    });
    var ss = byRole('shadow_striker');
    if (ss.length && oppPlayers) {
      var oppDm = oppPlayers.filter(function (o) {
        var s = formations.slots[o.slot];
        return s && s.band === 'DM' && s.lane !== 'L' && s.lane !== 'R';
      }).length;
      if (oppDm >= 2) add('ss_vs_two_dm', ss);
    }
    byRole('raumdeuter').forEach(function (rmd) {
      var atk = ps.filter(function (q) { return q.side === other(rmd.side) && q.band !== 'ST' && q.duty === 'A'; });
      if (atk.length < 2) add('raumdeuter_no_overload', [rmd]);
    });
    return out;
  }

  function evaluateBalance(players, data, tiState, oppCacheArg) {
    var ti = resolveInstructions(data.instructions, tiState);
    var map = (data.instructions.engine || {}).autoDutyByMentality;
    var atk = computePhase(players, 'ataque', data, tiState).players;
    var bld = computePhase(players, 'saindo', data, tiState).players;
    var def = computePhase(players, 'defendendo', data, tiState).players;
    var out = function (ps) { return ps.filter(function (p) { return p.band !== 'GK'; }); };
    var parts = [];
    function add(key, label, weight, score, detail, vsOpp) { parts.push({ key: key, label: label, weight: weight, score: Math.max(0, Math.min(1, score)), detail: detail, vsOpp: !!vsOpp }); }

    var front = out(atk).filter(function (p) { return p.y >= 65; });
    var lanes = lanesOccupied(front);
    add('corredores', 'Corredores ocupados no ataque', 20, lanes / 5, lanes + ' de 5 corredores com jogador no terço final');

    var box = out(atk).filter(function (p) { return p.y >= 83 && p.x >= 25 && p.x <= 75; }).length;
    add('area', 'Presença na área', 10, box === 2 || box === 3 ? 1 : box === 1 || box === 4 ? 0.5 : 0, box + ' jogador(es) dentro da área (ideal 2–3)');

    var rest = out(atk).filter(function (p) { return p.y <= 55; }).length;
    add('protecao', 'Proteção atrás da bola', 15, rest === 3 || rest === 4 ? 1 : rest === 2 || rest === 5 ? 0.6 : rest === 6 ? 0.3 : 0,
      rest + ' jogador(es) de linha atrás no ataque (ideal 3–4)');

    var mid = out(bld).filter(function (p) { return p.y >= 22 && p.y <= 60; });
    var bl = lanesOccupied(mid);
    add('saida', 'Linhas de passe na saída', 10, Math.min(1, bl / 4), bl + ' corredores com opção de passe entre a defesa e o meio');

    var dy = out(def).map(function (p) { return p.y; });
    var len = (Math.max.apply(null, dy) - Math.min.apply(null, dy)) * 1.05;
    add('compactacao', 'Compactação sem a bola', 15, band01(len, 0, 40, 0, 55), 'bloco médio com ' + Math.round(len) + ' m de comprimento (ideal até 40 m)');

    // "zona de ouro" (FMScout, How to defend): alguém protegendo o espaço logo à frente da defesa, por dentro
    var defs = out(def).filter(function (p) { return p.band === 'D'; });
    var dline = defs.length ? defs.reduce(function (t, p) { return t + p.y; }, 0) / defs.length : 25;
    var screen = out(def).filter(function (p) { return p.band !== 'D' && p.y >= dline + 3 && p.y <= dline + 14 && p.x >= 30 && p.x <= 70; }).length;
    add('zona', 'Zona à frente da defesa protegida', 10, screen >= 2 ? 1 : screen === 1 ? 0.8 : 0,
      screen + ' jogador(es) por dentro logo à frente da defesa no bloco médio (ideal 1–2)');

    var stacked = 0;
    [atk, bld].forEach(function (ps) {
      var o = out(ps);
      for (var i = 0; i < o.length; i++) for (var j = i + 1; j < o.length; j++) {
        if (Math.hypot((o[i].x - o[j].x) * 0.68, (o[i].y - o[j].y) * 1.05) < 8) stacked++;
      }
    });
    add('espacamento', 'Jogadores sem se empilhar', 15, 1 - stacked * 0.2, stacked + ' par(es) a menos de 8 m entre si com a bola');

    var cnt = { D: 0, S: 0, A: 0 };
    players.forEach(function (p) {
      if (p.slot === 'GK') return;
      var d = p.duty === 'St' || p.duty === 'Co' ? 'D' : p.duty === 'Au' && map ? map[ti.mentalityIdx] : p.duty;
      if (cnt[d] != null) cnt[d]++;
    });
    var dev = Math.abs(cnt.D - 3) + Math.abs(cnt.S - 4) + Math.abs(cnt.A - 3);
    add('tarefas', 'Tarefas equilibradas', 15, 1 - dev / 6, cnt.D + ' Defender · ' + cnt.S + ' Apoio · ' + cnt.A + ' Ataque (referência do manual: 3 · 4 · 3)');

    if (data.alerts) {
      var oppKeys = oppCacheArg ? Object.keys(oppCacheArg) : [];
      var al = tacticalAlerts(players, data, tiState, oppKeys.length ? oppCacheArg[oppKeys[0]].players : null);
      add('combinacoes', 'Combinações sem risco conhecido', data.alerts.balanceWeight || 10,
        1 - al.length * (data.alerts.penaltyPerAlert || 0.35),
        al.length ? al.length + ' alerta(s) do Book of Roles: ' + al.map(function (x) { return x.slots.join('+'); }).join('; ') : 'nenhum alerta de combinação (Book of Roles)');
    }

    if (oppCacheArg) opponentParts(players, data, tiState, oppCacheArg, add);

    var total = parts.reduce(function (t, p) { return t + p.weight * p.score; }, 0) /
      parts.reduce(function (t, p) { return t + p.weight; }, 0) * 100;
    return { score: Math.round(total * 10) / 10, parts: parts, vsOpponent: !!oppCacheArg };
  }

  /**
   * Busca gulosa: a cada rodada testa todas as funções+tarefas válidas de cada jogador de linha
   * (mantendo o slot) e aplica a troca que mais melhora o índice; para quando nenhuma troca melhora
   * pelo menos minGain ou após maxChanges trocas. Instruções individuais e características são mantidas.
   */
  function suggestRoles(players, data, tiState, opts) {
    opts = opts || {};
    var cache = opts.opponent ? opponentCache(data, opts.opponent, OPP_PHASES) : null;
    opts = opts || {};
    var maxChanges = opts.maxChanges || 6, minGain = opts.minGain == null ? 2 : opts.minGain;
    var roles = data.roles, formations = data.formations;
    var cur = players.map(function (p) { return Object.assign({}, p); });
    var before = evaluateBalance(cur, data, tiState, cache), best = before;
    var cbs = cur.filter(function (p) { return isCentreBack(formations, p.slot); }).length;
    var changes = [];
    for (var round = 0; round < maxChanges; round++) {
      var top = null;
      cur.forEach(function (p, i) {
        if (p.slot === 'GK') return;
        rolesForSlot(roles, p.slot).forEach(function (rk) {
          if (roles[rk].requiresBack3 && cbs !== 3) return;
          Object.keys(roles[rk].duties).forEach(function (dk) {
            if (rk === p.role && dk === p.duty) return;
            var trial = cur.slice();
            trial[i] = Object.assign({}, p, { role: rk, duty: dk });
            var ev = evaluateBalance(trial, data, tiState, cache);
            if (!top || ev.score > top.ev.score) top = { i: i, role: rk, duty: dk, ev: ev };
          });
        });
      });
      if (!top || top.ev.score - best.score < minGain) break;
      var from = cur[top.i];
      var improved = top.ev.parts.filter(function (pt, k) { return pt.score > best.parts[k].score + 1e-9; }).map(function (pt) { return pt.label; });
      changes.push({ index: top.i, slot: from.slot, from: { role: from.role, duty: from.duty }, to: { role: top.role, duty: top.duty },
        gain: Math.round((top.ev.score - best.score) * 10) / 10, improved: improved });
      cur[top.i] = Object.assign({}, from, { role: top.role, duty: top.duty });
      best = top.ev;
    }
    return { before: before, after: best, changes: changes, players: cur };
  }

  // ---------- calibração (modo "editar regra") ----------

  /** Converte uma posição final arrastada em override (x, y) da regra, já desfazendo TI, deltas e espelhamento. */
  function overrideFromPosition(cp, fx, fy) {
    var out = { y: Math.round((fy - cp.tiDy - cp.dy) * 10) / 10 };
    if (cp.side !== 'C') {
      var x = 50 + (fx - cp.dx - (cp.latShift || 0) - 50) / (cp.tiW || 1);
      if (cp.side === 'R') x = 100 - x;
      out.x = Math.round(x * 10) / 10;
    }
    return out;
  }

  /** Para fases derivadas: converte a posição arrastada em deslocamento extra (dx no referencial esquerdo, dy). */
  function deltaFromPosition(cp, fx, fy) {
    var out = { dy: Math.round((fy - cp.y + (cp.derivedDy || 0)) * 10) / 10 };
    if (cp.side !== 'C') {
      var dx = fx - cp.x;
      if (cp.side === 'R') dx = -dx;
      out.dx = Math.round((dx + (cp.derivedDx || 0)) * 10) / 10;
    }
    return out;
  }

  // ---------- estrutura do time (linhas) e medidas ----------

  /**
   * Agrupa os jogadores de linha em "linhas" do time:
   *  1. semente = faixa do slot (D, DM, M, AM, ST), quebrada onde houver um buraco >= split em y;
   *  2. linhas vizinhas se juntam quando o jogador mais próximo de cada uma está a < join em y;
   *  3. no máximo maxLines linhas (junta as mais próximas).
   * Devolve as linhas (de trás para frente), a forma (ex.: "3-2-5") e medidas em metros (campo 68 × 105).
   * attackingDown: adversário (ataca para baixo) — ordena e mede a partir do gol dele.
   */
  function teamShape(players, opts) {
    opts = opts || {};
    var split = opts.split == null ? 8 : opts.split, join = opts.join == null ? 4 : opts.join, maxLines = opts.maxLines || 5;
    var down = !!opts.attackingDown;
    var out = players.filter(function (p) { return p.band !== 'GK'; });
    if (!out.length) return { lines: [], shape: '', metrics: null };
    var groups = [];
    // os alas da faixa de volante (WBL/WBR) formam grupo próprio: sem a bola entram na linha de 5,
    // com a bola sobem com o meio, sem arrastar o volante central junto
    var bandKeys = [['D'], ['DM', 'c'], ['DM', 'w'], ['M'], ['AM'], ['ST']];
    bandKeys.forEach(function (bk) {
      var b = bk[0];
      var g = out.filter(function (p) {
        if (p.band !== b) return false;
        if (!bk[1]) return true;
        var wide = p.lane === 'L' || p.lane === 'R';
        return bk[1] === 'w' ? wide : !wide;
      }).sort(function (a, c) { return a.y - c.y; });
      var cur = [];
      g.forEach(function (p) {
        if (cur.length && p.y - cur[cur.length - 1].y >= split) { groups.push(cur); cur = []; }
        cur.push(p);
      });
      if (cur.length) groups.push(cur);
    });
    function mean(g) { return g.reduce(function (t, p) { return t + p.y; }, 0) / g.length; }
    function lo(g) { return Math.min.apply(null, g.map(function (p) { return p.y; })); }
    function hi(g) { return Math.max.apply(null, g.map(function (p) { return p.y; })); }
    function byMean(a, b) { return mean(a) - mean(b); }
    groups.sort(byMean);
    var changed = true;
    while (changed) {
      changed = false;
      for (var i = 1; i < groups.length; i++) {
        if (lo(groups[i]) - hi(groups[i - 1]) < join) {
          groups[i - 1] = groups[i - 1].concat(groups[i]); groups.splice(i, 1); changed = true; break;
        }
      }
      if (!changed && groups.length > maxLines) {
        var bi = 1;
        for (var k = 2; k < groups.length; k++) {
          if (lo(groups[k]) - hi(groups[k - 1]) < lo(groups[bi]) - hi(groups[bi - 1])) bi = k;
        }
        groups[bi - 1] = groups[bi - 1].concat(groups[bi]); groups.splice(bi, 1); changed = true;
      }
      groups.sort(byMean);
    }
    if (down) groups.reverse();
    var lines = groups.map(function (g) { return g.slice().sort(function (a, b) { return a.x - b.x; }); });
    var xs = out.map(function (p) { return p.x; }), ys = out.map(function (p) { return p.y; });
    return {
      lines: lines,
      shape: lines.map(function (l) { return l.length; }).join('-'),
      metrics: {
        length: Math.round((Math.max.apply(null, ys) - Math.min.apply(null, ys)) * 1.05),
        width: Math.round((Math.max.apply(null, xs) - Math.min.apply(null, xs)) * 0.68),
        // altura da última linha medida a partir do próprio gol (o adversário ataca para baixo)
        lastLine: Math.round((down ? 100 - Math.max.apply(null, ys) : Math.min.apply(null, ys)) * 1.05)
      }
    };
  }

  /** Forma nominal pelos slots ocupados (faixas com jogador), ex.: 4-2-3-1. Não altera posições. */
  function slotShape(players) {
    var counts = { D: 0, DM: 0, M: 0, AM: 0, ST: 0 };
    (players || []).forEach(function (p) {
      if (counts[p.band] != null) counts[p.band]++;
    });
    return ['D', 'DM', 'M', 'AM', 'ST'].map(function (b) { return counts[b]; }).filter(function (n) { return n > 0; }).join('-');
  }

  /**
   * Notas de visualização da fase: fallback de função e mudanças automáticas de forma.
   * Lê só jogadores já calculados; não altera x/y nem o restante do pipeline.
   */
  function phaseNotes(players, phase, data) {
    var notes = [];
    var roles = (data && data.roles) || {};
    (players || []).forEach(function (p) {
      if (!p.fallback) return;
      var from = roles[p.role], to = roles[p.fallback];
      var why = p.fallbackWhy === 'no_wide_ahead' ? 'sem ponta/meia aberto à frente' : 'volantes ocupados';
      notes.push({
        kind: 'fallback',
        slot: p.slot,
        text: ((from && from.abbr) || p.role) + '-' + p.duty + ' age como ' + ((to && to.label) || p.fallback) + ' (' + why + ')'
      });
    });
    var formations = data && data.formations;
    var withBall = formations ? isWithBall(formations, phase) : false;
    var nominal = slotShape(players);
    var effective = teamShape(players).shape;
    if (phase === 'pressao') {
      var st = players.filter(function (p) { return p.band === 'ST'; });
      var amc = players.filter(function (p) {
        return p.band === 'AM' && (p.side === 'C' || p.lane === 'CL' || p.lane === 'CR');
      });
      if (st.length === 1 && amc.length === 1) {
        notes.push({
          kind: 'pressShape',
          text: nominal !== effective
            ? 'Pressão: ' + nominal + ' → ' + effective
            : 'Pressão: meia central sobe ao lado do atacante · estrutura ' + effective
        });
      }
    }
    if (!withBall) {
      var wbs = players.filter(function (p) { return p.band === 'DM' && (p.lane === 'L' || p.lane === 'R'); });
      var cbs = players.filter(function (p) { return p.band === 'D' && p.lane !== 'L' && p.lane !== 'R'; });
      if (wbs.length && cbs.length) {
        var line = Math.min.apply(null, cbs.map(function (p) { return p.y; }));
        if (wbs.every(function (w) { return Math.abs(w.y - line) <= 3.5; }) && nominal !== effective) {
          notes.push({ kind: 'backFive', text: 'Sem a bola: alas na linha de defesa · estrutura ' + effective });
        }
      }
    }
    return notes;
  }

  /** Retorna uma cópia de roles com o override gravado em role/duty/fase. */
  function applyOverride(roles, roleKey, duty, phase, patch) {
    var next = JSON.parse(JSON.stringify(roles));
    var d = next[roleKey].duties[duty] || (next[roleKey].duties[duty] = {});
    var rule = d[phase] || (d[phase] = {});
    Object.keys(patch).forEach(function (k) { rule[k] = patch[k]; });
    return next;
  }

  return {
    PHASES: PHASES, BAND_ORDER: BAND_ORDER, LANE_ORDER: LANE_ORDER, DUTIES: DUTIES, EFFECTS: EFFECTS,
    slotInfo: slotInfo, slotOrder: slotOrder, numberPlayers: numberPlayers, rolesForSlot: rolesForSlot,
    validate: validate, resolveInstructions: resolveInstructions, effectiveDuty: effectiveDuty,
    piAvailability: piAvailability, resolvePlayerInstructions: resolvePlayerInstructions, lockedFor: lockedFor,
    resolveTraits: resolveTraits,
    computePhase: computePhase, computeAll: computeAll, computeMatch: computeMatch,
    computeOpponentPhase: computeOpponentPhase, opponentStyle: opponentStyle, applyOffside: applyOffside,
    styleRoles: styleRoles,
    resolveCollisions: resolveCollisions, clamp: clamp, registerEffect: registerEffect,
    overrideFromPosition: overrideFromPosition, applyOverride: applyOverride,
    deltaFromPosition: deltaFromPosition, teamShape: teamShape, isWithBall: isWithBall,
    evaluateBalance: evaluateBalance, suggestRoles: suggestRoles, opponentCache: opponentCache, tacticalAlerts: tacticalAlerts,
    corridorOf: corridorOf, corridorCounts: corridorCounts,
    structureScores: structureScores, movementOptions: movementOptions, movementList: movementList, movementLinks: movementLinks,
    slotShape: slotShape, phaseNotes: phaseNotes, occupyLaneX: occupyLaneX,
    OPP_PHASES: OPP_PHASES
  };
});
