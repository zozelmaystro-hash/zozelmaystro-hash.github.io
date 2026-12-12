/* Prism Path - pure game logic (no DOM). Loaded by index.html and testable in node. */
(function (root) {
  'use strict';
  var DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]]; // R D L U
  var BACK = 0, SLASH = 1;

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function key(x, y) { return x + ',' + y; }

  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  // 0 = "\" (R->D, D->R, L->U, U->L)   1 = "/" (R->U, U->R, L->D, D->L)
  function reflect(d, ori) {
    if (ori === BACK) return d === 0 ? 1 : d === 1 ? 0 : d === 2 ? 3 : 2;
    return d === 0 ? 3 : d === 3 ? 0 : d === 2 ? 1 : 2;
  }

  function orientation(inD, outD) {
    if ((inD === 0 && outD === 1) || (inD === 1 && outD === 0) ||
        (inD === 2 && outD === 3) || (inD === 3 && outD === 2)) return BACK;
    return SLASH;
  }

  /* Traces every beam. A prism splits the incoming beam into two perpendicular beams.
     Returns { paths: [[[x,y],...], ...], lit: {cellKey:true}, usedMirrors: [idx,...] } */
  function trace(level, oris) {
    var size = level.size, i, k;
    var wallSet = {}, targetSet = {}, targetCol = {}, prismSet = {}, fixedMap = {}, mirrorIdx = {};
    for (i = 0; i < level.walls.length; i++) wallSet[key(level.walls[i][0], level.walls[i][1])] = true;
    for (i = 0; i < level.targets.length; i++) {
      var tg = level.targets[i];
      var tx = (tg.x !== undefined ? tg.x : tg[0]);
      var ty = (tg.y !== undefined ? tg.y : tg[1]);
      var tk = key(tx, ty);
      targetSet[tk] = true;
      targetCol[tk] = (tg.c === undefined ? 0 : tg.c);
    }
    for (i = 0; i < (level.prisms || []).length; i++) prismSet[key(level.prisms[i][0], level.prisms[i][1])] = true;
    for (i = 0; i < (level.fixed || []).length; i++) fixedMap[key(level.fixed[i].x, level.fixed[i].y)] = level.fixed[i].ori;
    for (i = 0; i < level.mirrors.length; i++) mirrorIdx[key(level.mirrors[i].x, level.mirrors[i].y)] = i;

    var queue = [{ x: level.source.x, y: level.source.y, d: level.source.dir, c: 0, spawn: true }];
    var seen = {}, paths = [], lit = {}, used = {}, colorAt = {}, guard = 0;

    while (queue.length && guard++ < 600) {
      var b = queue.shift();
      var x = b.x, y = b.y, d = b.d, c = b.c, skip = !!b.spawn;
      var path = { pts: [[x, y]], c: c };
      var steps = 0;
      while (steps++ < 400) {
        var sk = x + ',' + y + ',' + d + ',' + c;
        if (!skip) {
          if (seen[sk]) break;
          seen[sk] = true;
          colorAt[key(x, y)] = c;
        }
        if (!skip) {
          if (prismSet[key(x, y)]) {
            var side = ((x + y) % 2 === 0) ? (d + 1) % 4 : (d + 3) % 4;
            var outs = [[d, c], [side, 1 - c]];
            for (var oi = 0; oi < 2; oi++) {
              var od = outs[oi][0];
              var ox = x + DIRS[od][0], oy = y + DIRS[od][1];
              if (ox < 0 || oy < 0 || ox >= size || oy >= size) continue;
              if (wallSet[key(ox, oy)]) continue;
              queue.push({ x: x, y: y, d: od, c: outs[oi][1], spawn: true });
            }
            break;
          }
          var mi = mirrorIdx[key(x, y)];
          if (mi !== undefined) { used[mi] = true; d = reflect(d, oris[mi]); }
          else if (fixedMap[key(x, y)] !== undefined) { d = reflect(d, fixedMap[key(x, y)]); }
        }
        skip = false;
        var nx = x + DIRS[d][0], ny = y + DIRS[d][1];
        if (nx < 0 || ny < 0 || nx >= size || ny >= size) { path.pts.push([(x + nx) / 2, (y + ny) / 2]); break; }
        if (wallSet[key(nx, ny)]) { path.pts.push([(x + nx) / 2, (y + ny) / 2]); break; }
        x = nx; y = ny;
        path.pts.push([x, y]);
        colorAt[key(x, y)] = c;
        if (targetSet[key(x, y)] && targetCol[key(x, y)] === c) lit[key(x, y)] = true;
      }
      if (path.pts.length > 1) paths.push(path);
    }
    var usedList = [];
    for (k in used) usedList.push(+k);
    return { paths: paths, lit: lit, usedMirrors: usedList, colorAt: colorAt };
  }

  function solved(level, oris) {
    return Object.keys(trace(level, oris).lit).length === level.targets.length;
  }

  /* Difficulty ramp */
  function config(index) {
    var size = index < 8 ? 5 : index < 26 ? 6 : index < 56 ? 7 : 8;
    var maxTurns = size <= 5 ? 2 : size === 6 ? 3 : size === 7 ? 4 : 5;
    var turns = clamp(1 + Math.floor(index / 7), 1, maxTurns);
    var branch = index >= 26;
    var fixed = index >= 16 ? (index >= 48 ? 2 : 1) : 0;
    var targets = index < 6 ? 1 : index < 14 ? 2 : index < 34 ? 3 : 4;
    var minRot = index < 8 ? 1 : index < 20 ? 2 : index < 40 ? 3 : index < 64 ? 4 : 4;
    var wallFrac = 0.13 + Math.min(0.22, index * 0.0035);
    return { size: size, turns: turns, branch: branch, fixed: fixed, targets: targets, minRot: minRot, wallFrac: wallFrac };
  }

  function makeLevel(index) {
    var cfg = config(index);
    var rnd = mulberry32(9001 + index * 7919);

    for (var attempt = 0; attempt < 500; attempt++) {
      var size = cfg.size;
      var relaxed = attempt > 320;

      var side = Math.floor(rnd() * 4);
      var p = 1 + Math.floor(rnd() * (size - 2));
      var sx, sy, sd;
      if (side === 0) { sx = 0; sy = p; sd = 0; }
      else if (side === 1) { sx = size - 1; sy = p; sd = 2; }
      else if (side === 2) { sx = p; sy = 0; sd = 1; }
      else { sx = p; sy = size - 1; sd = 3; }

      var pathKey = {}, mirrors = [], fixed = [], prisms = [], pathCells = [];
      pathKey[key(sx, sy)] = true;
      pathCells.push([sx, sy]);

      var walk = function (x, y, d, turns, minRun) {
        minRun = minRun || 2;
        for (var t = 0; t < turns; t++) {
          var maxRun = 0, nx, ny;
          while (true) {
            nx = x + DIRS[d][0] * (maxRun + 1); ny = y + DIRS[d][1] * (maxRun + 1);
            if (nx < 0 || ny < 0 || nx >= size || ny >= size) break;
            if (pathKey[key(nx, ny)]) break;
            maxRun++;
          }
          if (maxRun < minRun) return { ok: false };
          var run = minRun + Math.floor(rnd() * (maxRun - minRun + 1));
          for (var s = 0; s < run; s++) {
            x += DIRS[d][0]; y += DIRS[d][1];
            pathKey[key(x, y)] = true; pathCells.push([x, y]);
          }
          var turn = rnd() < 0.5 ? (d + 1) % 4 : (d + 3) % 4;
          var ax = x + DIRS[turn][0], ay = y + DIRS[turn][1];
          if (ax < 0 || ay < 0 || ax >= size || ay >= size || pathKey[key(ax, ay)]) return { ok: false };
          mirrors.push({ x: x, y: y, inD: d, outD: turn });
          d = turn;
        }
        var tail = 1 + Math.floor(rnd() * 2);
        for (var s2 = 0; s2 < tail; s2++) {
          var tx = x + DIRS[d][0], ty = y + DIRS[d][1];
          if (tx < 0 || ty < 0 || tx >= size || ty >= size || pathKey[key(tx, ty)]) break;
          x = tx; y = ty; pathKey[key(x, y)] = true; pathCells.push([x, y]);
        }
        return { ok: true, x: x, y: y, d: d };
      };

      var mainTurns = cfg.branch ? Math.max(1, cfg.turns - 1) : cfg.turns;
      var main = walk(sx, sy, sd, mainTurns, 2);
      if (!main.ok) continue;

      if (cfg.branch) {
        var straight = pathCells.filter(function (c) {
          var k = key(c[0], c[1]);
          if (k === key(sx, sy)) return false;
          for (var i = 0; i < mirrors.length; i++) if (key(mirrors[i].x, mirrors[i].y) === k) return false;
          return true;
        });
        for (var i4 = straight.length - 1; i4 > 0; i4--) {
          var j4 = Math.floor(rnd() * (i4 + 1)); var tm4 = straight[i4]; straight[i4] = straight[j4]; straight[j4] = tm4;
        }
        var placed = false;
        for (var ci = 0; ci < straight.length && !placed; ci++) {
          var cell = straight[ci];
          var cKey = key(cell[0], cell[1]);
          var pIdx = -1, i5;
          for (i5 = 0; i5 < pathCells.length; i5++) if (key(pathCells[i5][0], pathCells[i5][1]) === cKey) { pIdx = i5; break; }
          if (pIdx < 0 || pIdx + 1 >= pathCells.length) continue;
          var dx = pathCells[pIdx + 1][0] - cell[0], dy = pathCells[pIdx + 1][1] - cell[1];
          if (Math.abs(dx) + Math.abs(dy) !== 1) continue;
          var pd = dx === 1 ? 0 : dx === -1 ? 2 : dy === 1 ? 1 : 3;
          var tryDirs = rnd() < 0.5 ? [(pd + 1) % 4, (pd + 3) % 4] : [(pd + 3) % 4, (pd + 1) % 4];
          for (var di = 0; di < 2 && !placed; di++) {
            var bd = tryDirs[di];
            var ax2 = cell[0] + DIRS[bd][0], ay2 = cell[1] + DIRS[bd][1];
            if (ax2 < 0 || ay2 < 0 || ax2 >= size || ay2 >= size || pathKey[key(ax2, ay2)]) continue;
            var snapKey = {}, snapCells = pathCells.slice(), snapMirrors = mirrors.slice(), kk;
            for (kk in pathKey) snapKey[kk] = true;
            pathKey[key(ax2, ay2)] = true; pathCells.push([ax2, ay2]);
            var br = walk(ax2, ay2, bd, Math.max(1, Math.min(2, cfg.turns - mainTurns + 1)), 1);
            if (br.ok) { prisms.push([cell[0], cell[1]]); placed = true; }
            else { pathKey = snapKey; pathCells = snapCells; mirrors = snapMirrors; }
          }
        }
        if (!placed) continue;
      }

      var candidates = pathCells.filter(function (c) {
        var k = key(c[0], c[1]);
        if (k === key(sx, sy)) return false;
        for (var i = 0; i < mirrors.length; i++) if (key(mirrors[i].x, mirrors[i].y) === k) return false;
        for (var j = 0; j < prisms.length; j++) if (key(prisms[j][0], prisms[j][1]) === k) return false;
        return true;
      });
      if (candidates.length < cfg.targets) continue;
      var targets = [], stride = candidates.length / cfg.targets;
      for (var t2 = 0; t2 < cfg.targets; t2++) {
        var pick = candidates[Math.min(candidates.length - 1, Math.floor(t2 * stride + rnd() * stride * 0.7))];
        if (!targets.some(function (q) { return key(q[0], q[1]) === key(pick[0], pick[1]); })) targets.push(pick);
      }
      if (targets.length < Math.min(2, cfg.targets)) continue;

      var lockIdx = [];
      if (cfg.fixed > 0 && mirrors.length > cfg.fixed + 1) {
        var order = mirrors.map(function (m, i) { return i; });
        for (var i3 = order.length - 1; i3 > 0; i3--) { var j3 = Math.floor(rnd() * (i3 + 1)); var tmp = order[i3]; order[i3] = order[j3]; order[j3] = tmp; }
        lockIdx = order.slice(0, cfg.fixed);
        for (var f3 = 0; f3 < lockIdx.length; f3++) {
          var mf = mirrors[lockIdx[f3]];
          fixed.push({ x: mf.x, y: mf.y, ori: orientation(mf.inD, mf.outD) });
        }
        mirrors = mirrors.filter(function (m, i) { return lockIdx.indexOf(i) === -1; });
      }

      var wantWalls = Math.min(15, Math.max(0, Math.round((size * size - pathCells.length) * cfg.wallFrac)));
      var walls = [], guard2 = 0;
      while (walls.length < wantWalls && guard2++ < 300) {
        var wx = Math.floor(rnd() * size), wy = Math.floor(rnd() * size), wk = key(wx, wy);
        if (pathKey[wk]) continue;
        if (walls.some(function (w) { return w[0] === wx && w[1] === wy; })) continue;
        walls.push([wx, wy]);
      }

      var lvl = {
        size: size,
        source: { x: sx, y: sy, dir: sd },
        targets: targets,
        mirrors: mirrors.map(function (m) { return { x: m.x, y: m.y }; }),
        fixed: fixed,
        prisms: prisms,
        walls: walls,
        solution: mirrors.map(function (m) { return orientation(m.inD, m.outD); }),
        index: index
      };

      var n = lvl.mirrors.length, total = 1 << n, sols = [], i, mask, oris;
      if (n > 8 || n < 1) continue;
      for (mask = 0; mask < total; mask++) {
        oris = [];
        for (i = 0; i < n; i++) oris.push((mask >> i) & 1);
        if (solved(lvl, oris)) sols.push(oris);
      }
      if (!sols.length) continue;
      if (sols.length > 4 && !relaxed) continue;

      var startOris = null, best = -1;
      for (var a2 = 0; a2 < 30; a2++) {
        var cand = [];
        for (i = 0; i < n; i++) cand.push(rnd() < 0.5 ? 0 : 1);
        if (solved(lvl, cand)) continue;
        var dist = 99;
        for (i = 0; i < sols.length; i++) {
          var dd = 0;
          for (var q = 0; q < n; q++) if (sols[i][q] !== cand[q]) dd++;
          if (dd < dist) dist = dd;
        }
        if (dist > best) { best = dist; startOris = cand; }
      }
      if (!startOris) continue;
      var need = relaxed ? Math.min(2, cfg.minRot) : Math.min(cfg.minRot, n);
      if (best < need) continue;

      // colour targets from the beam that reaches them in the designed solution
      var solT = trace(lvl, lvl.solution);
      lvl.targets = lvl.targets.map(function (t) {
        var tx3 = (t.x !== undefined ? t.x : t[0]), ty3 = (t.y !== undefined ? t.y : t[1]);
        var cc = solT.colorAt[key(tx3, ty3)];
        return { x: tx3, y: ty3, c: cc === undefined ? 0 : cc };
      });
      if (Object.keys(trace(lvl, lvl.solution).lit).length !== lvl.targets.length) continue;
      if (Object.keys(trace(lvl, startOris).lit).length === lvl.targets.length) continue;

      // The recorded optimum has to be measured on the finished level: colouring the
      // targets above can invalidate some of the orientations that solved the grey
      // board, which made 3 stars unreachable on 11 levels. Recompute the true
      // minimum from the actual start position over the colour-valid solutions only.
      var trueMin = 99;
      for (mask = 0; mask < total; mask++) {
        oris = [];
        for (i = 0; i < n; i++) oris.push((mask >> i) & 1);
        if (!solved(lvl, oris)) continue;
        var dist2 = 0;
        for (var q2 = 0; q2 < n; q2++) if (oris[q2] !== startOris[q2]) dist2++;
        if (dist2 < trueMin) trueMin = dist2;
      }

      lvl.start = startOris;
      lvl.optimal = trueMin < 99 ? trueMin : best;
      return lvl;
    }
    return null;
  }

  function fallback(i) {
    return {
      size: 5,
      source: { x: 0, y: 2, dir: 0 },
      targets: [{ x: 2, y: 4, c: 0 }],
      mirrors: [{ x: 2, y: 2 }],
      fixed: [], prisms: [], walls: [],
      solution: [0], start: [1], optimal: 1, index: i
    };
  }

  function makeLevels(count) {
    var out = [];
    for (var i = 0; i < count; i++) {
      var l = makeLevel(i);
      out.push(l || fallback(i));
    }
    return out;
  }

  function starsFor(level, moves) {
    var o = level.optimal || 1;
    if (moves <= o) return 3;
    if (moves <= o + 2) return 2;
    return 1;
  }

  function ascii(level, oris) {
    var r = trace(level, oris || level.start);
    var lit = r.lit, rows = [], y, x, i;
    var mAt = {}, tAt = {}, wAt = {}, pAt = {}, fAt = {};
    for (i = 0; i < level.mirrors.length; i++) mAt[key(level.mirrors[i].x, level.mirrors[i].y)] = i;
    for (i = 0; i < level.targets.length; i++) {
      var tg2 = level.targets[i];
      var tx2 = (tg2.x !== undefined ? tg2.x : tg2[0]), ty2 = (tg2.y !== undefined ? tg2.y : tg2[1]);
      tAt[key(tx2, ty2)] = (tg2.c === 1 ? 'M' : 'C');
    }
    for (i = 0; i < level.walls.length; i++) wAt[key(level.walls[i][0], level.walls[i][1])] = true;
    for (i = 0; i < (level.prisms || []).length; i++) pAt[key(level.prisms[i][0], level.prisms[i][1])] = true;
    for (i = 0; i < (level.fixed || []).length; i++) fAt[key(level.fixed[i].x, level.fixed[i].y)] = level.fixed[i].ori;
    for (y = 0; y < level.size; y++) {
      var row = '';
      for (x = 0; x < level.size; x++) {
        var k = key(x, y), ch = '.';
        if (wAt[k]) ch = '#';
        if (pAt[k]) ch = '*';
        if (fAt[k] !== undefined) ch = fAt[k] ? 'F' : 'B';
        if (mAt[k] !== undefined) ch = (oris || level.start)[mAt[k]] ? '/' : '\\';
        if (tAt[k]) ch = lit[k] ? '@' : (tAt[k] === 'M' ? 'm' : 'o');
        if (level.source.x === x && level.source.y === y) ch = 'S';
        row += ch + ' ';
      }
      rows.push(row);
    }
    return rows.join('\n');
  }

  root.PPCore = {
    DIRS: DIRS, trace: trace, solved: solved, makeLevel: makeLevel, makeLevels: makeLevels,
    fallback: fallback, ascii: ascii, reflect: reflect, starsFor: starsFor, config: config
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
