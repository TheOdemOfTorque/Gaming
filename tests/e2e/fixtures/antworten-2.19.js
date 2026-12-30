// Falsche Antworten, wie Version 2.19 sie gewählt hat (Commit 5b33d38), wörtlich aus logic.js,
// plusminus-logic.js und unterstufe-logic.js. Wird in Tests hinter die drei Skripte gehängt, damit
// eine Seite sich beim Fragenstellen wie eine alte App verhält.
function baueEinmaleinsFrage(a, b, rechenart) {
  let ans, display, pool;
  if (rechenart === 'div') {
    ans = b;
    display = `${a * b} ÷ ${a} = ?`;
    pool = new Set();
    [-2, -1, 1, 2, 3, 4].forEach(d => { if (b + d > 0) pool.add(b + d); });
    [1, 2, 3].forEach(d => { pool.add(b + d); if (b - d > 0) pool.add(b - d); });
  } else {
    ans = a * b;
    display = b === 0 && _rng() < 0.5 ? `0 × ${a} = ?` : `${a} × ${b} = ?`;
    pool = new Set();
    [[a+1,b],[a-1,b],[a,b+1],[a,b-1],[a+1,b+1],[a-1,b-1],
     [a+2,b],[a,b+2]].forEach(([x,y])=>{ if(x>0&&y>0) pool.add(x*y); });
    [1,2,3,5,b,a].forEach(d=>{ if(ans+d>0) pool.add(ans+d); if(ans-d>0) pool.add(ans-d); });
  }
  pool.delete(ans);
  let wrongs;
  if (b === 0) {
    pool.delete(a);
    wrongs = [a, ...shuffle([...pool]).slice(0, 2)];
  } else {
    wrongs = shuffle([...pool]).slice(0, 3);
  }
  while (wrongs.length < 3) wrongs.push(ans + wrongs.length + 1);
  return { ans, display, choices: shuffle([ans, ...wrongs]) };
}
PlusMinusLogic.ablenker = (function () {
  function ablenker(q, rng) {
    rng = rng || Math.random;
    var ans = q.ans;
    var kandidaten = [ans + 1, ans - 1, ans + 2, ans - 2, ans + 10, ans - 10];
    var pool = [];
    kandidaten.forEach(function (k) { if (k >= 0 && k !== ans && pool.indexOf(k) === -1) pool.push(k); });
    for (var i = pool.length - 1; i > 0; i--) { var j = Math.floor(rng() * (i + 1)); var t = pool[i]; pool[i] = pool[j]; pool[j] = t; }
    var w = pool.slice(0, 3);
    var n = 3;
    while (w.length < 3) { if (ans + n !== ans && w.indexOf(ans + n) === -1) w.push(ans + n); n++; }
    return w;
  }
  return ablenker;
})();
UnterstufeLogic.ablenker = (function () {
  var formatZahl = UnterstufeLogic.formatZahl;
  function runde3(x) { return Math.round(x * 1000) / 1000; }
  function hatHoechstensDrei(x) { return Math.abs(runde3(x) - x) < 1e-9; }
  function mischen(liste, rng) {
    for (var i = liste.length - 1; i > 0; i--) { var j = Math.floor(rng() * (i + 1)); var t = liste[i]; liste[i] = liste[j]; liste[j] = t; }
    return liste;
  }
  function ablenker(q, rng) {
    rng = rng || Math.random;
    var ans = q.ans, f = UnterstufeLogic.typischeFehler(q);
    var fest = f.fest || [], kandidaten = f.kandidaten || [];
    var gesehen = [formatZahl(ans)], w = [];
    function nimm(x) {
      if (w.length >= 3 || x == null || !Number.isFinite(x) || x < 0 || (x === 0 && ans > 0) || !hatHoechstensDrei(x)) return;
      var t = formatZahl(x);
      if (gesehen.indexOf(t) !== -1) return;
      gesehen.push(t); w.push(runde3(x));
    }
    fest.forEach(nimm);
    mischen(kandidaten.slice(), rng).forEach(nimm);
    for (var k = 2; w.length < 3; k++) nimm(ans + k);
    return w;
  }
  return ablenker;
})();
