export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const method = request.method;
    const path = url.pathname;

    const cors = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, X-Player-Token, X-Admin-Pin',
      'Access-Control-Expose-Headers': NEUE_ANMELDUNG,
    };

    // Ohne Max-Age fragt der Browser vor jedem Abruf erneut um Erlaubnis.
    if (method === 'OPTIONS') return new Response(null, { headers: { ...cors, 'Access-Control-Max-Age': '7200' } });

    try {
      const res = await route(request, url, method, path, env);
      const headers = new Headers(res.headers);
      for (const [k, v] of Object.entries(cors)) headers.set(k, v);
      if (verlaengert.has(request)) headers.set(NEUE_ANMELDUNG, verlaengert.get(request));
      return new Response(res.body, { status: res.status, headers });
    } catch (err) {
      if (err.retryAfter) {
        return json({ error: err.message, retryAfter: err.retryAfter }, 429, { ...cors, 'Retry-After': String(err.retryAfter) });
      }
      const { message, code, status } = await kindFehlt(err, request, env);
      return json({ error: message, code }, status || 500, cors);
    }
  },
  // Zeitplan in wrangler.toml. Stündlich nur die Zähler mit Internet-Adressen, denn der tägliche Lauf liest
  // die großen Tabellen ganz.
  async scheduled(event, env) {
    if (event.cron === '17 * * * *') await alteZaehlerLoeschen(env, now()).run();
    else await raeumeAuf(env);
  },
};

// ── Utilities ─────────────────────────────────────────────────────────────

function uuid() {
  return crypto.randomUUID();
}

function now() {
  return Math.floor(Date.now() / 1000);
}

const fehler = (status, text, mehr) => Object.assign(new Error(text), { status, ...mehr });

async function hmac(secret, text) {
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text));
  return btoa(String.fromCharCode(...new Uint8Array(sig)));
}
function gleich(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

// Eine Anmeldung ist „Kind:Zeitpunkt in ms:Unterschrift“.
async function createToken(playerId, secret, zeit) {
  const msg = `${playerId}:${zeit}`;
  return `${msg}:${await hmac(secret, msg)}`;
}

const VORAUS_MS = 5 * 60000; // so viel darf die Uhr eines anderen Servers vorgehen
async function verifyToken(token, secret) {
  const [playerId, zeit, sig, ...rest] = (token || '').split(':');
  if (!sig || rest.length || !/^\d{1,15}$/.test(zeit)) return null;
  if (!gleich(sig, await hmac(secret, `${playerId}:${zeit}`))) return null;
  return Number(zeit) > Date.now() + VORAUS_MS ? null : { playerId, zeit: Number(zeit) };
}

async function getBody(request) {
  return request.json().catch(() => ({}));
}

function todayUTC() {
  return new Date().toISOString().split('T')[0];
}

// Montag und Sonntag der Woche, in der `datum` (YYYY-MM-DD, UTC) liegt; null bei ungültigem Datum.
function wocheVon(datum) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datum)) return null;
  const d = new Date(datum + 'T00:00:00Z');
  if (isNaN(d) || d.toISOString().slice(0, 10) !== datum) return null;
  const abMontag = (d.getUTCDay() + 6) % 7;
  const mo = new Date(d.getTime() - abMontag * 86400000);
  const so = new Date(mo.getTime() + 6 * 86400000);
  return { von: mo.toISOString().slice(0, 10), bis: so.toISOString().slice(0, 10) };
}

// ── Auth middleware ────────────────────────────────────────────────────────

// Übergang für ältere Apps: Vor dem Zeitpunkt in PHASE_B_AB (Phase A) gilt alles wie bei 2.17, danach
// kommt die Rangliste nur mit Anmeldung, und Anmeldungen laufen ab. Leer oder unlesbar: Phase A.
function phaseBSeit(env) {
  const m = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(Z|[+-]\d{2}:\d{2})$/.exec(env.PHASE_B_AB || '');
  if (!m) return null;
  const ortszeit = new Date(m[1] + 'Z'), ab = Date.parse(m[0]);
  // Einen Tag, den es nicht gibt, rechnet Date in den nächsten Monat um.
  if (isNaN(ortszeit) || isNaN(ab) || ortszeit.toISOString().slice(0, 19) !== m[1]) return null;
  return ab <= Date.now() ? ab : null;
}

// Anmeldungen gelten 90 Tage, solche von vor Phase B ab deren Beginn. Nutzt das Kind die Gruppe, bekommt
// es höchstens einmal am Tag eine neue (Kopfzeile X-Neue-Anmeldung). Die alte läuft normal aus.
const NEUE_ANMELDUNG = 'X-Neue-Anmeldung';
const ANMELDUNG_MS = 90 * 86400000, VERLAENGERN_NACH_MS = 86400000;
const verlaengert = new WeakMap(); // Anfrage → neue Anmeldung

// App 2.16 und 2.17 verwerfen eine Blitz-Runde bei 400 bis 499, bei 503 heben sie sie auf.
const anmeldungAbgelaufen = request => fehler(new URL(request.url).pathname === '/api/blitz-runden' ? 503 : 401,
  'Login expired', { code: 'anmeldung_abgelaufen' });

const kindGeloescht = () => fehler(404, 'Player not found', { code: 'kind_geloescht' });

// Die Reihenfolge ist festgelegt: Unterschrift, Kind vorhanden, durch „Neue PIN“ beendet, Alter.
async function requirePlayer(request, env) {
  if (!env.TOKEN_SECRET) throw einrichtungsFehler();
  const beginn = Date.now();
  const anmeldung = await verifyToken(request.headers.get('X-Player-Token'), env.TOKEN_SECRET);
  if (!anmeldung) throw fehler(401, 'Unauthorized');
  const player = await env.DB.prepare('SELECT id, group_id, anmeldung_ab FROM players WHERE id = ?').bind(anmeldung.playerId).first();
  if (!player) throw kindGeloescht();
  if (anmeldung.zeit < player.anmeldung_ab) throw anmeldungAbgelaufen(request);
  const phaseB = phaseBSeit(env);
  if (phaseB !== null && beginn - Math.max(anmeldung.zeit, phaseB) >= ANMELDUNG_MS) throw anmeldungAbgelaufen(request);
  if (beginn - anmeldung.zeit >= VERLAENGERN_NACH_MS) verlaengert.set(request, await neueAnmeldung(env, player, beginn));
  return player;
}
// Verschwindet das Kind, während seine Anfrage läuft, verhindert die Datenbank die Zeile. Mit 500 schickte die
// App ihr Ergebnis endlos nach.
async function kindFehlt(err, request, env) {
  if (!/FOREIGN KEY/.test(err.message) || !request.headers.get('X-Player-Token')) return err;
  return requirePlayer(request, env).then(() => fehler(404, 'Not found'), e => e);
}
// beginn: Zeitpunkt, bevor das Kind aus der Datenbank gelesen wurde. Setzt der Admin gleichzeitig eine
// neue PIN, ist die Anmeldung damit schon beendet. Sofort nach „Neue PIN“ gilt sie dagegen.
const neueAnmeldung = (env, player, beginn) =>
  createToken(player.id, env.TOKEN_SECRET, Math.max(beginn, player.anmeldung_ab || 0));

// ── PIN-Prüfwerte ─────────────────────────────────────────────────────────
// Die App schickt den SHA-256-Wert der PIN. Früher stand er so in der Datenbank (pin_hash, admin_pin_hash);
// bei 10.000 PINs verrät er die PIN. Jetzt steht in pin_wert ein HMAC mit PIN_SECRET und Zufallswert je Zeile.
// Der alte Wert bleibt für den Rückweg zum Server von 2.17 stehen, bis ihn jemand mit der Master-PIN leert.
const einrichtungsFehler = () => fehler(500, 'Server is not set up correctly');
const KONTROLLTEXT = 'kontrolle';

// Vor jedem Zählen und Vergleichen einer PIN. true: Es gibt neue Prüfwerte, und PIN_SECRET ist das richtige.
// false: Die Datenbank ist noch nicht umgestellt. Ein falsches Geheimnis sähe sonst aus wie lauter falsche PINs.
async function pruefePinStand(env) {
  if (!env.TOKEN_SECRET) throw einrichtungsFehler();
  // Ein Befehl für beides: Die Umstellung kann so nicht dazwischen beginnen.
  const { kontrolle, neue } = await env.DB.prepare(
    `SELECT (SELECT wert FROM einstellungen WHERE name = 'pin_kontrolle') AS kontrolle,
       EXISTS (SELECT 1 FROM players WHERE pin_wert IS NOT NULL)
       OR EXISTS (SELECT 1 FROM groups WHERE pin_wert IS NOT NULL) AS neue`
  ).first();
  if (kontrolle === null) {
    if (neue) throw einrichtungsFehler();
    return false;
  }
  if (!env.PIN_SECRET || !gleich(kontrolle, await hmac(env.PIN_SECRET, KONTROLLTEXT))) throw einrichtungsFehler();
  return true;
}
async function pinWert(env, altwert, zufall = uuid()) {
  if (!env.PIN_SECRET) throw einrichtungsFehler();
  return `${zufall}:${await hmac(env.PIN_SECRET, `${zufall}:${altwert}`)}`;
}
// Hat die Zeile einen neuen Wert, zählt nur er. Ein leerer alter Wert passt nie.
async function pinPasst(env, neu, alt, eingabe) {
  if (typeof eingabe !== 'string' || !eingabe) return false;
  if (neu !== null) return gleich(neu, await pinWert(env, eingabe, neu.split(':')[0]));
  return gleich(alt, eingabe);
}
// Alter Wert beim Schreiben, zusammen mit dem neuen ?neu. Leer, sobald die alten Werte geleert sind.
const altwertSql = (neu, alt) => `CASE WHEN ${neu} IS NOT NULL
  AND EXISTS (SELECT 1 FROM einstellungen WHERE name = 'pin_alt_geleert') THEN '' ELSE ${alt} END`;

const PORTION = 20; // Cloudflare erlaubt im freien Tarif 50 Datenbankbefehle je Aufruf
const FEHLEN_SQL = `(SELECT COUNT(*) FROM players WHERE pin_wert IS NULL)
  + (SELECT COUNT(*) FROM groups WHERE pin_wert IS NULL)`;
const pinWerteFehlen = async env => (await env.DB.prepare(`SELECT ${FEHLEN_SQL} AS n`).first()).n;

// Stellt eine Portion um und meldet, wie viele Zeilen noch fehlen. So oft aufrufen, bis es 0 sind.
async function handlePinUmstellung(request, env) {
  if (!env.PIN_SECRET) throw einrichtungsFehler();
  await requireMaster(request, env);
  await env.DB.prepare("INSERT INTO einstellungen (name, wert) VALUES ('pin_kontrolle', ?) ON CONFLICT(name) DO NOTHING")
    .bind(await hmac(env.PIN_SECRET, KONTROLLTEXT)).run();
  const zeilen = await env.DB.prepare(
    `SELECT 'players' AS tabelle, id, pin_hash AS alt FROM players WHERE pin_wert IS NULL
     UNION ALL SELECT 'groups', id, admin_pin_hash FROM groups WHERE pin_wert IS NULL LIMIT ?`
  ).bind(PORTION).all();
  // Setzt jemand gerade eine neue PIN, passt der gelesene alte Wert nicht mehr, und die Zeile bleibt stehen.
  const befehle = await Promise.all(zeilen.results.map(async z => env.DB.prepare(z.tabelle === 'players'
    ? 'UPDATE players SET pin_wert = ? WHERE id = ? AND pin_wert IS NULL AND pin_hash = ?'
    : 'UPDATE groups SET pin_wert = ? WHERE id = ? AND pin_wert IS NULL AND admin_pin_hash = ?'
  ).bind(await pinWert(env, z.alt), z.id, z.alt)));
  const ergebnis = befehle.length ? await env.DB.batch(befehle) : [];
  return json({ umgestellt: ergebnis.reduce((n, r) => n + r.meta.changes, 0), fehlen: await pinWerteFehlen(env) });
}

// Danach führt kein Weg mehr zum Server von 2.17 zurück. Alles in einer Transaktion.
async function handlePinAltwerteLeeren(request, env) {
  const umgestellt = await requireMaster(request, env);
  if (umgestellt) {
    const bedingung = `WHERE ${FEHLEN_SQL} = 0`;
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO einstellungen (name, wert) SELECT 'pin_alt_geleert', ? ${bedingung} ON CONFLICT(name) DO NOTHING`).bind(String(now())),
      env.DB.prepare(`UPDATE players SET pin_hash = '' ${bedingung}`),
      env.DB.prepare(`UPDATE groups SET admin_pin_hash = '' ${bedingung}`),
    ]);
  }
  const fehlen = await pinWerteFehlen(env);
  return umgestellt && !fehlen ? json({ geleert: true }) : json({ error: 'Not all PINs are converted yet', fehlen }, 409);
}

// ── Begrenzung falscher PIN-Versuche (16.12.2026) ─────────────────────────
// Alle PINs sind 4-stellig. Jeder Versuch wird VOR dem PIN-Vergleich atomar gezählt (ein
// SQL-Befehl), damit gleichzeitige Anfragen die Grenze nicht umgehen. Zähler:
// - Ziel je Adresse (Kind, Gruppen-Admin): 5 in 15 Minuten; so sperrt eine fremde Adresse das
//   Kind nicht aus;
// - Ziel über alle Adressen: 30 in einer Stunde (Raten von vielen Adressen); die Master-PIN
//   bleibt streng bei 5 in einer Stunde, auch wenn Fremde Marco damit eine Stunde aussperren;
// - Adresse: 20 in 15 Minuten, für alle PINs.
// Ein Fehlversuch an der Grenze sperrt für die Dauer des Fensters (429 mit Retry-After).
// Ein Erfolg löscht die Ziel-Zähler und nimmt den eigenen Versuch vom Adress-Zähler zurück.
const SPERR_REGELN = {
  ziel:   { max: 5,  fenster: 900 },
  master: { max: 5,  fenster: 3600 },
  global: { max: 30, fenster: 3600 },
  masterGlobal: { max: 5, fenster: 3600 }, // Master-PIN bleibt über alle Adressen streng
  ip:     { max: 20, fenster: 900 },
};
const LAENGSTES_FENSTER = Math.max(...Object.values(SPERR_REGELN).map(r => r.fenster));
function adresse(request) {
  return request.headers.get('CF-Connecting-IP') || 'unbekannt';
}
function sperrFehler(sekunden) {
  return Object.assign(new Error('Too many wrong PINs, try again later'), { status: 429, retryAfter: Math.max(1, sekunden) });
}
const alteZaehlerLoeschen = (env, t) =>
  env.DB.prepare('DELETE FROM fehlversuche WHERE gesperrt_bis <= ?1 AND seit <= ?1 - ?2').bind(t, LAENGSTES_FENSTER);
// zaehler: [{ k, regel }]. Zählt den Versuch für alle Schlüssel; wirft 429, wenn einer gesperrt
// oder über der Grenze ist. Liefert die Stände für fehlversuch().
async function versuch(env, zaehler) {
  const t = now();
  // Zeilen, deren längstes Fenster abgelaufen und die nicht gesperrt sind, wirken nicht mehr:
  // weg damit, sie enthalten Internet-Adressen (Befund 5 der Hilfeseite, Marco, 16.12.2026).
  await alteZaehlerLoeschen(env, t).run();
  const staende = [];
  for (const { k, regel } of zaehler) {
    const z = await env.DB.prepare(
      `INSERT INTO fehlversuche (schluessel, anzahl, seit, gesperrt_bis) VALUES (?1, 1, ?2, 0)
       ON CONFLICT(schluessel) DO UPDATE SET
         anzahl = CASE WHEN gesperrt_bis > ?2 THEN anzahl WHEN ?2 - seit < ?3 THEN anzahl + 1 ELSE 1 END,
         seit   = CASE WHEN gesperrt_bis > ?2 OR ?2 - seit < ?3 THEN seit ELSE ?2 END
       RETURNING anzahl, gesperrt_bis`
    ).bind(k, t, regel.fenster).first();
    staende.push({ k, regel, anzahl: z.anzahl });
    if (z.gesperrt_bis > t) throw sperrFehler(z.gesperrt_bis - t);
  }
  for (const st of staende) {
    if (st.anzahl > st.regel.max) {
      await sperren(env, st.k, st.regel);
      throw sperrFehler(st.regel.fenster);
    }
  }
  return staende;
}
async function sperren(env, k, regel) {
  const t = now();
  await env.DB.prepare('UPDATE fehlversuche SET anzahl = 0, seit = ?, gesperrt_bis = ? WHERE schluessel = ?')
    .bind(t, t + regel.fenster, k).run();
}
// Nach einem falschen Versuch: wer die Grenze erreicht hat, wird gesperrt.
async function fehlversuch(env, staende) {
  for (const st of staende) if (st.anzahl >= st.regel.max) await sperren(env, st.k, st.regel);
}
async function erfolg(env, ziel, ip) {
  for (const k of [schluesselPaar(ziel, ip), schluesselZiel(ziel)]) {
    await env.DB.prepare('DELETE FROM fehlversuche WHERE schluessel = ?').bind(k).run();
  }
  await env.DB.prepare('UPDATE fehlversuche SET anzahl = MAX(anzahl - 1, 0) WHERE schluessel = ?')
    .bind(schluesselIp(ip)).run();
}

// Falsche Gruppen-Codes: 40 in 15 Minuten je Adresse, dann 15 Minuten Sperre auch für richtige, sonst ließe
// sich weiter raten. Zählen und Nachschlagen laufen in einer Transaktion: So zählt ein richtiger Code nie,
// auch nicht vorübergehend, und gleichzeitige Anfragen kommen nicht über die Grenze.
const CODE_REGEL = { max: 40, fenster: 900 };
// Bei IPv6 gehört einem Anschluss meist ein ganzes /64-Netz: Nur die ersten 64 Bit zählen.
function netz(ip) {
  if (!ip.includes(':') || ip.includes('.')) return ip;
  const [vorn, hinten] = ip.split('::').map(t => (t ? t.split(':') : []));
  const alle = hinten ? [...vorn, ...Array(Math.max(0, 8 - vorn.length - hinten.length)).fill('0'), ...hinten] : vorn;
  return alle.slice(0, 4).map(t => parseInt(t, 16).toString(16)).join(':') + '::/64';
}
async function sucheGruppe(request, env, code) {
  const k = JSON.stringify(['codes', netz(adresse(request))]), t = now(), { max, fenster } = CODE_REGEL;
  const [, vorher, , , gruppe] = await env.DB.batch([
    alteZaehlerLoeschen(env, t),
    env.DB.prepare('SELECT gesperrt_bis FROM fehlversuche WHERE schluessel = ?').bind(k),
    env.DB.prepare(
      `INSERT INTO fehlversuche (schluessel, anzahl, seit, gesperrt_bis)
       SELECT ?1, 1, ?2, 0 WHERE NOT EXISTS (SELECT 1 FROM groups WHERE code = ?4)
       ON CONFLICT(schluessel) DO UPDATE SET
         anzahl = CASE WHEN ?2 - seit < ?3 THEN anzahl + 1 ELSE 1 END,
         seit   = CASE WHEN ?2 - seit < ?3 THEN seit ELSE ?2 END
       WHERE gesperrt_bis <= ?2`
    ).bind(k, t, fenster, code),
    env.DB.prepare('UPDATE fehlversuche SET anzahl = 0, seit = ?1, gesperrt_bis = ?1 + ?2 WHERE schluessel = ?3 AND anzahl >= ?4')
      .bind(t, fenster, k, max),
    env.DB.prepare('SELECT id, beitritt_zu FROM groups WHERE code = ?').bind(code),
  ]);
  const rest = (vorher.results[0]?.gesperrt_bis ?? 0) - t;
  if (rest > 0) throw fehler(429, 'Too many wrong group codes, try again later', { retryAfter: rest });
  return gruppe.results[0] ?? null;
}
// Die Gruppe des angemeldeten Kindes, wenn der Code zu ihr gehört, sonst null (auch ohne gültige Anmeldung).
async function eigeneGruppe(request, env, code) {
  if (!request.headers.get('X-Player-Token')) return null;
  try {
    const player = await requirePlayer(request, env);
    return await env.DB.prepare('SELECT id FROM groups WHERE id = ? AND code = ?').bind(player.group_id, code).first();
  } catch (e) {
    if (e.status) return null;
    throw e;
  }
}

// Schlüssel als JSON-Liste mit Art davor: kein Name oder Code kann so den Schlüssel eines
// anderen Zählers ergeben (ziel ist selbst eine Liste, z. B. ['spieler', 'TEST-01', 'Anna']).
const schluesselPaar = (ziel, ip) => JSON.stringify(['paar', ...ziel, ip]);
const schluesselZiel = (ziel) => JSON.stringify(['ziel', ...ziel]);
// Anfang aller „paar“-Schlüssel eines Ziels, bis vor die Adresse
const anfangPaar = (ziel) => JSON.stringify(['paar', ...ziel]).slice(0, -1) + ',';
// Alle Zähler eines Ziels. Nicht mit LIKE: „_“ ist im Spitznamen erlaubt und dort ein Platzhalter.
const zaehlerLoeschen = (env, ziel) =>
  env.DB.prepare('DELETE FROM fehlversuche WHERE schluessel = ?1 OR substr(schluessel, 1, length(?2)) = ?2')
    .bind(schluesselZiel(ziel), anfangPaar(ziel));
const schluesselIp   = (ip) => JSON.stringify(['ip', ip]);
function zaehlerFuer(ziel, ip, regel = SPERR_REGELN.ziel, globalRegel = SPERR_REGELN.global) {
  return [
    { k: schluesselPaar(ziel, ip), regel },
    { k: schluesselZiel(ziel), regel: globalRegel },
    { k: schluesselIp(ip), regel: SPERR_REGELN.ip },
  ];
}

async function requireAdmin(request, env, groupCode) {
  const adminPinHash = request.headers.get('X-Admin-Pin');
  if (!adminPinHash) throw Object.assign(new Error('Admin PIN required'), { status: 401 });
  await pruefePinStand(env);
  const code = groupCode.toUpperCase();
  const ziel = ['admin', code], ip = adresse(request);
  const staende = await versuch(env, zaehlerFuer(ziel, ip));
  const group = await env.DB.prepare('SELECT id, code, admin_pin_hash, pin_wert, name, beitritt_zu FROM groups WHERE code = ?')
    .bind(code).first();
  if (!group) {
    await fehlversuch(env, staende);
    throw Object.assign(new Error('Group not found'), { status: 404 });
  }
  if (!await pinPasst(env, group.pin_wert, group.admin_pin_hash, adminPinHash)) {
    await fehlversuch(env, staende);
    throw Object.assign(new Error('Invalid admin PIN'), { status: 403 });
  }
  await erfolg(env, ziel, ip);
  return group;
}

// ── Handlers ──────────────────────────────────────────────────────────────

// Für den Betreiber (15.12.2026): Die Admin-Seite schickt den SHA-256-Wert der Master-PIN als masterPinHash,
// der Server vergleicht mit dem Geheimwert MASTER_ADMIN_PIN_HASH. Fehlt er, geht nichts.
// Liefert, ob die PIN-Prüfwerte schon umgestellt sind.
async function requireMaster(request, env) {
  const { masterPinHash } = await getBody(request.clone());
  const umgestellt = await pruefePinStand(env);
  const master = env.MASTER_ADMIN_PIN_HASH, ip = adresse(request);
  const staende = await versuch(env, zaehlerFuer(['master'], ip, SPERR_REGELN.master, SPERR_REGELN.masterGlobal));
  if (!master || !gleich(String(masterPinHash ?? '').toLowerCase(), String(master).toLowerCase())) {
    await fehlversuch(env, staende);
    throw fehler(403, 'Master PIN required');
  }
  await erfolg(env, ['master'], ip);
  return umgestellt;
}

// Der Server würfelt den Code, die Person wählt höchstens den Anfang: IGEL-7KM4XP. Kein 0, O, 1, I.
const CODE_ZEICHEN = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 32 Zeichen: Jedes ist gleich wahrscheinlich
const zufallsCode = () => [...crypto.getRandomValues(new Uint8Array(6))].map(b => CODE_ZEICHEN[b % 32]).join('');
function codeAnfang(wunsch) {
  const umlaute = { Ä: 'AE', Ö: 'OE', Ü: 'UE' };
  return String(wunsch ?? '').normalize('NFC').toUpperCase().split('-')[0]
    .replace(/[ÄÖÜ]/g, u => umlaute[u]).replace(/[^A-Z0-9]/g, '').slice(0, 10);
}

async function handleCreateGroup(request, env) {
  const umgestellt = await requireMaster(request, env);
  // groupCode: Admin-Seite bis 2.17
  const { name, anfang, groupCode, adminPinHash } = await getBody(request);
  if (!name || !adminPinHash || typeof adminPinHash !== 'string') {
    return json({ error: 'name, adminPinHash required' }, 400);
  }
  const vorn = codeAnfang(anfang ?? groupCode);
  const id = uuid(), neu = umgestellt ? await pinWert(env, adminPinHash) : null;
  for (let i = 0; i < 5; i++) {
    const code = (vorn && vorn + '-') + zufallsCode();
    const r = await env.DB.prepare(
      `INSERT INTO groups (id, code, name, admin_pin_hash, created_at, pin_wert)
       VALUES (?1, ?2, ?3, ${altwertSql('?6', '?4')}, ?5, ?6) ON CONFLICT(code) DO NOTHING`
    ).bind(id, code, name, adminPinHash, now(), neu).run();
    if (r.meta.changes) return json({ id, code, name });
  }
  throw new Error('No free group code found');
}

// Spielernamen (15.12.2026): höchstens 20 Zeichen, keine Zeichen für HTML oder Code
// (< > " ' & ` und Steuerzeichen). Die Seiten setzen Namen zusätzlich geschützt ein.
const NAME_MAX = 20;
// Erlaubt-Liste (Sicherheitsprüfung 15.12.2026): Buchstaben (mit Akzenten direkt dahinter), Ziffern,
// Leerzeichen, . - _ und ganze Emoji. Unsichtbare oder leer aussehende Zeichen fallen so heraus,
// damit sich niemand mit einem gleich aussehenden Namen als anderes Kind ausgibt. Schreibweise NFC.
// Höchstens zwei Akzente je Buchstabe; unsichtbare Zeichen (Default_Ignorable, etwa Variantenwähler)
// sind nur innerhalb ganzer Emoji erlaubt (Sicherheitsprüfung 15.12.2026).
const NAME_ERLAUBT = /^(?:\p{RGI_Emoji}|\p{L}\p{M}{0,2}|\p{N}|[ ._\-])+$/v;
const NAME_UNSICHTBAR = /\p{Default_Ignorable_Code_Point}/v;
const EMOJI = /\p{RGI_Emoji}/gv;
const NAME_FUELLZEICHEN = /[\u115F\u1160\u3164\uFFA0]/; // Hangul-Füllzeichen zählen als Buchstaben, sind aber leer
function pruefeName(n) {
  if (typeof n !== 'string') return null;
  const t = n.normalize('NFC').trim().replace(/ {2,}/g, ' ');
  if (!t || [...t].length > NAME_MAX) return null;
  if (!NAME_ERLAUBT.test(t) || NAME_FUELLZEICHEN.test(t)) return null;
  if (NAME_UNSICHTBAR.test(t.replace(EMOJI, ''))) return null;
  return t;
}

async function handlePlayerJoin(request, env) {
  const body = await getBody(request);
  const { groupCode, pinHash } = body;
  if (!groupCode || !body.nickname || !pinHash || typeof pinHash !== 'string') {
    return json({ error: 'groupCode, nickname, pinHash required' }, 400);
  }
  const nickname = pruefeName(body.nickname);
  if (!nickname) return json({ error: `nickname: 1 to ${NAME_MAX} letters, digits, spaces, . - _ or emoji` }, 400);
  const umgestellt = await pruefePinStand(env);
  const code = String(groupCode).toUpperCase();
  const group = await sucheGruppe(request, env, code);
  if (!group) return json({ error: 'Group not found' }, 404);
  // Die App zeigt den Text an, auch schon 2.16.
  if (group.beitritt_zu) {
    return json({
      error: 'Diese Gruppe nimmt gerade niemanden auf. Frag die Person, von der du den Code hast.', code: 'beitritt_geschlossen',
    }, 403);
  }

  const id = uuid(), neu = umgestellt ? await pinWert(env, pinHash) : null;
  // Zuerst die Anmeldung: Scheitert sie, bleibt der Name frei.
  const token = await createToken(id, env.TOKEN_SECRET, Date.now());
  const r = await env.DB.prepare(
    `INSERT INTO players (id, group_id, nickname, pin_hash, created_at, pin_wert)
     VALUES (?1, ?2, ?3, ${altwertSql('?6', '?4')}, ?5, ?6) ON CONFLICT(group_id, nickname) DO NOTHING`
  ).bind(id, group.id, nickname, pinHash, now(), neu).run();
  if (!r.meta.changes) return json({ error: 'Nickname already taken in this group' }, 409);
  return json({ id, nickname, groupCode: code, token });
}

const zielKind = (code, nickname) => ['spieler', code, nickname];

async function handlePlayerAuth(request, env) {
  const body = await getBody(request);
  const { groupCode, pinHash } = body;
  if (!groupCode || typeof body.nickname !== 'string' || !pinHash) {
    return json({ error: 'groupCode, nickname, pinHash required' }, 400);
  }
  const nickname = body.nickname.normalize('NFC').trim().replace(/ {2,}/g, ' ');
  await pruefePinStand(env);
  const beginn = Date.now();
  const ziel = zielKind(groupCode.toUpperCase(), nickname), ip = adresse(request);
  const staende = await versuch(env, zaehlerFuer(ziel, ip));
  const group = await env.DB.prepare('SELECT id FROM groups WHERE code = ?')
    .bind(groupCode.toUpperCase()).first();
  if (!group) {
    await fehlversuch(env, staende);
    return json({ error: 'Group not found' }, 404);
  }

  const player = await env.DB.prepare(
    'SELECT id, pin_hash, pin_wert, anmeldung_ab FROM players WHERE group_id = ? AND nickname = ?'
  ).bind(group.id, nickname).first();
  if (!player || !await pinPasst(env, player.pin_wert, player.pin_hash, pinHash)) {
    await fehlversuch(env, staende);
    return json({ error: 'Invalid nickname or PIN' }, 401);
  }
  await erfolg(env, ziel, ip);

  const token = await neueAnmeldung(env, player, beginn);
  return json({ id: player.id, nickname, groupCode: groupCode.toUpperCase(), token });
}

// Alles zu einem Kind, für eine Transaktion. D1 prüft Fremdschlüssel, also zuerst alles, was auf das Kind zeigt.
function kindLoeschen(env, { id, code, nickname }) {
  return [
    ...['blitz_runden', 'session_events', 'progress_snapshots', 'scores'].map(t =>
      env.DB.prepare(`DELETE FROM ${t} WHERE player_id = ?`).bind(id)),
    env.DB.prepare('DELETE FROM direct_challenges WHERE challenger_id = ?1 OR challenged_id = ?1').bind(id),
    zaehlerLoeschen(env, zielKind(code, nickname)),
    env.DB.prepare('DELETE FROM players WHERE id = ?').bind(id),
  ];
}

// Ein Kind löscht sich selbst. Die Anmeldung allein genügt nicht, falsche PINs zählen wie beim Anmelden.
async function handleKindLoeschen(request, env) {
  const { id } = await requirePlayer(request, env);
  const { pinHash } = await getBody(request);
  if (!pinHash || typeof pinHash !== 'string') return json({ error: 'pinHash required' }, 400);
  await pruefePinStand(env);
  const kind = await env.DB.prepare(
    `SELECT p.id, p.nickname, p.pin_hash, p.pin_wert, g.code FROM players p JOIN groups g ON g.id = p.group_id WHERE p.id = ?`
  ).bind(id).first();
  if (!kind) throw kindGeloescht();
  const ziel = zielKind(kind.code, kind.nickname), ip = adresse(request);
  const staende = await versuch(env, zaehlerFuer(ziel, ip));
  if (!await pinPasst(env, kind.pin_wert, kind.pin_hash, pinHash)) {
    await fehlversuch(env, staende);
    return json({ error: 'Invalid PIN', code: 'pin_falsch' }, 403);
  }
  await erfolg(env, ziel, ip);
  await env.DB.batch(kindLoeschen(env, kind));
  verlaengert.delete(request);
  return json({ geloescht: true });
}

async function handleGetChallenge(request, url, env) {
  const groupCode = url.searchParams.get('group');
  if (!groupCode) return json({ error: 'group param required' }, 400);

  const code = groupCode.toUpperCase();
  const group = await eigeneGruppe(request, env, code) || await sucheGruppe(request, env, code);
  if (!group) return json({ error: 'Group not found' }, 404);

  const date = todayUTC();
  let challenge = await env.DB.prepare(
    'SELECT id, seed, reihen_config FROM challenges WHERE group_id = ? AND date = ?'
  ).bind(group.id, date).first();

  if (!challenge) {
    const seed = parseInt(date.replace(/-/g, ''), 10);
    const reihenConfig = JSON.stringify({ alleReihen: true, rechenart: 'mult' });
    const id = uuid();
    await env.DB.prepare(
      'INSERT INTO challenges (id, group_id, date, seed, reihen_config) VALUES (?, ?, ?, ?, ?)'
    ).bind(id, group.id, date, seed, reihenConfig).run();
    challenge = { id, seed, reihen_config: reihenConfig };
  }

  return json({
    challengeId: challenge.id,
    date,
    seed: challenge.seed,
    reihenConfig: JSON.parse(challenge.reihen_config),
  });
}

// Punkte und Aufgabenzahl: ganze, nicht negative Zahlen in plausibler Größe (16.12.2026).
function punkteGueltig(score, correctCount) {
  return Number.isInteger(score) && Number.isInteger(correctCount)
    && score >= 0 && correctCount >= 0 && score <= 30000 && correctCount <= 120;
}

async function handlePostScore(request, env) {
  const { id: playerId } = await requirePlayer(request, env);
  const { challengeId, score, correctCount, offlinePlayed } = await getBody(request);
  if (!challengeId || score == null || correctCount == null) {
    return json({ error: 'challengeId, score, correctCount required' }, 400);
  }
  if (!punkteGueltig(score, correctCount)) {
    return json({ error: 'Score implausible' }, 400);
  }

  const id = uuid();
  try {
    await env.DB.prepare(
      `INSERT INTO scores (id, player_id, challenge_id, score, correct_count, submitted_at, offline_played)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).bind(id, playerId, challengeId, score, correctCount, now(), offlinePlayed ? 1 : 0).run();
  } catch (e) {
    if (e.message.includes('UNIQUE')) {
      return json({ error: 'Score already submitted for today' }, 409);
    }
    throw e;
  }

  return json({ id, score, correctCount });
}

// Bereiche mit eigenem Blitz und eigener Rangliste (Trainer: Einmaleins, PAKET_BEREICHE).
const BLITZ_BEREICHE = ['einmaleins', 'plus', 'minus', 'quadrat', 'komma', 'brueche', 'dezimalbrueche'];

async function handlePostBlitzRunde(request, env) {
  const { id: playerId, group_id: groupId } = await requirePlayer(request, env);
  const { bereich, datum, score, correctCount, offlinePlayed, umfang } = await getBody(request);
  if (!BLITZ_BEREICHE.includes(bereich)) return json({ error: 'unknown bereich' }, 400);
  // Einmaleins nur mit dem ganzen 1×1 (Marco, 15.12.2026): klein = Reihen 1 bis 10, gross = bis 20.
  if (bereich === 'einmaleins' && !['klein', 'gross'].includes(umfang)) {
    return json({ error: "umfang must be 'klein' or 'gross'" }, 400);
  }
  if (typeof datum !== 'string' || !wocheVon(datum)) return json({ error: 'datum must be YYYY-MM-DD' }, 400);
  if (!Number.isInteger(correctCount) || !Number.isInteger(score)) {
    return json({ error: 'score, correctCount required' }, 400);
  }
  if (correctCount < 0 || score < 0 || correctCount > 120 || score > 30000) {
    return json({ error: 'Score implausible' }, 400);
  }
  const id = uuid();
  await env.DB.prepare(
    `INSERT INTO blitz_runden (id, player_id, group_id, bereich, datum, score, correct_count, submitted_at, offline_played, umfang)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(id, playerId, groupId, bereich, datum, score, correctCount, now(), offlinePlayed ? 1 : 0,
         bereich === 'einmaleins' ? umfang : null).run();
  return json({ id, bereich, score, correctCount });
}

// In Phase B nur für Kinder der Gruppe. Eine fremde und eine unbekannte Gruppe bekommen dieselbe Antwort.
async function gruppeDerRangliste(request, env, code) {
  if (request.headers.get('X-Admin-Pin')) return requireAdmin(request, env, code);
  if (phaseBSeit(env) === null) return await eigeneGruppe(request, env, code) || sucheGruppe(request, env, code);
  const player = await requirePlayer(request, env);
  const group = await env.DB.prepare('SELECT id FROM groups WHERE id = ? AND code = ?').bind(player.group_id, code).first();
  if (!group) throw fehler(403, 'Not your group');
  return group;
}

async function handleLeaderboard(request, url, path, env) {
  const groupCode = path.split('/api/leaderboard/')[1]?.toUpperCase();
  if (!groupCode) return json({ error: 'groupCode required' }, 400);

  const group = await gruppeDerRangliste(request, env, groupCode);
  if (!group) return json({ error: 'Group not found' }, 404);

  const date = url.searchParams.get('date') || todayUTC();

  if (url.searchParams.get('zeitraum') === 'woche') {
    // Blitz-Rangliste einer Woche (Montag bis Sonntag, UTC) je Bereich: jede Runde zählt,
    // je Kind steht die beste (meiste richtige Aufgaben, dann Punkte).
    const woche = wocheVon(date);
    if (!woche) return json({ error: 'date must be YYYY-MM-DD' }, 400);
    const bereich = url.searchParams.get('bereich') || 'einmaleins';
    if (!BLITZ_BEREICHE.includes(bereich)) return json({ error: 'unknown bereich' }, 400);
    // Einmaleins: nur Runden mit dem ganzen 1×1 (umfang gesetzt). Runden älterer App-Versionen
    // (Tages-Challenge, Tabelle scores) zählen nicht mehr, ihr Reihen-Umfang ist unbekannt.
    const best = await env.DB.prepare(`
      SELECT nickname, score, correct_count, offline_played, submitted_at, umfang FROM (
        SELECT p.nickname, r.score, r.correct_count, r.offline_played, r.submitted_at, r.umfang,
               ROW_NUMBER() OVER (PARTITION BY r.player_id
                 ORDER BY r.correct_count DESC, r.score DESC, r.submitted_at ASC) AS nr
        FROM blitz_runden r JOIN players p ON p.id = r.player_id
        WHERE r.bereich = ?1 AND r.group_id = ?2 AND r.datum BETWEEN ?3 AND ?4
          AND (r.bereich != 'einmaleins' OR r.umfang IS NOT NULL)
      ) WHERE nr = 1
      ORDER BY correct_count DESC, score DESC, submitted_at ASC
    `).bind(bereich, group.id, woche.von, woche.bis).all();
    return json({ von: woche.von, bis: woche.bis, bereich, groupCode, entries: best.results });
  }

  const rows = await env.DB.prepare(`
    SELECT p.nickname, s.score, s.correct_count, s.offline_played, s.submitted_at
    FROM scores s
    JOIN players p ON p.id = s.player_id
    JOIN challenges c ON c.id = s.challenge_id
    WHERE c.group_id = ? AND c.date = ?
    ORDER BY s.score DESC
  `).bind(group.id, date).all();

  return json({ date, groupCode, entries: rows.results });
}

async function handlePostProgress(request, env) {
  const { id: playerId } = await requirePlayer(request, env);
  const { reiheStats } = await getBody(request);
  if (!reiheStats || typeof reiheStats !== 'object') {
    return json({ error: 'reiheStats object required' }, 400);
  }

  const id = uuid();
  await env.DB.prepare(
    'INSERT INTO progress_snapshots (id, player_id, snapshotted_at, reihe_stats) VALUES (?, ?, ?, ?)'
  ).bind(id, playerId, now(), JSON.stringify(reiheStats)).run();

  return json({ id });
}

async function handlePostSession(request, env) {
  const { id: playerId } = await requirePlayer(request, env);
  const { gameMode, durationS } = await getBody(request);
  if (!gameMode || durationS == null) {
    return json({ error: 'gameMode, durationS required' }, 400);
  }
  if (!['blitz', 'turnier', 'training'].includes(gameMode)) {
    return json({ error: 'gameMode must be blitz, turnier, or training' }, 400);
  }

  const id = uuid();
  await env.DB.prepare(
    'INSERT INTO session_events (id, player_id, game_mode, duration_s, played_at) VALUES (?, ?, ?, ?, ?)'
  ).bind(id, playerId, gameMode, durationS, now()).run();

  return json({ id });
}

async function handleAdmin(request, url, path, method, env) {
  if (method === 'GET' && path.startsWith('/api/admin/group/')) {
    const code = path.split('/api/admin/group/')[1];
    const group = await requireAdmin(request, env, code);
    const players = await env.DB.prepare(
      'SELECT id, nickname, created_at FROM players WHERE group_id = ? ORDER BY created_at'
    ).bind(group.id).all();
    return json({ code: code.toUpperCase(), name: group.name, beitrittZu: !!group.beitritt_zu, players: players.results });
  }

  if (method === 'GET' && path.startsWith('/api/admin/players/')) {
    const code = path.split('/api/admin/players/')[1];
    const group = await requireAdmin(request, env, code);
    const sevenDaysAgo = now() - 7 * 24 * 3600;

    const players = await env.DB.prepare(
      'SELECT id, nickname FROM players WHERE group_id = ? ORDER BY nickname'
    ).bind(group.id).all();

    const result = [];
    for (const p of players.results) {
      const snap = await env.DB.prepare(
        'SELECT reihe_stats FROM progress_snapshots WHERE player_id = ? ORDER BY snapshotted_at DESC, rowid DESC LIMIT 1'
      ).bind(p.id).first();

      const sessions = await env.DB.prepare(
        `SELECT game_mode, SUM(duration_s) as total_s, COUNT(*) as count
         FROM session_events WHERE player_id = ? AND played_at > ?
         GROUP BY game_mode`
      ).bind(p.id, sevenDaysAgo).all();

      const thirtyDaysAgo = now() - 30 * 24 * 3600;
      const streakData = await env.DB.prepare(
        `SELECT COUNT(DISTINCT date(played_at, 'unixepoch')) as days
         FROM session_events WHERE player_id = ? AND played_at > ?`
      ).bind(p.id, thirtyDaysAgo).first();

      result.push({
        id: p.id,
        nickname: p.nickname,
        reiheStats: snap ? JSON.parse(snap.reihe_stats) : null,
        sessions7d: sessions.results,
        activeDays30d: streakData?.days ?? 0,
      });
    }
    return json({ players: result });
  }

  if (method === 'POST' && path.startsWith('/api/admin/beitritt/')) {
    const group = await requireAdmin(request, env, path.split('/api/admin/beitritt/')[1]);
    const { zu } = await getBody(request);
    if (typeof zu !== 'boolean') return json({ error: 'zu must be true or false' }, 400);
    await env.DB.prepare('UPDATE groups SET beitritt_zu = ? WHERE id = ?').bind(zu ? 1 : 0, group.id).run();
    return json({ beitrittZu: zu });
  }

  if (method === 'POST' && /^\/api\/admin\/players\/[^/]+\/pin$/.test(path)) return handleNeuePin(request, url, path, env);

  if (method === 'DELETE' && path.startsWith('/api/admin/group/')) {
    const code = path.split('/api/admin/group/')[1];
    if (!code) return json({ error: 'group code required' }, 400);
    return handleDeleteGroup(request, env, code);
  }

  if (method === 'DELETE' && path.startsWith('/api/admin/players/')) {
    const playerId = path.split('/api/admin/players/')[1];
    const code = url.searchParams.get('group');
    if (!code) return json({ error: 'group query param required for auth' }, 400);
    const group = await requireAdmin(request, env, code);
    // Nur Spieler der eigenen Gruppe (Admin-PIN gilt je Gruppe).
    const spieler = await env.DB.prepare('SELECT id, nickname FROM players WHERE id = ? AND group_id = ?')
      .bind(playerId, group.id).first();
    if (!spieler) return json({ error: 'Player not found' }, 404);
    await env.DB.batch(kindLoeschen(env, { ...spieler, code: group.code }));
    return json({ deleted: playerId });
  }

  if (method === 'DELETE' && path.startsWith('/api/admin/scores/')) {
    const code = path.split('/api/admin/scores/')[1];
    const group = await requireAdmin(request, env, code);
    const date = url.searchParams.get('date') || todayUTC();
    const runden = await env.DB.prepare(
      'DELETE FROM blitz_runden WHERE group_id = ? AND datum = ?'
    ).bind(group.id, date).run();
    let geloescht = runden.meta?.changes ?? 0;
    const challenge = await env.DB.prepare(
      'SELECT id FROM challenges WHERE group_id = ? AND date = ?'
    ).bind(group.id, date).first();
    if (challenge) {
      const result = await env.DB.prepare(
        'DELETE FROM scores WHERE challenge_id = ?'
      ).bind(challenge.id).run();
      geloescht += result.meta?.changes ?? 0;
    }
    return json({ deleted: geloescht, date });
  }

  return json({ error: 'Not Found' }, 404);
}

// „Neue PIN“ (G-18): Alle Anmeldungen des Kindes enden, eine Sperre nach falschen PINs ebenso.
// Die Grenze je Adresse bleibt, sonst ließe sie sich hiermit umgehen.
async function handleNeuePin(request, url, path, env) {
  const code = url.searchParams.get('group');
  if (!code) return json({ error: 'group query param required for auth' }, 400);
  const group = await requireAdmin(request, env, code);
  const { pinHash } = await getBody(request);
  if (typeof pinHash !== 'string' || !/^[0-9a-f]{64}$/.test(pinHash)) return json({ error: 'pinHash: SHA-256 as hex required' }, 400);
  const player = await env.DB.prepare('SELECT id, nickname FROM players WHERE id = ? AND group_id = ?')
    .bind(path.split('/')[4], group.id).first();
  if (!player) return json({ error: 'Player not found' }, 404);

  // Vor der Umstellung bleibt der neue Wert leer. Läuft sie gerade an, stellt der nächste Aufruf die Zeile um.
  const neu = await pruefePinStand(env) ? await pinWert(env, pinHash) : null;
  await env.DB.batch([
    env.DB.prepare(
      `UPDATE players SET pin_hash = ${altwertSql('?1', '?2')}, pin_wert = ?1,
         anmeldung_ab = MAX(?3, COALESCE(anmeldung_ab, 0)) + 1 WHERE id = ?4`
    ).bind(neu, pinHash, Date.now(), player.id),
    zaehlerLoeschen(env, zielKind(group.code, player.nickname)),
  ]);
  return json({ ok: true });
}

// ── Direct Challenges ─────────────────────────────────────────────────────

// Admin löscht die ganze Gruppe samt allen Spielern und Daten (admin.html „Gruppe löschen“).
// Admin-PIN der Gruppe genügt. Eine Transaktion: entweder alles weg oder nichts.
async function handleDeleteGroup(request, env, code) {
  const group = await requireAdmin(request, env, code);
  const g = group.id;
  const spielerDerGruppe = 'SELECT id FROM players WHERE group_id = ?';
  await env.DB.batch([
    env.DB.prepare('DELETE FROM blitz_runden WHERE group_id = ?').bind(g),
    env.DB.prepare(`DELETE FROM scores WHERE player_id IN (${spielerDerGruppe})
                    OR challenge_id IN (SELECT id FROM challenges WHERE group_id = ?)`).bind(g, g),
    env.DB.prepare(`DELETE FROM progress_snapshots WHERE player_id IN (${spielerDerGruppe})`).bind(g),
    env.DB.prepare(`DELETE FROM session_events WHERE player_id IN (${spielerDerGruppe})`).bind(g),
    env.DB.prepare('DELETE FROM direct_challenges WHERE group_id = ?').bind(g),
    env.DB.prepare('DELETE FROM challenges WHERE group_id = ?').bind(g),
    env.DB.prepare('DELETE FROM players WHERE group_id = ?').bind(g),
    env.DB.prepare('DELETE FROM groups WHERE id = ?').bind(g),
  ]);
  return json({ deleted: code.toUpperCase() });
}

async function handleGetGroupPlayers(request, env) {
  const player = await requirePlayer(request, env);
  const rows = await env.DB.prepare(
    'SELECT nickname FROM players WHERE group_id = ? AND id != ? ORDER BY nickname'
  ).bind(player.group_id, player.id).all();
  return json({ players: rows.results });
}

async function handleCreateDirectChallenge(request, env) {
  const player = await requirePlayer(request, env);
  const { challengedNickname, seed, seedDate, score, correctCount, reihenConfig } = await getBody(request);
  if (!challengedNickname || seed == null || !seedDate || score == null || correctCount == null) {
    return json({ error: 'challengedNickname, seed, seedDate, score, correctCount required' }, 400);
  }
  if (!punkteGueltig(score, correctCount)) {
    return json({ error: 'Score implausible' }, 400);
  }
  const challenged = await env.DB.prepare(
    'SELECT id FROM players WHERE group_id = ? AND nickname = ?'
  ).bind(player.group_id, challengedNickname).first();
  if (!challenged) return json({ error: 'Player not found in group' }, 404);
  if (challenged.id === player.id) return json({ error: 'Cannot challenge yourself' }, 400);

  const id = uuid(), jetzt = now();
  const configJson = JSON.stringify(reihenConfig || { alleReihen: true, rechenart: 'mult' });
  // Zählen und Anlegen in einem Befehl: Zwei gleichzeitige Anfragen kommen so nicht über die Grenze.
  const r = await env.DB.prepare(
    `INSERT INTO direct_challenges
     (id, group_id, challenger_id, challenged_id, seed, seed_date, reihen_config, challenger_score, challenger_correct, created_at)
     SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
     WHERE (SELECT COUNT(*) FROM direct_challenges
            WHERE challenger_id = ? AND challenged_id = ? AND status = 'pending' AND created_at > ?) < ?`
  ).bind(id, player.group_id, player.id, challenged.id, seed, seedDate, configJson, score, correctCount, jetzt,
    player.id, challenged.id, jetzt - OFFEN_FENSTER_S, OFFEN_MAX).run();
  if (!r.meta.changes) return json({ error: 'Too many open challenges' }, 409);
  return json({ id, status: 'pending' });
}
// Höchstens so viele offene Duelle gegen dasselbe Kind; ältere zählen nicht, damit niemand dauerhaft gesperrt ist.
const OFFEN_MAX = 3, OFFEN_FENSTER_S = 7 * 86400;

// Offene Duelle eines Kindes. ich: Spalte mit dem fragenden Kind, andere: mit dem Gegenüber
async function offeneDuelle(env, playerId, ich, andere) {
  const rows = await env.DB.prepare(
    `SELECT dc.id, dc.seed, dc.seed_date, dc.reihen_config, dc.challenger_score, dc.challenger_correct, dc.created_at,
            p.nickname AS ${andere}_nickname
     FROM direct_challenges dc
     JOIN players p ON p.id = dc.${andere}_id
     WHERE dc.${ich}_id = ? AND dc.status = 'pending'
     ORDER BY dc.created_at DESC`
  ).bind(playerId).all();
  // reihen_config ist JSON-Text, die App bekommt ein Objekt
  return (rows.results || []).map(c => ({
    ...c,
    reihen_config: JSON.parse(c.reihen_config || '{"alleReihen":true,"rechenart":"mult"}'),
  }));
}
const ausgehendeDuelle = (env, playerId) => offeneDuelle(env, playerId, 'challenger', 'challenged');
const eingehendeDuelle = (env, playerId) => offeneDuelle(env, playerId, 'challenged', 'challenger');

// Bis App 2.17; neuere Apps fragen /api/challenges/stand.
async function handleGetOutgoingChallenges(request, env) {
  const player = await requirePlayer(request, env);
  return json({ challenges: await ausgehendeDuelle(env, player.id) });
}
async function handleGetPendingChallenges(request, env) {
  const player = await requirePlayer(request, env);
  return json({ challenges: await eingehendeDuelle(env, player.id) });
}

// Beendete Duelle, die das Kind gestartet hat: 14 Tage lang, ungesehene auch danach noch.
const ERGEBNIS_FENSTER_S = 14 * 86400, ERGEBNIS_MAX = 20;
async function duellErgebnisse(env, playerId) {
  const rows = await env.DB.prepare(
    `SELECT dc.id, dc.status, dc.responded_at, dc.gesehen_at, p.nickname AS challenged_nickname,
            dc.challenger_score, dc.challenger_correct, dc.challenged_score, dc.challenged_correct
     FROM direct_challenges dc
     JOIN players p ON p.id = dc.challenged_id
     WHERE dc.challenger_id = ? AND dc.status IN ('completed', 'declined')
       AND (dc.gesehen_at IS NULL OR dc.responded_at > ?)
     ORDER BY dc.responded_at DESC, dc.created_at DESC
     LIMIT ?`
  ).bind(playerId, now() - ERGEBNIS_FENSTER_S, ERGEBNIS_MAX).all();
  return (rows.results || []).map(d => {
    const e = {
      id: d.id, challenged_nickname: d.challenged_nickname, status: d.status,
      myCorrect: d.challenger_correct, myScore: d.challenger_score,
      responded_at: d.responded_at, neu: d.gesehen_at == null,
    };
    if (d.status === 'completed') {
      Object.assign(e, {
        result: duellAusgang(d.challenger_correct, d.challenger_score, d.challenged_correct, d.challenged_score),
        theirCorrect: d.challenged_correct, theirScore: d.challenged_score,
      });
    }
    return e;
  });
}
async function handleDuellStand(request, env) {
  const player = await requirePlayer(request, env);
  const [eingehend, ausgehend, ergebnisse] = await Promise.all(
    [eingehendeDuelle, ausgehendeDuelle, duellErgebnisse].map(f => f(env, player.id)));
  return json({ eingehend, ausgehend, ergebnisse });
}

async function handleDuelleGesehen(request, env) {
  const player = await requirePlayer(request, env);
  const { ids } = (await getBody(request)) || {};
  if (!Array.isArray(ids) || !ids.length || ids.length > 50 || !ids.every(id => typeof id === 'string')) {
    return json({ error: 'ids: 1 to 50 strings required' }, 400);
  }
  await env.DB.prepare(
    `UPDATE direct_challenges SET gesehen_at = ?
     WHERE challenger_id = ? AND status != 'pending' AND gesehen_at IS NULL AND id IN (${ids.map(() => '?').join(', ')})`
  ).bind(now(), player.id, ...ids).run();
  return json({ ok: true });
}

// Sieger nach richtigen Aufgaben, bei Gleichstand nach Punkten (Marco, 16.12.2026); aus Sicht des ersten Kindes
function duellAusgang(meineRichtig, meinePunkte, andereRichtig, anderePunkte) {
  const vergleich = (meineRichtig - andereRichtig) || (meinePunkte - anderePunkte);
  return vergleich > 0 ? 'won' : vergleich < 0 ? 'lost' : 'tied';
}
// code: So unterscheidet die App das vom 404, wenn es das angemeldete Kind nicht mehr gibt.
const duellBeendet = () => json({ error: 'Challenge not found or already completed', code: 'duell_beendet' }, 404);
const duellId = path => path.split('/')[3];

async function handleRespondToChallenge(request, path, env) {
  const player = await requirePlayer(request, env);
  const id = duellId(path);
  const { score, correctCount } = await getBody(request);
  if (score == null || correctCount == null) return json({ error: 'score, correctCount required' }, 400);
  if (!punkteGueltig(score, correctCount)) return json({ error: 'Score implausible' }, 400);

  const challenge = await env.DB.prepare(
    `SELECT dc.*, p.nickname AS challenger_nickname
     FROM direct_challenges dc
     JOIN players p ON p.id = dc.challenger_id
     WHERE dc.id = ? AND dc.challenged_id = ? AND dc.status = ?`
  ).bind(id, player.id, 'pending').first();
  if (!challenge) return duellBeendet();

  // Ein anderes Gerät kann das Duell seit der Abfrage oben gespielt oder abgelehnt haben.
  const r = await env.DB.prepare(
    `UPDATE direct_challenges
     SET challenged_score = ?, challenged_correct = ?, status = 'completed', responded_at = ?
     WHERE id = ? AND status = 'pending'`
  ).bind(score, correctCount, now(), id).run();
  if (!r.meta.changes) return duellBeendet();

  return json({
    result: duellAusgang(correctCount, score, challenge.challenger_correct, challenge.challenger_score),
    myScore: score,
    theirScore: challenge.challenger_score,
    myCorrect: correctCount,
    theirCorrect: challenge.challenger_correct,
    theirNickname: challenge.challenger_nickname,  // Bug 4: Empfänger-Sicht braucht Sender-Name
  });
}

async function handleDeclineChallenge(request, path, env) {
  const player = await requirePlayer(request, env);
  const r = await env.DB.prepare(
    `UPDATE direct_challenges SET status = 'declined', responded_at = ?
     WHERE id = ? AND challenged_id = ? AND status = 'pending'`
  ).bind(now(), duellId(path), player.id).run();
  return r.meta.changes ? json({ ok: true }) : duellBeendet();
}

// ── Aufbewahrungsfristen ──────────────────────────────────────────────────
// Spielzeiten 90 Tage, je Kind nur der neueste Lernstand, alles Übrige 12 Kalendermonate (Marco, 27.12.2026).
// Gerechnet wird in ganzen Tagen nach deutscher Zeit. Läuft eine Frist heute ab, sind die Daten heute weg.

const BERLIN = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' });
function berlinTag(ms) {
  const t = Object.fromEntries(BERLIN.formatToParts(ms).map(p => [p.type, p.value]));
  return `${t.year}-${t.month}-${t.day}`;
}
// Mitternacht in Deutschland liegt eine oder (Sommerzeit) zwei Stunden vor der in UTC. Ergebnis in Sekunden.
function berlinBeginn(tag) {
  const utc = Date.parse(tag + 'T00:00:00Z'), sommer = utc - 2 * 3600000;
  return (berlinTag(sommer) === tag ? sommer : utc - 3600000) / 1000;
}
// Der erste Tag, der noch bleibt. Für die Monate vom morgigen Tag aus zurück: So läuft auch der 29. Februar
// am letzten Tag des Zielmonats ab.
function ersterTag({ tage = 0, jahre = 0 }) {
  const d = new Date(berlinTag(Date.now()) + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + 1 - tage);
  d.setUTCFullYear(d.getUTCFullYear() - jahre);
  return d.toISOString().slice(0, 10);
}

async function raeumeAuf(env) {
  const jahr = ersterTag({ jahre: 1 }), seitJahr = berlinBeginn(jahr);
  const db = (sql, ...werte) => env.DB.prepare(sql).bind(...werte);
  const teile = {
    spielzeiten: db('DELETE FROM session_events WHERE played_at < ?', berlinBeginn(ersterTag({ tage: 90 }))),
    lernstand: db(`DELETE FROM progress_snapshots WHERE rowid IN (SELECT r FROM (
      SELECT rowid AS r, ROW_NUMBER() OVER (PARTITION BY player_id ORDER BY snapshotted_at DESC, rowid DESC) AS nr
      FROM progress_snapshots) WHERE nr > 1)`),
    // Das Spieldatum kommt vom Gerät und kann in der Zukunft liegen: Es zählt, was früher war.
    blitzrunden: db('DELETE FROM blitz_runden WHERE datum < ? OR submitted_at < ?', jahr, seitJahr),
    // offene ab dem Anlegen, beendete ab dem Ende
    duelle: db('DELETE FROM direct_challenges WHERE COALESCE(responded_at, created_at) < ?', seitJahr),
    tagesergebnisse: db('DELETE FROM scores WHERE submitted_at < ?', seitJahr),
    zaehler: alteZaehlerLoeschen(env, now()),
  };
  let gescheitert = null;
  for (const [name, befehl] of Object.entries(teile)) {
    try { await befehl.run(); }
    catch (e) { console.error(`Aufräumen, ${name}: ${e.message}`); gescheitert = e; }
  }
  if (gescheitert) throw gescheitert; // So zeigt Cloudflare den Lauf als gescheitert.
}

async function route(request, url, method, path, env) {
  if (method === 'POST' && path === '/api/groups')               return handleCreateGroup(request, env);
  if (method === 'POST' && path === '/api/players/join')         return handlePlayerJoin(request, env);
  if (method === 'POST' && path === '/api/players/auth')         return handlePlayerAuth(request, env);
  if (method === 'POST' && path === '/api/players/loeschen')     return handleKindLoeschen(request, env);
  if (method === 'GET'  && path === '/api/challenge/today')      return handleGetChallenge(request, url, env);
  if (method === 'POST' && path === '/api/scores')               return handlePostScore(request, env);
  if (method === 'POST' && path === '/api/blitz-runden') return handlePostBlitzRunde(request, env);
  if (method === 'GET'  && path.startsWith('/api/leaderboard/')) return handleLeaderboard(request, url, path, env);
  if (method === 'POST' && path === '/api/progress')                          return handlePostProgress(request, env);
  if (method === 'POST' && path === '/api/sessions')                          return handlePostSession(request, env);
  if (method === 'GET'  && path === '/api/players')                           return handleGetGroupPlayers(request, env);
  if (method === 'POST' && path === '/api/challenges')                        return handleCreateDirectChallenge(request, env);
  if (method === 'GET'  && path === '/api/challenges/pending')                return handleGetPendingChallenges(request, env);
  if (method === 'GET'  && path === '/api/challenges/outgoing')               return handleGetOutgoingChallenges(request, env);
  if (method === 'GET'  && path === '/api/challenges/stand')                  return handleDuellStand(request, env);
  if (method === 'POST' && path === '/api/challenges/gesehen')                return handleDuelleGesehen(request, env);
  if (method === 'POST' && /^\/api\/challenges\/[^/]+\/ablehnen$/.test(path)) return handleDeclineChallenge(request, path, env);
  if (method === 'POST' && path.startsWith('/api/challenges/') && path.endsWith('/respond')) return handleRespondToChallenge(request, path, env);
  if (method === 'POST' && path === '/api/admin/pin-umstellung')              return handlePinUmstellung(request, env);
  if (method === 'POST' && path === '/api/admin/pin-altwerte-leeren')         return handlePinAltwerteLeeren(request, env);
  if (path.startsWith('/api/admin/'))                                         return handleAdmin(request, url, path, method, env);
  return json({ error: 'Not Found' }, 404);
}

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...extraHeaders },
  });
}
