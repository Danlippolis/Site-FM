'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const MB = require('../src/ui/moneyball.js');

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);
const sample = () => MB.recordsFrom({ header: MB.SAMPLE.header, rows: MB.SAMPLE.rows }, MB.SAMPLE.name).recs;

test('números com vírgula ou ponto como separador', () => {
  assert.equal(MB.numTok('2.218'), 2218);
  assert.equal(MB.numTok('322,000'), 322000);
  near(MB.numTok('47,5'), 47.5);
  near(MB.numTok('7.15'), 7.15);
  near(MB.numTok('1.284,4'), 1284.4);
  assert.ok(Number.isNaN(MB.parseNum('-')));
});

test('salário e valor nos dois formatos de moeda', () => {
  assert.equal(MB.parseWage('€322,000 p/m'), 322000);
  assert.equal(MB.parseWage('351.000 € p/m'), 351000);
  near(MB.parseWage('€1.000 p/s'), 1000 * 52 / 12);
  // m minúsculo = mil, M maiúsculo = milhão
  const v = MB.parseValue('€900m - €2M');
  assert.equal(v.lo, 900000);
  assert.equal(v.hi, 2000000);
  assert.equal(MB.parseValue('€38M - €60M').mid, 49e6);
  assert.equal(MB.parseValue('Não está à venda').note, 'Não está à venda');
});

test('jogos, data, percentagem e altura', () => {
  assert.deepEqual(MB.parseApps('5 (1)'), { starts: 5, subs: 1 });
  assert.equal(MB.parseDate('30/6/2029'), Date.UTC(2029, 5, 30));
  near(MB.parsePct('89%'), 0.89);
  near(MB.parsePct('0.91'), 0.91);
  assert.equal(MB.parseHeight('178 cm'), 178);
  assert.equal(MB.parseHeight('1,78 m'), 178);
});

test('relatório de volantes: colunas lidas pelo nome', () => {
  const recs = sample();
  assert.equal(recs.length, 13);
  const d = recs.find((r) => r.name === 'Danilo');
  assert.equal(d.club, 'Nottingham Forest');
  assert.equal(d.mins, 379);
  assert.equal(d.apps, 6);
  assert.equal(d.tklA, 19);
  assert.equal(d.tklW, 17);
  assert.equal(d.shotsOT, 1); // "Rem %" sem o símbolo % é contagem de remates no gol
  assert.equal(d.hdrW, 4);
  assert.equal(d.hdrA, 12);
  assert.equal(d.pasA, 243);
  assert.equal(d.pasC, 215);
  near(d.dist, 47.5);
  assert.equal(recs.filter((r) => r.mins > 0).length, 7);
});

test('FM22 sem desarmes tentados: deduz pela taxa', () => {
  const r = MB.recordsFrom({ header: ['Nome', 'Mins', 'T Desa', 'Des G', 'M Des'], rows: [['A', '900', '0', '30', '0.91']] }, 'x').recs[0];
  assert.equal(r.tklA, 33);
});

test('score por perfil e custo esperado', () => {
  const c = MB.analyze(sample(), { profile: 'dm', minMins: 180 });
  assert.equal(c.pool.length, 5);
  assert.equal(c.ranked.length, 5);
  for (const r of c.ranked) assert.ok(r.score >= 0 && r.score <= 100);
  assert.ok(c.fit, 'com 5 jogadores com salário há ajuste');
  // os resíduos do ajuste por mínimos quadrados somam zero no grupo
  near(c.rows.filter((r) => r.inPool).reduce((s, r) => s + r.resid, 0), 0, 1e-6);
  // métrica onde menos é melhor inverte o percentil
  const best = c.rows.filter((r) => r.inPool).sort((a, b) => a.v.fls90 - b.v.fls90)[0];
  assert.equal(best.pc.fls90, 100);
});

test('sem minutos não entra no ranking', () => {
  const c = MB.analyze(sample(), { profile: 'dm', minMins: 0 });
  assert.equal(c.noStats.length, 6);
  assert.ok(c.ranked.every((r) => r.p.mins > 0));
});
