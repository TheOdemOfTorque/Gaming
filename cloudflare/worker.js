export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const method = request.method;
    const path = url.pathname;

    const cors = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, X-Player-Token, X-Admin-Pin, X-Verwaltung',
      'Access-Control-Expose-Headers': NEUE_ANMELDUNG,
    };

    // Ohne Max-Age fragt der Browser vor jedem Abruf erneut um Erlaubnis.
    if (method === 'OPTIONS') return new Response(null, { headers: { ...cors, 'Access-Control-Max-Age': '7200' } });

    // Pausenschalter für den Umzug der Datenbank (PAUSE in wrangler.toml): vor jeder Anmeldung und jedem Datenbankzugriff.
    // Den Text zeigt die App beim Beitreten und Anmelden. Blitz-Runden behält sie bei 503 und schickt sie später.
    if (env.PAUSE) return json({ error: 'Die Gruppen machen gerade Pause. Versuch es später nochmal.', code: 'pause' }, 503, cors);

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
      const e = err.status ? err : await kindFehlt(err, request, env);
      // Unerwartet, etwa von der Datenbank: Der Wortlaut geht nur ins Protokoll.
      if (!e.status) {
        console.error(`${method} ${path}: ${err.message}`);
        return json({ error: 'Internal error' }, 500, cors);
      }
      return json({ error: e.message, code: e.code, loeschtag: e.loeschtag }, e.status, cors);
    }
  },
  // Zeitplan in wrangler.toml. Stündlich nur die Zähler mit Internet-Adressen, denn der tägliche Lauf liest
  // die großen Tabellen ganz.
  async scheduled(event, env) {
    if (env.PAUSE) return; // Der nächste Lauf holt alles nach.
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
  return (await request.json().catch(() => null)) ?? {}; // „null“ ist gültiges JSON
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
// Ohne Gruppe gibt es keinen Namen und keine PIN zum Wiederanmelden, deshalb so lange, wie es das Kind höchstens gibt.
const ANMELDUNG_OHNE_GRUPPE_MS = 365 * 86400000;
// Merkt sich den Tag, für die Löschfrist von Kindern ohne Gruppe
const gemeldet = (env, id) => env.DB.prepare('UPDATE players SET zuletzt_at = ? WHERE id = ?').bind(now(), id);
const verlaengert = new WeakMap(); // Anfrage → neue Anmeldung

// App 2.16 und 2.17 verwerfen eine Blitz-Runde bei 400 bis 499, bei 503 heben sie sie auf.
const anmeldungAbgelaufen = request => fehler(new URL(request.url).pathname === '/api/blitz-runden' ? 503 : 401,
  'Login expired', { code: 'anmeldung_abgelaufen' });

const kindGeloescht = () => fehler(404, 'Player not found', { code: 'kind_geloescht' });

// Ohne Zustimmung der Eltern pausiert die Gruppe in Phase B: Der Server speichert nichts und antwortet überall mit
// 503 (App 2.16 und 2.17 heben die Runde dann auf), außer in den Adressen mit `ohneZustimmung`.
const TEXTFASSUNGEN = ['eltern-1']; // bekannte Texte der Seite „Für Eltern“
const zustimmungFehlt = async env =>
  fehler(503, 'Parental consent required', { code: 'zustimmung_fehlt', loeschtag: await loeschtag(env) });
const ohneZustimmungErlaubt = new WeakSet(); // Anfragen
// In Phase B sind pausierte Kinder für die anderen nicht da. p: Name der Tabelle players in der Abfrage
const nichtPausiert = (env, p = 'players') => (phaseBSeit(env) === null ? '' : `AND ${p}.zustimmung_at IS NOT NULL`);

// Technische Gruppe: Hier stehen Kinder ohne Gruppe und alle Duelle unter Freunden. Nach außen gibt es sie nicht,
// ihr Code gilt überall als unbekannt. Ihre Kinder kennen einander nicht und dürfen nur an Adressen mit `ohneGruppe`.
const RESERVIERTE_GRUPPE = 'reservierte-gruppe';
const nichtReserviert = spalte => `${spalte} != '${RESERVIERTE_GRUPPE}'`;
const ohneGruppe = player => player.group_id === RESERVIERTE_GRUPPE;
// Schalter FREUNDE_AUS in wrangler.toml. Ohne `code`, sonst meldete die App das Kind ab.
const freundeAus = () => fehler(503, 'Friends are switched off');

// Kind zur Anmeldung, bevor geprüft ist, was es darf. beginn: siehe neueAnmeldung
async function liesKind(request, env) {
  if (!env.TOKEN_SECRET) throw einrichtungsFehler();
  const beginn = Date.now();
  const anmeldung = await verifyToken(request.headers.get('X-Player-Token'), env.TOKEN_SECRET);
  if (!anmeldung) throw fehler(401, 'Unauthorized');
  const player = await env.DB.prepare('SELECT id, group_id, anmeldung_ab, anmeldung_ausser, zustimmung_at, freunde_zustimmung_at, zuletzt_at FROM players WHERE id = ?')
    .bind(anmeldung.playerId).first();
  if (!player) throw kindGeloescht();
  return { beginn, anmeldung, player };
}
const gelesen = new WeakMap(); // Anfrage → Ergebnis von liesKind aus route(), für die erste Prüfung

const geprueft = new WeakMap(); // Anfrage → angemeldetes Kind, damit die Datenbank nur einmal gefragt wird
function requirePlayer(request, env) {
  if (!geprueft.has(request)) geprueft.set(request, pruefeKind(request, env, gelesen.get(request)));
  return geprueft.get(request);
}
// Die Reihenfolge ist festgelegt: Unterschrift, Kind vorhanden, durch „Neue PIN“ oder „Neuer Eltern-Code“ beendet,
// Zustimmung, Alter. Ohne `stand` liest sie das Kind neu aus der Datenbank.
async function pruefeKind(request, env, stand = liesKind(request, env)) {
  const { beginn, anmeldung, player } = await stand;
  if (anmeldung.zeit < player.anmeldung_ab && anmeldung.zeit !== player.anmeldung_ausser) throw anmeldungAbgelaufen(request);
  // Die Antwort mit der neuen Anmeldung ist angekommen, die Ausnahme für die alte endet.
  if (player.anmeldung_ausser !== null && anmeldung.zeit >= player.anmeldung_ab) {
    await env.DB.prepare('UPDATE players SET anmeldung_ausser = NULL WHERE id = ? AND anmeldung_ab = ?').bind(player.id, player.anmeldung_ab).run();
  }
  const phaseB = phaseBSeit(env);
  if (phaseB !== null && player.zustimmung_at === null) {
    if (!ohneZustimmungErlaubt.has(request)) throw await zustimmungFehlt(env);
    return player; // Bis zur Zustimmung läuft die Anmeldung nicht ab und wird auch nicht verlängert.
  }
  if (ohneGruppe(player)) {
    if (beginn - anmeldung.zeit >= ANMELDUNG_OHNE_GRUPPE_MS) throw anmeldungAbgelaufen(request);
    if (player.zuletzt_at === null || deutscherTag(player.zuletzt_at) !== deutscherTag(now())) await gemeldet(env, player.id).run();
  } else if (phaseB !== null && beginn - Math.max(anmeldung.zeit, phaseB) >= ANMELDUNG_MS) throw anmeldungAbgelaufen(request);
  if (beginn - anmeldung.zeit >= VERLAENGERN_NACH_MS) verlaengert.set(request, await neueAnmeldung(env, player, beginn));
  return player;
}
// Verschwindet das Kind, während seine Anfrage läuft, verhindert die Datenbank die Zeile. Mit 500 schickte die
// App ihr Ergebnis endlos nach.
async function kindFehlt(err, request, env) {
  if (!/FOREIGN KEY/.test(err.message) || !request.headers.get('X-Player-Token')) return err;
  return pruefeKind(request, env).then(() => fehler(404, 'Not found'), e => e);
}
// beginn: Zeitpunkt, bevor das Kind aus der Datenbank gelesen wurde. Setzt der Admin gleichzeitig eine
// neue PIN, ist die Anmeldung damit schon beendet. Sofort nach „Neue PIN“ gilt sie dagegen.
const neueAnmeldung = (env, player, beginn) =>
  createToken(player.id, env.TOKEN_SECRET, Math.max(beginn, player.anmeldung_ab || 0));

// ── PIN-Prüfwerte ─────────────────────────────────────────────────────────
// Die App schickt den SHA-256-Wert der PIN. Früher stand er so in der Datenbank (pin_hash, admin_pin_hash);
// bei 10.000 PINs verrät er die PIN. Jetzt steht in pin_wert ein HMAC mit PIN_SECRET und Zufallswert je Zeile.
// Der alte Wert bleibt für den Rückweg zum vorigen Server stehen, bis ihn jemand mit der Master-PIN leert.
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
// Kinder ohne Gruppe und die technische Gruppe haben keine PIN.
const FEHLEN_SQL = `(SELECT COUNT(*) FROM players WHERE pin_wert IS NULL AND ${nichtReserviert('group_id')})
  + (SELECT COUNT(*) FROM groups WHERE pin_wert IS NULL AND ${nichtReserviert('id')})`;
const pinWerteFehlen = async env => (await env.DB.prepare(`SELECT ${FEHLEN_SQL} AS n`).first()).n;

// Stellt eine Portion um und meldet, wie viele Zeilen noch fehlen. So oft aufrufen, bis es 0 sind.
async function handlePinUmstellung(request, env) {
  if (!env.PIN_SECRET) throw einrichtungsFehler();
  await requireMasterOderPasswort(request, env);
  await env.DB.prepare("INSERT INTO einstellungen (name, wert) VALUES ('pin_kontrolle', ?) ON CONFLICT(name) DO NOTHING")
    .bind(await hmac(env.PIN_SECRET, KONTROLLTEXT)).run();
  const zeilen = await env.DB.prepare(
    `SELECT 'players' AS tabelle, id, pin_hash AS alt FROM players WHERE pin_wert IS NULL AND ${nichtReserviert('group_id')}
     UNION ALL SELECT 'groups', id, admin_pin_hash FROM groups WHERE pin_wert IS NULL AND ${nichtReserviert('id')} LIMIT ?`
  ).bind(PORTION).all();
  // Setzt jemand gerade eine neue PIN, passt der gelesene alte Wert nicht mehr, und die Zeile bleibt stehen.
  const befehle = await Promise.all(zeilen.results.map(async z => env.DB.prepare(z.tabelle === 'players'
    ? 'UPDATE players SET pin_wert = ? WHERE id = ? AND pin_wert IS NULL AND pin_hash = ?'
    : 'UPDATE groups SET pin_wert = ? WHERE id = ? AND pin_wert IS NULL AND admin_pin_hash = ?'
  ).bind(await pinWert(env, z.alt), z.id, z.alt)));
  const ergebnis = befehle.length ? await env.DB.batch(befehle) : [];
  return json({ umgestellt: ergebnis.reduce((n, r) => n + r.meta.changes, 0), fehlen: await pinWerteFehlen(env) });
}

// Danach führt kein Weg mehr zum vorigen Server zurück. Alles in einer Transaktion.
async function handlePinAltwerteLeeren(request, env) {
  const umgestellt = await requireMasterOderPasswort(request, env);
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
// Bei IPv6 gehört einem Anschluss meist ein ganzes /64-Netz: Nur die ersten 64 Bit zählen.
function netz(ip) {
  if (!ip.includes(':') || ip.includes('.')) return ip;
  const [vorn, hinten] = ip.split('::').map(t => (t ? t.split(':') : []));
  const alle = hinten ? [...vorn, ...Array(Math.max(0, 8 - vorn.length - hinten.length)).fill('0'), ...hinten] : vorn;
  return alle.slice(0, 4).map(t => parseInt(t, 16).toString(16)).join(':') + '::/64';
}
const adresse = request => netz(request.headers.get('CF-Connecting-IP') || 'unbekannt');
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

// Falsche Codes (Gruppe, Freunde, Eltern): 40 in 15 Minuten je Adresse, dann 15 Minuten Sperre auch für richtige,
// sonst ließe sich weiter raten. Zählen und Nachschlagen laufen in einer Transaktion: So zählt ein richtiger Code nie,
// auch nicht vorübergehend, und gleichzeitige Anfragen kommen nicht über die Grenze.
// zaehler: [{ k, max }], ist einer gesperrt, zählt keiner. treffer: SELECT mit ?1 für den Code
const CODES_FENSTER = 900, CODES_JE_ADRESSE = 40, CODES_JE_KIND = 10;
async function sucheCode(env, zaehler, treffer, wert) {
  const t = now(), schluessel = JSON.stringify(zaehler.map(z => z.k)), alle = 'schluessel IN (SELECT value FROM json_each(?1))';
  const [, vorher, ...rest] = await env.DB.batch([
    alteZaehlerLoeschen(env, t),
    env.DB.prepare(`SELECT MAX(gesperrt_bis) AS bis FROM fehlversuche WHERE ${alle}`).bind(schluessel),
    env.DB.prepare(
      `INSERT INTO fehlversuche (schluessel, anzahl, seit, gesperrt_bis)
       SELECT value, 1, ?2, 0 FROM json_each(?3)
       WHERE NOT EXISTS (${treffer}) AND NOT EXISTS (SELECT 1 FROM fehlversuche WHERE gesperrt_bis > ?2 AND schluessel IN (SELECT value FROM json_each(?3)))
       ON CONFLICT(schluessel) DO UPDATE SET
         anzahl = CASE WHEN ?2 - seit < ${CODES_FENSTER} THEN anzahl + 1 ELSE 1 END,
         seit   = CASE WHEN ?2 - seit < ${CODES_FENSTER} THEN seit ELSE ?2 END`
    ).bind(wert, t, schluessel),
    ...zaehler.map(({ k, max }) => env.DB.prepare(
      'UPDATE fehlversuche SET anzahl = 0, seit = ?1, gesperrt_bis = ?1 + ?2 WHERE schluessel = ?3 AND anzahl >= ?4'
    ).bind(t, CODES_FENSTER, k, max)),
    env.DB.prepare(treffer).bind(wert),
  ]);
  const gesperrt = (vorher.results[0].bis ?? 0) - t;
  if (gesperrt > 0) throw fehler(429, 'Too many wrong codes, try again later', { retryAfter: gesperrt });
  return rest.at(-1).results[0] ?? null;
}
const sucheGruppe = (request, env, code) => sucheCode(env, [{ k: JSON.stringify(['codes', adresse(request)]), max: CODES_JE_ADRESSE }],
  `SELECT id, beitritt_zu FROM groups WHERE code = ?1 AND ${nichtReserviert('id')}`, code);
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

// PIN einer Gruppe prüfen, mit Sperre. grund: was falsch war, nur für die alte Kopfzeile X-Admin-Pin.
async function pruefeAdminPin(env, code, pinHash, ip) {
  const ziel = ['admin', code.slice(0, 64)]; // der Code kommt von außen und landet in der Tabelle der Versuche
  await pruefePinStand(env);
  const staende = await versuch(env, zaehlerFuer(ziel, ip));
  const group = await gruppeZuCode(env, code);
  if (!group || !await pinPasst(env, group.pin_wert, group.admin_pin_hash, pinHash)) {
    await fehlversuch(env, staende);
    return { grund: group ? 'pin' : 'code' };
  }
  await erfolg(env, ziel, ip);
  return { group };
}
// Fehlt der Geheimwert, stimmt kein Passwort, auch kein leeres.
async function pruefeMasterPasswort(env, hash, ip) {
  const master = env.MASTER_ADMIN_PIN_HASH;
  const staende = await versuch(env, zaehlerFuer(['master'], ip, SPERR_REGELN.master, SPERR_REGELN.masterGlobal));
  if (!master || typeof hash !== 'string' || !gleich(hash.toLowerCase(), String(master).toLowerCase())) {
    await fehlversuch(env, staende);
    return false;
  }
  await erfolg(env, ['master'], ip);
  return true;
}
const gruppeZuCode = (env, code) =>
  env.DB.prepare(`SELECT id, code, admin_pin_hash, pin_wert, name, beitritt_zu FROM groups WHERE code = ? AND ${nichtReserviert('id')}`).bind(code).first();

// ── Anmeldung der Verwaltung (Admin-Seite, ADR-0004) ───────────────────────
// Die Seiten schicken PIN oder Passwort nur beim Anmelden. Danach weist sie die Kopfzeile X-Verwaltung aus:
// „Inhalt.Unterschrift“, 8 Stunden gültig. Der Inhalt nennt Art, Gruppe, Ablauf und einen Abdruck des
// Prüfwerts, damit ein Wechsel von PIN oder Passwort die Anmeldung sofort ungültig macht.
// Abfragen damit zählen nicht als Versuch. Anmeldungen von Kindern haben eine andere Form und passen hier nie.
const VERWALTUNG_MS = 8 * 3600000;
const base64url = bytes => alsUrl(btoa(String.fromCharCode(...bytes)));
const alsUrl = base64 => base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function unterschrift(env, zweck, text) {
  if (!env.TOKEN_SECRET) throw einrichtungsFehler();
  return alsUrl(await hmac(env.TOKEN_SECRET, `verwaltung|${zweck}|${text}`));
}
const abdruck = async (env, pruefwert) => (await unterschrift(env, 'abdruck', String(pruefwert).toLowerCase())).slice(0, 22);
// Nach der Umstellung zählt nur der neue Wert. Der alte ist irgendwann bei allen Gruppen leer.
const pruefwertDer = group => group.pin_wert ?? group.admin_pin_hash;

async function verwaltungsAnmeldung(env, art, pruefwert, gruppe) {
  const bis = Date.now() + VERWALTUNG_MS;
  const daten = { art, ...(gruppe ? { gruppe } : {}), bis, abdruck: await abdruck(env, pruefwert) };
  const inhalt = base64url(new TextEncoder().encode(JSON.stringify(daten)));
  return { anmeldung: `${inhalt}.${await unterschrift(env, 'anmeldung', inhalt)}`, bis };
}
const neuAnmelden = () => fehler(401, 'Sign in again');
const keinRecht = () => fehler(403, 'Not allowed');

// Liefert den Inhalt einer gültigen Anmeldung, sonst 401. Fragt die Datenbank nicht.
async function liesAnmeldung(env, text) {
  const teile = text.split('.');
  if (teile.length !== 2 || !gleich(teile[1], await unterschrift(env, 'anmeldung', teile[0]))) throw neuAnmelden();
  const daten = JSON.parse(atob(teile[0].replace(/-/g, '+').replace(/_/g, '/')));
  if (!(daten.bis > Date.now())) throw neuAnmelden();
  if (daten.art === 'master') {
    const master = env.MASTER_ADMIN_PIN_HASH;
    if (!master || !gleich(daten.abdruck, await abdruck(env, master))) throw neuAnmelden();
  }
  return daten;
}

// Darf die Anfrage an diese Gruppe? Ältere Seiten schicken noch X-Admin-Pin, dort zählt jeder Aufruf als Versuch.
async function requireAdmin(request, env, groupCode) {
  const code = groupCode.toUpperCase();
  const text = request.headers.get('X-Verwaltung');
  if (text) {
    const daten = await liesAnmeldung(env, text);
    await pruefePinStand(env);
    const group = await gruppeZuCode(env, code);
    if (daten.art === 'master') {
      if (!group) throw fehler(404, 'Group not found');
      return group;
    }
    // Fremde und unbekannte Gruppe: gleiche Antwort
    if (daten.art !== 'admin' || !group || group.id !== daten.gruppe) throw keinRecht();
    if (!gleich(daten.abdruck, await abdruck(env, pruefwertDer(group)))) throw neuAnmelden();
    return group;
  }
  const adminPinHash = request.headers.get('X-Admin-Pin');
  if (!adminPinHash) throw fehler(401, 'Admin PIN required');
  const { group, grund } = await pruefeAdminPin(env, code, adminPinHash, adresse(request));
  if (grund === 'code') throw fehler(404, 'Group not found');
  if (grund === 'pin') throw fehler(403, 'Invalid admin PIN');
  return group;
}
async function requireMaster(request, env) {
  const text = request.headers.get('X-Verwaltung');
  if (!text) throw fehler(401, 'Master sign-in required');
  if ((await liesAnmeldung(env, text)).art !== 'master') throw keinRecht();
  return pruefePinStand(env);
}

// Für Wege, die auch ohne Anmeldeseite gehen (Skript, ältere Admin-Seite): Anmeldung oder masterPinHash im Inhalt.
// Liefert, ob die PIN-Prüfwerte schon umgestellt sind.
async function requireMasterOderPasswort(request, env) {
  if (request.headers.get('X-Verwaltung')) return requireMaster(request, env);
  const umgestellt = await pruefePinStand(env), { masterPinHash } = (await getBody(request.clone())) || {};
  if (!await pruefeMasterPasswort(env, masterPinHash, adresse(request))) throw fehler(403, 'Master PIN required');
  return umgestellt;
}

async function handleSuperAnmelden(request, env) {
  const { masterPinHash } = (await getBody(request)) || {};
  await pruefePinStand(env); // vor dem Zählen: Fehlt ein Geheimwert, ist kein Versuch falsch
  if (!await pruefeMasterPasswort(env, masterPinHash, adresse(request))) return json({ error: 'Sign-in failed' }, 403);
  return json(await verwaltungsAnmeldung(env, 'master', env.MASTER_ADMIN_PIN_HASH));
}
// Unbekannter Code und falsche PIN: gleiche Antwort, beide zählen als Versuch
async function handleAdminAnmelden(request, env) {
  const { groupCode, pinHash } = (await getBody(request)) || {};
  const code = typeof groupCode === 'string' ? groupCode.trim().toUpperCase() : '';
  const { group } = await pruefeAdminPin(env, code, pinHash, adresse(request));
  if (!group) return json({ error: 'Sign-in failed' }, 403);
  return json({ ...await verwaltungsAnmeldung(env, 'admin', pruefwertDer(group), group.id), code: group.code, name: group.name });
}

// ── Handlers ──────────────────────────────────────────────────────────────

// Der Server würfelt den Code, die Person wählt höchstens den Anfang: IGEL-7KM4XP. Kein 0, O, 1, I.
const CODE_ZEICHEN = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 32 Zeichen: Jedes ist gleich wahrscheinlich
const zufallsCode = (laenge = 6) => [...crypto.getRandomValues(new Uint8Array(laenge))].map(b => CODE_ZEICHEN[b % 32]).join('');
function codeAnfang(wunsch) {
  const umlaute = { Ä: 'AE', Ö: 'OE', Ü: 'UE' };
  return String(wunsch ?? '').normalize('NFC').toUpperCase().split('-')[0]
    .replace(/[ÄÖÜ]/g, u => umlaute[u]).replace(/[^A-Z0-9]/g, '').slice(0, 10);
}

async function handleCreateGroup(request, env) {
  const umgestellt = await requireMasterOderPasswort(request, env);
  // groupCode: ältere Admin-Seiten
  const { name, anfang, groupCode, adminPinHash } = (await getBody(request)) || {};
  if (![name, adminPinHash].every(x => typeof x === 'string' && x.trim())) {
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
  if (!body.nickname || ![groupCode, pinHash].every(x => x && typeof x === 'string')) {
    return json({ error: 'groupCode, nickname, pinHash required' }, 400);
  }
  const fassung = TEXTFASSUNGEN.includes(body.zustimmung) ? body.zustimmung : null;
  // Eine Anmeldung zählt hier nur, wenn es das Kind noch gibt.
  const { player: bisher, beginn } = gelesen.has(request) ? await gelesen.get(request).catch(() => ({})) : {};
  // Ein Kind ohne Gruppe zieht um: Es behält Kennung, Freunde und Duelle. Mit `umzug` sagt die App, dass sie das will:
  // Dann entsteht nie ein neues Kind. Sonst kann die Anmeldung auch einem Geschwisterkind am selben Gerät gehören.
  // Als Beginn zählt der Beitritt: Sonst verriete „Dabei seit“ den Betreuenden, dass es vorher schon Freunde hatte.
  const umzug = !!bisher && ohneGruppe(bisher);
  if (umzug || body.umzug) await requirePlayer(request, env);
  // Diesen Text zeigen auch die Apps 2.16 und 2.17 an, die noch nicht nach der Zustimmung fragen.
  if (!fassung && (umzug || phaseBSeit(env) !== null)) {
    return json({ error: 'Bitte öffne Rechenheld neu, dann bekommst du die neue Version. Danach kannst du beitreten.' }, 403);
  }
  const nickname = pruefeName(body.nickname);
  if (!nickname) return json({ error: `nickname: 1 to ${NAME_MAX} letters, digits, spaces, . - _ or emoji` }, 400);
  const umgestellt = await pruefePinStand(env);
  const code = groupCode.toUpperCase();
  const group = await sucheGruppe(request, env, code);
  if (!group) return json({ error: 'Group not found' }, 404);
  if (body.umzug && !umzug) return schonBeigetreten(request, env, { group, code, nickname, pinHash });
  // Die App zeigt den Text an, auch schon 2.16.
  if (group.beitritt_zu) {
    return json({
      error: 'Diese Gruppe nimmt gerade niemanden auf. Frag die Person, von der du den Code hast.', code: 'beitritt_geschlossen',
    }, 403);
  }

  const neu = umgestellt ? await pinWert(env, pinHash) : null;
  if (umzug) {
    const token = await neueAnmeldung(env, bisher, beginn);
    const r = await env.DB.prepare(
      `UPDATE OR IGNORE players SET group_id = ?1, nickname = ?2, pin_hash = ${altwertSql('?4', '?3')}, pin_wert = ?4,
         zustimmung_at = ?5, zustimmung_fassung = ?6, created_at = ?5, anzeigename = NULL, eltern_code_wert = NULL, anmeldung_ausser = NULL, zuletzt_at = NULL
       WHERE id = ?7 AND group_id = '${RESERVIERTE_GRUPPE}'`
    ).bind(group.id, nickname, pinHash, neu, now(), fassung, bisher.id).run();
    if (!r.meta.changes) {
      const { player } = await liesKind(request, env); // inzwischen umgezogen oder gelöscht?
      return ohneGruppe(player) ? nameVergeben() : schonBeigetreten(request, env, { group, code, nickname, pinHash });
    }
    verlaengert.delete(request);
    return json({ id: bisher.id, nickname, groupCode: code, token });
  }
  const id = uuid();
  // Zuerst die Anmeldung: Scheitert sie, bleibt der Name frei.
  const token = await createToken(id, env.TOKEN_SECRET, Date.now());
  const r = await env.DB.prepare(
    `INSERT INTO players (id, group_id, nickname, pin_hash, created_at, pin_wert, zustimmung_at, zustimmung_fassung)
     VALUES (?1, ?2, ?3, ${altwertSql('?6', '?4')}, ?5, ?6, ?7, ?8) ON CONFLICT(group_id, nickname) DO NOTHING`
  ).bind(id, group.id, nickname, pinHash, now(), neu, fassung && now(), fassung).run();
  if (!r.meta.changes) return nameVergeben();
  return json({ id, nickname, groupCode: code, token });
}
const nameVergeben = () => json({ error: 'Nickname already taken in this group' }, 409);
// Kam die Antwort auf den Umzug nicht an, schickt die App ihn noch einmal. Mit Gruppe, Name und PIN dieses Kindes gelingt
// er, sonst soll es sich anmelden. Falsche PINs zählen wie beim Anmelden, sonst ließen sie sich hier raten.
async function schonBeigetreten(request, env, { group, code, nickname, pinHash }) {
  const { player, beginn } = await liesKind(request, env);
  const kind = await env.DB.prepare('SELECT id, nickname, pin_hash, pin_wert, anmeldung_ab FROM players WHERE id = ? AND group_id = ?')
    .bind(player.id, group.id).first();
  if (kind?.nickname !== nickname || !await pinStimmt(request, env, { ...kind, code }, pinHash)) {
    return json({ error: 'Already in a group, log in instead', code: 'schon_beigetreten' }, 409);
  }
  verlaengert.delete(request);
  return json({ id: kind.id, nickname, groupCode: code, token: await neueAnmeldung(env, kind, beginn) });
}

// Code und Name kommen von außen und landen in der Tabelle der Versuche.
const zielKind = (code, nickname) => ['spieler', code.slice(0, 64), nickname.slice(0, 64)];
// PIN eines angemeldeten Kindes prüfen. Falsche zählen wie beim Anmelden.
async function pinStimmt(request, env, kind, pinHash) {
  const ziel = zielKind(kind.code, kind.nickname), ip = adresse(request);
  const staende = await versuch(env, zaehlerFuer(ziel, ip));
  if (!await pinPasst(env, kind.pin_wert, kind.pin_hash, pinHash)) {
    await fehlversuch(env, staende);
    return false;
  }
  await erfolg(env, ziel, ip);
  return true;
}

async function handlePlayerAuth(request, env) {
  const body = await getBody(request);
  const { groupCode, pinHash } = body;
  if (![groupCode, body.nickname, pinHash].every(x => x && typeof x === 'string')) {
    return json({ error: 'groupCode, nickname, pinHash required' }, 400);
  }
  const nickname = body.nickname.normalize('NFC').trim().replace(/ {2,}/g, ' ');
  await pruefePinStand(env);
  const beginn = Date.now();
  const ziel = zielKind(groupCode.toUpperCase(), nickname), ip = adresse(request);
  const staende = await versuch(env, zaehlerFuer(ziel, ip));
  const group = await env.DB.prepare(`SELECT id FROM groups WHERE code = ? AND ${nichtReserviert('id')}`)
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

// Die Eltern stimmen für ein Kind zu, das schon in der Gruppe ist. Nur der Aufruf, der die Zustimmung einträgt,
// bekommt eine neue Anmeldung. Für jeden weiteren gelten die normalen Regeln, auch das Ablaufen.
async function handleZustimmung(request, env) {
  const player = await requirePlayer(request, env);
  const { beginn } = await gelesen.get(request);
  const { fassung } = await getBody(request);
  if (!TEXTFASSUNGEN.includes(fassung)) return json({ error: 'fassung: unknown' }, 400);
  const r = await env.DB.prepare(
    'UPDATE players SET zustimmung_at = ?, zustimmung_fassung = ? WHERE id = ? AND zustimmung_at IS NULL'
  ).bind(now(), fassung, player.id).run();
  if (r.meta.changes) verlaengert.set(request, await neueAnmeldung(env, player, beginn));
  else {
    await pruefeKind(request, env); // inzwischen zugestimmt oder gelöscht
    verlaengert.delete(request);
  }
  return json({ ok: true });
}

// Alles zu den Kindern, auf die die Bedingung zutrifft, für eine Transaktion. Jeder Befehl prüft sie selbst.
// D1 prüft Fremdschlüssel, also zuerst alles, was auf ein Kind zeigt.
function kinderLoeschen(env, bedingung, ...werte) {
  const kinder = `SELECT id FROM players WHERE ${bedingung}`;
  return [
    ...['blitz_runden', 'session_events', 'progress_snapshots', 'scores'].map(t => `DELETE FROM ${t} WHERE player_id IN (${kinder})`),
    `DELETE FROM direct_challenges WHERE challenger_id IN (${kinder}) OR challenged_id IN (${kinder})`,
    // Dieselben Schlüssel wie zielKind(), schluesselZiel() und anfangPaar(), hier aus der Datenbank gebaut
    `DELETE FROM fehlversuche WHERE EXISTS (
       SELECT 1 FROM (SELECT json_array('ziel', 'spieler', substr(g.code, 1, 64), substr(p.nickname, 1, 64)) AS ziel,
                             rtrim(json_array('paar', 'spieler', substr(g.code, 1, 64), substr(p.nickname, 1, 64)), ']') || ',' AS paar
                      FROM players p JOIN groups g ON g.id = p.group_id WHERE p.id IN (${kinder}))
       WHERE schluessel = ziel OR substr(schluessel, 1, length(paar)) = paar)`,
    // Wie schluesselFreundesCodes(). Freundschaften und Freundes-Codes löscht die Datenbank mit dem Kind.
    `DELETE FROM fehlversuche WHERE schluessel IN (SELECT json_array('freundes-codes', id) FROM players WHERE ${bedingung})`,
    `DELETE FROM players WHERE ${bedingung}`,
  ].map(sql => env.DB.prepare(sql).bind(...werte));
}

// Ein Kind löscht sich selbst. Die Anmeldung allein genügt nicht, falsche PINs zählen wie beim Anmelden.
async function handleKindLoeschen(request, env) {
  const { id } = await requirePlayer(request, env);
  await verlangePin(request, env, id);
  await env.DB.batch(kinderLoeschen(env, 'id = ?1', id));
  verlaengert.delete(request);
  return json({ geloescht: true });
}
async function verlangePin(request, env, id) {
  const { pinHash } = await getBody(request);
  if (!pinHash || typeof pinHash !== 'string') throw fehler(400, 'pinHash required');
  await pruefePinStand(env);
  const kind = await env.DB.prepare(
    `SELECT p.id, p.nickname, p.pin_hash, p.pin_wert, g.code FROM players p JOIN groups g ON g.id = p.group_id WHERE p.id = ?`
  ).bind(id).first();
  if (!kind) throw kindGeloescht();
  if (!await pinStimmt(request, env, kind, pinHash)) throw fehler(403, 'Invalid PIN', { code: 'pin_falsch' });
}

// ── Freundes-Code ─────────────────────────────────────────────────────────
// Freunde sind je Paar eine Zeile. Über einen Freund erfährt ein Kind nur Spitzname, Datum und gemeinsame Duelle,
// nie Kennung, Gruppe oder weitere Freunde. Nach außen zählt die Kennung der Freundschaft.
const FREUNDE_FASSUNGEN = ['freunde-1']; // bekannte Texte der Seite „Für Eltern“ zu Freunden
const FREUNDE_MAX = 20;
// p: Name der Tabelle players in der Abfrage. Ohne Gruppe steht der Spitzname in anzeigename.
const spitzname = p => `COALESCE(${p}.anzeigename, ${p}.nickname)`;
// Das andere Kind einer Freundschaft f, von ?1 aus gesehen
const FREUND_VON_1 = 'CASE WHEN f.a_id = ?1 THEN f.b_id ELSE f.a_id END';

function pruefeFreunde(player) {
  if (player.freunde_zustimmung_at === null) throw fehler(403, 'Parental consent for friends required', { code: 'freunde_zustimmung_fehlt' });
  return player;
}
const requireFreunde = async (request, env) => pruefeFreunde(await requirePlayer(request, env));

// Codes liegen nur als Prüfwert in der Datenbank. Beim Eintippen zählen Groß und Klein, Leerzeichen und Striche nicht.
async function codeWert(env, zweck, code) {
  if (!env.PIN_SECRET) throw einrichtungsFehler();
  await pruefePinStand(env); // Mit falschem Geheimnis gälte sonst jeder Code als falsch.
  const zeichen = typeof code === 'string' ? code.slice(0, 200).toUpperCase().replace(/[^A-Z0-9]/g, '') : '';
  return hmac(env.PIN_SECRET, `${zweck}|${zeichen}`);
}
const neuerElternCode = async env => {
  const elternCode = zufallsCode(16);
  return { elternCode, wert: await codeWert(env, 'eltern-code', elternCode) };
};
const schluesselFreundesCodes = id => JSON.stringify(['freundes-codes', id]);

// Neue Kinder: 40 in 24 Stunden je Adresse, ab dem ersten gerechnet. gesperrt_bis steht hier von Anfang an auf dem
// Ende, damit das Aufräumen den Zähler so lange stehen lässt.
const NEUE_KINDER_MAX = 40, NEUE_KINDER_FENSTER = 86400;
async function zaehleNeuesKind(request, env) {
  const t = now();
  const z = await env.DB.prepare(
    `INSERT INTO fehlversuche (schluessel, anzahl, seit, gesperrt_bis) VALUES (?1, 1, ?2, ?2 + ?3)
     ON CONFLICT(schluessel) DO UPDATE SET
       anzahl       = CASE WHEN gesperrt_bis > ?2 THEN anzahl + 1 ELSE 1 END,
       seit         = CASE WHEN gesperrt_bis > ?2 THEN seit ELSE ?2 END,
       gesperrt_bis = CASE WHEN gesperrt_bis > ?2 THEN gesperrt_bis ELSE ?2 + ?3 END
     RETURNING anzahl, gesperrt_bis`
  ).bind(JSON.stringify(['neue-kinder', adresse(request)]), t, NEUE_KINDER_FENSTER).first();
  if (z.anzahl > NEUE_KINDER_MAX) throw fehler(429, 'Too many new children, try again later', { retryAfter: z.gesperrt_bis - t });
}

// Legt ein Kind ohne Gruppe an. Kam die Antwort nicht an, schickt das Gerät dieselbe Kennung noch einmal und bekommt
// dasselbe Kind mit neuem Eltern-Code. Das geht nur, bis sich das Kind gemeldet hat, und höchstens 24 Stunden.
async function handleFreundeKind(request, env) {
  const body = (await getBody(request)) || {}, { zustimmung, kennung } = body;
  if (!FREUNDE_FASSUNGEN.includes(zustimmung)) return json({ error: 'zustimmung: unknown' }, 400);
  if (typeof kennung !== 'string' || !DUELL_ID.test(kennung)) return json({ error: 'kennung: UUID required' }, 400);
  const nickname = pruefeName(body.nickname);
  if (!nickname) return json({ error: `nickname: 1 to ${NAME_MAX} letters, digits, spaces, . - _ or emoji` }, 400);
  const beginn = Date.now(), t = now(), { elternCode, wert } = await neuerElternCode(env);
  await zaehleNeuesKind(request, env);
  const geraet = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(kennung)))].map(b => b.toString(16).padStart(2, '0')).join('');
  const kind = await env.DB.prepare(
    `INSERT INTO players (id, group_id, nickname, anzeigename, pin_hash, created_at, zustimmung_at, zustimmung_fassung,
                          freunde_zustimmung_at, freunde_fassung, eltern_code_wert, geraet_wert)
     VALUES (?1, '${RESERVIERTE_GRUPPE}', ?2, ?3, '', ?4, ?4, ?5, ?4, ?5, ?6, ?7)
     ON CONFLICT(geraet_wert) DO UPDATE SET eltern_code_wert = excluded.eltern_code_wert
       WHERE zuletzt_at IS NULL AND created_at > ?4 - 86400 AND group_id = '${RESERVIERTE_GRUPPE}'
     RETURNING id, anzeigename, anmeldung_ab`
  ).bind(uuid(), uuid(), nickname, t, zustimmung, wert, geraet).first();
  if (!kind) return json({ error: 'kennung already used', code: 'kennung_verbraucht' }, 409);
  return json({ id: kind.id, nickname: kind.anzeigename, token: await neueAnmeldung(env, kind, beginn), elternCode });
}

async function handleFreundeZustimmung(request, env) {
  const player = await requirePlayer(request, env), { fassung } = (await getBody(request)) || {};
  if (!FREUNDE_FASSUNGEN.includes(fassung)) return json({ error: 'fassung: unknown' }, 400);
  await env.DB.prepare('UPDATE players SET freunde_zustimmung_at = ?, freunde_fassung = ? WHERE id = ? AND freunde_zustimmung_at IS NULL')
    .bind(now(), fassung, player.id).run();
  return json({ ok: true });
}

async function handleFreundeAnmelden(request, env) {
  const { elternCode } = (await getBody(request)) || {}, beginn = Date.now();
  const kind = await sucheCode(env, [{ k: JSON.stringify(['eltern-codes', adresse(request)]), max: CODES_JE_ADRESSE }],
    `SELECT id, anzeigename, anmeldung_ab FROM players WHERE eltern_code_wert = ?1 AND group_id = '${RESERVIERTE_GRUPPE}'`,
    await codeWert(env, 'eltern-code', elternCode));
  if (!kind) return json({ error: 'Invalid code', code: 'eltern_code_ungueltig' }, 401);
  await gemeldet(env, kind.id).run();
  return json({ id: kind.id, nickname: kind.anzeigename, token: await neueAnmeldung(env, kind, beginn) });
}

// Der alte Eltern-Code und alle anderen Anmeldungen enden. Die eigene bisherige gilt weiter: Käme die Antwort nicht an,
// hätte sonst niemand mehr eine gültige Anmeldung oder einen Code.
async function handleElternCode(request, env) {
  const player = await requirePlayer(request, env);
  if (!ohneGruppe(player)) return json({ error: 'Only without a group', code: 'nur_ohne_gruppe' }, 403);
  const { elternCode, wert } = await neuerElternCode(env), { anmeldung } = await gelesen.get(request);
  const kind = await env.DB.prepare(
    `UPDATE players SET eltern_code_wert = ?1, anmeldung_ausser = ?2, anmeldung_ab = MAX(?3, COALESCE(anmeldung_ab, 0)) + 1
     WHERE id = ?4 AND group_id = '${RESERVIERTE_GRUPPE}' AND anmeldung_ab IS ?5 RETURNING id, anmeldung_ab`
  ).bind(wert, anmeldung.zeit, Date.now(), player.id, player.anmeldung_ab).first();
  if (!kind) return json({ error: 'Changed meanwhile, try again' }, 409);
  verlaengert.delete(request); // vor dem Erneuern ausgestellt, also schon beendet
  return json({ elternCode, token: await neueAnmeldung(env, kind, 0) });
}

async function handleFreunde(request, env) {
  const player = await requireFreunde(request, env), { id } = player;
  const [freunde, code] = (await env.DB.batch([
    env.DB.prepare(
      `SELECT f.id, ${spitzname('p')} AS nickname, f.created_at AS seit, f.neu_fuer FROM freundschaften f JOIN players p ON p.id = ${FREUND_VON_1}
       WHERE ?1 IN (f.a_id, f.b_id) ${nichtPausiert(env, 'p')} ORDER BY nickname, f.created_at, f.id`
    ).bind(id),
    env.DB.prepare('SELECT gueltig_bis FROM freundes_codes WHERE player_id = ? AND gueltig_bis > ?').bind(id, now()),
  ])).map(e => e.results);
  // inGruppe: So erfährt ein zweites Gerät, dass das Kind beigetreten ist und der Eltern-Code nicht mehr gilt.
  return json({ inGruppe: !ohneGruppe(player), freunde: freunde.map(({ neu_fuer, ...f }) => ({ ...f, neu: neu_fuer === id })), codeGiltBis: code[0]?.gueltig_bis ?? null });
}

const FREUNDES_CODE_S = 86400;
async function handleFreundesCode(request, env) {
  const { id } = await requireFreunde(request, env), code = zufallsCode(8), gueltigBis = now() + FREUNDES_CODE_S;
  const r = await env.DB.prepare(
    `INSERT INTO freundes_codes (player_id, wert, gueltig_bis) SELECT id, ?2, ?3 FROM players WHERE id = ?1 AND freunde_zustimmung_at IS NOT NULL
     ON CONFLICT(player_id) DO UPDATE SET wert = excluded.wert, gueltig_bis = excluded.gueltig_bis`
  ).bind(id, await codeWert(env, 'freundes-code', code), gueltigBis).run();
  if (!r.meta.changes) pruefeFreunde(await pruefeKind(request, env)); // inzwischen ausgeschaltet oder gelöscht
  return json({ code, gueltigBis });
}

async function handleEinloesen(request, env) {
  let ich = await requireFreunde(request, env);
  const { code } = (await getBody(request)) || {}, wert = await codeWert(env, 'freundes-code', code);
  const zaehler = [{ k: schluesselFreundesCodes(ich.id), max: CODES_JE_KIND }, { k: JSON.stringify(['freundes-codes-adresse', adresse(request)]), max: CODES_JE_ADRESSE }];
  const gueltig = `SELECT p.id, ${spitzname('p')} AS nickname FROM freundes_codes c JOIN players p ON p.id = c.player_id
    WHERE c.wert = ?1 AND c.gueltig_bis > ${now()} AND p.freunde_zustimmung_at IS NOT NULL ${nichtPausiert(env, 'p')}`;
  const anzahl = k => `(SELECT COUNT(*) FROM freundschaften WHERE ${k} IN (a_id, b_id))`;
  // Ändert sich zwischen Prüfen und Eintragen etwas, geht es von vorn los und nennt dann den Grund.
  for (let i = 0; i < 3; i++) {
    if (i) ich = pruefeFreunde(await pruefeKind(request, env));
    const freund = await sucheCode(env, zaehler, gueltig, wert);
    // Falsch, abgelaufen, benutzt oder ersetzt: immer dieselbe Antwort
    if (!freund) return json({ error: 'Invalid code', code: 'code_ungueltig' }, 404);
    if (freund.id === ich.id) return json({ error: 'Your own code', code: 'eigener_code' }, 409);
    const [a, b] = [ich.id, freund.id].sort();
    const stand = await env.DB.prepare(
      `SELECT EXISTS (SELECT 1 FROM freundschaften WHERE a_id = ?1 AND b_id = ?2) AS schon, MAX(${anzahl('?1')}, ${anzahl('?2')}) AS anzahl`
    ).bind(a, b).first();
    if (stand.schon) return json({ error: 'Already friends', code: 'schon_befreundet' }, 409);
    if (stand.anzahl >= FREUNDE_MAX) return json({ error: 'Too many friends', code: 'liste_voll' }, 409);
    const id = uuid(), seit = now();
    const [neu] = await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO freundschaften (id, a_id, b_id, created_at, neu_fuer)
         SELECT ?2, ?3, ?4, ?5, ?6 WHERE EXISTS (${gueltig} AND p.id = ?6)
           AND EXISTS (SELECT 1 FROM players WHERE id = ?7 AND freunde_zustimmung_at IS NOT NULL)
           AND ${anzahl('?3')} < ${FREUNDE_MAX} AND ${anzahl('?4')} < ${FREUNDE_MAX}
         ON CONFLICT(a_id, b_id) DO NOTHING`
      ).bind(wert, id, a, b, seit, freund.id, ich.id),
      env.DB.prepare('DELETE FROM freundes_codes WHERE wert = ?1 AND EXISTS (SELECT 1 FROM freundschaften WHERE id = ?2)').bind(wert, id),
    ]);
    if (neu.meta.changes) return json({ freund: { id, nickname: freund.nickname, seit, neu: false } });
  }
  return json({ error: 'Changed meanwhile, try again' }, 409);
}

async function handleFreundeGesehen(request, env) {
  const player = await requireFreunde(request, env), ids = await liesIds(request);
  await env.DB.prepare(`UPDATE freundschaften SET neu_fuer = NULL WHERE neu_fuer = ?1 AND id IN (SELECT value FROM json_each(?2))`)
    .bind(player.id, JSON.stringify(ids)).run();
  return json({ ok: true });
}

// Immer dieselbe Antwort, auch wenn es die Freundschaft nicht gibt oder sie anderen gehört
async function handleEntfernen(request, env) {
  const player = await requirePlayer(request, env), { id } = (await getBody(request)) || {};
  if (typeof id !== 'string' || !id) return json({ error: 'id required' }, 400);
  await env.DB.batch([
    env.DB.prepare(
      `DELETE FROM direct_challenges WHERE group_id = '${RESERVIERTE_GRUPPE}' AND ?1 IN (challenger_id, challenged_id) AND EXISTS (
         SELECT 1 FROM freundschaften f WHERE f.id = ?2 AND ${PAAR_DES_DUELLS('direct_challenges')})`
    ).bind(player.id, id),
    env.DB.prepare('DELETE FROM freundschaften WHERE id = ?2 AND ?1 IN (a_id, b_id)').bind(player.id, id),
  ]);
  return json({ ok: true });
}
// Freundschaft f zwischen den beiden Kindern eines Duells. MIN und MAX mit zwei Werten vergleichen nur diese beiden.
const PAAR_DES_DUELLS = dc => `f.a_id = MIN(${dc}.challenger_id, ${dc}.challenged_id) AND f.b_id = MAX(${dc}.challenger_id, ${dc}.challenged_id)`;

// Ohne Gruppe verschwindet das ganze Kind, in einer Gruppe nur, was zu Freunden gehört. Dort mit PIN, wie beim Löschen.
async function handleFreundeAusschalten(request, env) {
  const player = await requirePlayer(request, env), { id } = player;
  if (ohneGruppe(player)) {
    // Ist das Kind inzwischen einer Gruppe beigetreten, trifft die Bedingung nicht zu.
    const ergebnis = await env.DB.batch(kinderLoeschen(env, `id = ?1 AND group_id = '${RESERVIERTE_GRUPPE}'`, id));
    if (!ergebnis.at(-1).meta.changes) return json({ error: 'Changed meanwhile, try again' }, 409);
    verlaengert.delete(request);
    return json({ geloescht: true });
  }
  await verlangePin(request, env, id);
  await env.DB.batch([
    `DELETE FROM direct_challenges WHERE group_id = '${RESERVIERTE_GRUPPE}' AND ?1 IN (challenger_id, challenged_id)`,
    'DELETE FROM freundschaften WHERE ?1 IN (a_id, b_id)',
    'DELETE FROM freundes_codes WHERE player_id = ?1',
    "DELETE FROM fehlversuche WHERE schluessel = json_array('freundes-codes', ?1)",
    'UPDATE players SET freunde_zustimmung_at = NULL, freunde_fassung = NULL WHERE id = ?1',
  ].map(sql => env.DB.prepare(sql).bind(id)));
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
const BLITZ_BEREICHE = ['einmaleins', 'plus', 'minus', 'quadrat', 'komma', 'brueche', 'bruchrechnen', 'dezimalbrueche'];

async function handlePostBlitzRunde(request, env) {
  const { id: playerId, group_id: groupId } = await requirePlayer(request, env);
  const { bereich, datum, score, correctCount, offlinePlayed, umfang, kennung } = await getBody(request);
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
  // Kommt dieselbe Runde noch einmal, weil die Antwort verloren ging, bleibt es bei der ersten. Auch das ist ein Erfolg.
  await env.DB.prepare(
    `INSERT INTO blitz_runden (id, player_id, group_id, bereich, datum, score, correct_count, submitted_at, offline_played, umfang, kennung)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(player_id, kennung) DO NOTHING`
  ).bind(id, playerId, groupId, bereich, datum, score, correctCount, now(), offlinePlayed ? 1 : 0,
         bereich === 'einmaleins' ? umfang : null,
         typeof kennung === 'string' && kennung && kennung.length <= 64 ? kennung : null).run();
  return json({ id, bereich, score, correctCount });
}

// In Phase B nur für Kinder der Gruppe. Eine fremde und eine unbekannte Gruppe bekommen dieselbe Antwort.
async function gruppeDerRangliste(request, env, code) {
  if (request.headers.get('X-Verwaltung') || request.headers.get('X-Admin-Pin')) return requireAdmin(request, env, code);
  if (phaseBSeit(env) === null) return await eigeneGruppe(request, env, code) || sucheGruppe(request, env, code);
  const player = await requirePlayer(request, env);
  const group = await env.DB.prepare('SELECT id FROM groups WHERE id = ? AND code = ?').bind(player.group_id, code).first();
  if (!group) throw fehler(403, 'Not your group');
  return group;
}

async function handleLeaderboard(request, url, path, env) {
  const groupCode = entschluesselt(path.split('/api/leaderboard/')[1]).toUpperCase();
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
          AND (r.bereich != 'einmaleins' OR r.umfang IS NOT NULL) ${nichtPausiert(env, 'p')}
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
    WHERE c.group_id = ? AND c.date = ? ${nichtPausiert(env, 'p')}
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

// Alle Adressen der Verwaltung außer dem Anmelden: Methode, Anfang des Pfads, wer darf, was dann passiert.
// Jede hier genannte Adresse prüft die Rechte vor allem anderen (tests/unit/verwaltung-rechte.test.js geht sie durch).
// 'gruppe': PIN dieser Gruppe oder Master, der Code steht hinter dem Pfad, sonst liefert ihn code(url).
const MIT_PASSWORT = [handleCreateGroup, handlePinUmstellung, handlePinAltwerteLeeren]; // prüfen selbst, auch masterPinHash im Inhalt
const VERWALTUNG = [
  ['POST', '/api/groups', 'master', handleCreateGroup],
  ['POST', '/api/admin/pin-umstellung', 'master', handlePinUmstellung],
  ['POST', '/api/admin/pin-altwerte-leeren', 'master', handlePinAltwerteLeeren],
  ['GET', '/api/admin/loeschungen', 'master', handleLoeschungen],
  ['GET', '/api/super/gruppen', 'master', handleUebersicht],
  ['GET', '/api/admin/group/', 'gruppe', handleAdminGruppe],
  ['GET', '/api/admin/players/', 'gruppe', handleAdminKinder],
  ['GET', '/api/admin/herausforderungen/', 'gruppe', handleAdminHerausforderungen],
  ['POST', '/api/admin/beitritt/', 'gruppe', handleBeitritt],
  ['POST', '/api/admin/players/', 'gruppe', handleNeuePin, url => url.searchParams.get('group')],
  ['DELETE', '/api/admin/group/', 'gruppe', handleDeleteGroup],
  ['DELETE', '/api/admin/players/', 'gruppe', handleAdminKindLoeschen, url => url.searchParams.get('group')],
  ['DELETE', '/api/admin/scores/', 'gruppe', handleAdminErgebnisseLoeschen],
];
// Codes dürfen Umlaute und Leerzeichen enthalten. Eine kaputte Adresse bleibt, wie sie ist, und passt dann auf keine Gruppe.
function entschluesselt(teil) {
  try { return decodeURIComponent(teil); } catch { return teil; }
}
async function handleVerwaltung(request, url, path, method, env) {
  const eintrag = VERWALTUNG.find(([m, anfang, wer]) => m === method && (wer === 'gruppe' ? path.startsWith(anfang) : path === anfang));
  if (!eintrag) return json({ error: 'Not Found' }, 404);
  const [, anfang, wer, handler, codeAus] = eintrag, rest = path.slice(anfang.length);
  if (MIT_PASSWORT.includes(handler)) return handler(request, env);
  if (wer === 'master') {
    await requireMaster(request, env);
    return handler({ env, url });
  }
  const code = codeAus ? codeAus(url) : entschluesselt(rest);
  if (!code) return json({ error: 'group code required' }, 400);
  return handler({ request, env, url, rest, group: await requireAdmin(request, env, code) });
}

async function handleAdminGruppe({ env, group }) {
  const players = await env.DB.prepare(
    'SELECT id, nickname, created_at FROM players WHERE group_id = ? ORDER BY created_at'
  ).bind(group.id).all();
  const { tag, gruppen } = await anstehendeLoeschungen(env, group.id);
  return json({
    code: group.code, name: group.name, beitrittZu: !!group.beitritt_zu, players: players.results,
    loeschung: gruppen.length ? { tag, anzahl: gruppen[0].anzahl } : undefined,
  });
}

// ── Aktivität (Admin-Seite Design, Abschnitt 3.4) ──────────────────────────
// Tage zählen nach deutscher Zeit. Der Versatz ist immer eine volle Stunde, deshalb genügt ein Wert je Stunde.
const DEUTSCH = new Intl.DateTimeFormat('en', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' });
const tagJeStunde = new Map();
function deutscherTag(sekunden) {
  const stunde = Math.floor(sekunden / 3600);
  if (tagJeStunde.size > 20000) tagJeStunde.clear();
  if (!tagJeStunde.has(stunde)) {
    const t = Object.fromEntries(DEUTSCH.formatToParts(stunde * 3600000).map(x => [x.type, x.value]));
    tagJeStunde.set(stunde, `${t.year}-${t.month}-${t.day}`);
  }
  return tagJeStunde.get(stunde);
}
// Die letzten n Tage, heute zuletzt
function letzteTage(n) {
  const heute = Date.parse(`${deutscherTag(now())}T00:00:00Z`);
  return Array.from({ length: n }, (_, i) => new Date(heute - (n - 1 - i) * 86400000).toISOString().slice(0, 10));
}
// Erste Sekunde eines deutschen Tages: 22 oder 23 Uhr Weltzeit am Vortag
function tagesbeginn(tag) {
  const utc = Date.parse(`${tag}T00:00:00Z`) / 1000;
  return deutscherTag(utc - 7200) === tag ? utc - 7200 : utc - 3600;
}

// Tag einer Runde oder eines Tages-Ergebnisses. `datum` ist ein Tag in Weltzeit. Liegt es vor dem Eingang, wurde das
// Ergebnis nachgesendet und `datum` zählt. Sonst zählt der deutsche Tag des Eingangs, auch wenn die Uhr des Geräts vorgeht.
const TAGE_JE_KIND = (filter, tabelle, datum) => `
  SELECT p.group_id, p.id AS player_id, MAX(x.submitted_at) AS um, COUNT(*) AS anzahl,
         CASE WHEN ${datum} < date(x.submitted_at, 'unixepoch') THEN ${datum} END AS nachtrag
  FROM ${tabelle} JOIN players p ON p.id = x.player_id
  WHERE x.submitted_at >= ?1 ${filter}
  GROUP BY p.id, x.submitted_at / 3600, nachtrag`;
const RUNDEN = ['blitz_runden x', 'x.datum'], ERGEBNISSE = ['scores x JOIN challenges c ON c.id = x.challenge_id', 'c.date'];
const JUENGSTE = (filter, tabelle, datum) => `
  SELECT p.group_id, p.id AS player_id,
         MAX(CASE WHEN ${datum} >= date(x.submitted_at, 'unixepoch') THEN x.submitted_at END) AS um,
         MAX(CASE WHEN ${datum} < date(x.submitted_at, 'unixepoch') THEN ${datum} END) AS nachtrag
  FROM ${tabelle} JOIN players p ON p.id = x.player_id
  WHERE 1 = 1 ${filter} GROUP BY p.id`;

// Aktivität aller Kinder, oder nur der Kinder einer Gruppe: je Kind die aktiven der letzten 30 Tage und zuletzt aktiv.
// Die Zahl der Abfragen ist fest. Zeitpunkte in der Zukunft zählen als heute.
async function aktivitaet(env, gruppeId) {
  const tage = letzteTage(30), heute = tage[29], ab = tagesbeginn(tage[0]);
  const fenster = f => (sql => (gruppeId ? env.DB.prepare(sql).bind(ab, gruppeId) : env.DB.prepare(sql).bind(ab)))(f(gruppeId ? 'AND p.group_id = ?2' : ''));
  const immer = f => (sql => (gruppeId ? env.DB.prepare(sql).bind(gruppeId) : env.DB.prepare(sql)))(f(gruppeId ? 'AND p.group_id = ?1' : ''));
  const [runden, ergebnisse, zeiten, ...juengste] = (await env.DB.batch([
    fenster(f => TAGE_JE_KIND(f, ...RUNDEN)),
    fenster(f => TAGE_JE_KIND(f, ...ERGEBNISSE)),
    fenster(f => `SELECT p.group_id, p.id AS player_id, MAX(x.played_at) AS um FROM session_events x JOIN players p ON p.id = x.player_id
                  WHERE x.played_at >= ?1 ${f} GROUP BY p.id, x.played_at / 3600`),
    immer(f => JUENGSTE(f, ...RUNDEN)),
    immer(f => JUENGSTE(f, ...ERGEBNISSE)),
    immer(f => `SELECT p.group_id, p.id AS player_id, MAX(x.played_at) AS um FROM session_events x JOIN players p ON p.id = x.player_id WHERE 1 = 1 ${f} GROUP BY p.id`),
    immer(f => `SELECT p.group_id, p.id AS player_id, MAX(x.snapshotted_at) AS um FROM progress_snapshots x JOIN players p ON p.id = x.player_id WHERE 1 = 1 ${f} GROUP BY p.id`),
  ])).map(e => e.results);

  const kinder = new Map(), hoechstens = tag => (tag > heute ? heute : tag);
  const kind = z => {
    if (!kinder.has(z.player_id)) kinder.set(z.player_id, { gruppe: z.group_id, tage: new Set(), runden: {}, zuletzt: null });
    return kinder.get(z.player_id);
  };
  for (const z of [...runden, ...ergebnisse, ...zeiten]) {
    const tag = hoechstens(z.nachtrag || deutscherTag(z.um));
    if (tag >= tage[0]) kind(z).tage.add(tag);
  }
  for (const z of runden) {
    const tag = hoechstens(z.nachtrag || deutscherTag(z.um));
    kind(z).runden[tag] = (kind(z).runden[tag] || 0) + z.anzahl;
  }
  for (const z of juengste.flat()) {
    const k = kind(z);
    for (const tag of [z.um && deutscherTag(z.um), z.nachtrag]) if (tag && !(k.zuletzt >= hoechstens(tag))) k.zuletzt = hoechstens(tag);
  }
  return { heute, woche: tage.slice(-7), kinder };
}

async function handleAdminKinder({ env, group }) {
  const { heute, woche, kinder } = await aktivitaet(env, group.id);
  const [players, stand, zeiten] = (await env.DB.batch([
    env.DB.prepare('SELECT id, nickname, created_at, zustimmung_at FROM players WHERE group_id = ? ORDER BY nickname').bind(group.id),
    // Bei gleicher Sekunde zählt die später angelegte Zeile, wie beim Aufräumen.
    env.DB.prepare(`SELECT player_id, reihe_stats FROM (
                      SELECT s.player_id, s.reihe_stats, ROW_NUMBER() OVER (PARTITION BY s.player_id ORDER BY s.snapshotted_at DESC, s.rowid DESC) AS nr
                      FROM progress_snapshots s JOIN players p ON p.id = s.player_id WHERE p.group_id = ?) WHERE nr = 1`).bind(group.id),
    env.DB.prepare(`SELECT e.player_id, e.game_mode, SUM(e.duration_s) AS total_s, COUNT(*) AS count FROM session_events e JOIN players p ON p.id = e.player_id
                    WHERE p.group_id = ? AND e.played_at >= ? GROUP BY e.player_id, e.game_mode`).bind(group.id, tagesbeginn(woche[0])),
  ])).map(e => e.results);
  return json({
    heute,
    ...await loeschtagInPause(env),
    players: players.map(p => {
      const a = kinder.get(p.id), s = stand.find(z => z.player_id === p.id);
      return {
        id: p.id,
        nickname: p.nickname,
        reiheStats: s ? liesJson(s.reihe_stats, null) : null,
        sessions7d: zeiten.filter(z => z.player_id === p.id).map(({ game_mode, total_s, count }) => ({ game_mode, total_s, count })),
        activeDays30d: a ? a.tage.size : 0,
        aktiv7d: !!a && woche.some(tag => a.tage.has(tag)),
        zuletzt: a ? a.zuletzt : null,
        dabeiSeit: deutscherTag(p.created_at),
        zugestimmt: p.zustimmung_at !== null,
      };
    }),
  });
}
function liesJson(text, sonst) {
  try { return JSON.parse(text) ?? sonst; } catch { return sonst; }
}

// Der Umfang eines Duells kommt vom Gerät eines Kindes: nur bekannte Felder mit bekannten Werten weitergeben, sonst käme
// darin freier Text zu Freunden. Rechenarten wie in blitzRundenCfg der App, „both“ schickten ältere.
const RECHENARTEN = ['mult', 'div', 'gemischt', 'both'];
const istReiheMax = n => Number.isInteger(n) && n >= 1 && n <= 20;
function aufgabenAus(text) {
  const c = liesJson(text, null);
  if (!c || typeof c !== 'object' || Array.isArray(c)) return { alleReihen: true, rechenart: 'mult' };
  return {
    ...(typeof c.alleReihen === 'boolean' && { alleReihen: c.alleReihen }),
    ...(Array.isArray(c.reihen) && { reihen: c.reihen.filter(r => Number.isInteger(r) && r >= 1 && r <= 20).slice(0, 20) }),
    rechenart: RECHENARTEN.includes(c.rechenart) ? c.rechenart : 'mult',
    ...(BLITZ_BEREICHE.includes(c.bereich) && { bereich: c.bereich }),
    ...(typeof c.grosses1x1 === 'boolean' && { grosses1x1: c.grosses1x1 }),
    ...(istReiheMax(c.reiheMax) && { reiheMax: c.reiheMax }),
    // So schickt es die App: größte Zahl je Reihe
    ...(c.reiheMax && typeof c.reiheMax === 'object' && {
      reiheMax: Object.fromEntries(Object.entries(c.reiheMax).filter(([r, max]) => /^([1-9]|1\d|20)$/.test(r) && istReiheMax(max))),
    }),
  };
}

// „Offen“ heißt in der Verwaltung überall: noch ohne Antwort und höchstens 30 Tage alt.
const OFFEN_VERWALTUNG_S = 30 * 86400;

// Duelle innerhalb der Gruppe aus den letzten 30 Tagen. ausgang: 'von' (Herausforderer), 'an' oder 'unentschieden'
async function handleAdminHerausforderungen({ env, group }) {
  const rows = await env.DB.prepare(
    `SELECT dc.created_at, dc.status, dc.reihen_config, dc.challenger_score, dc.challenger_correct, dc.challenged_score, dc.challenged_correct,
            a.nickname AS von, b.nickname AS an
     FROM direct_challenges dc JOIN players a ON a.id = dc.challenger_id JOIN players b ON b.id = dc.challenged_id
     WHERE dc.group_id = ? AND dc.created_at >= ?
     ORDER BY dc.created_at DESC, dc.id`
  ).bind(group.id, now() - OFFEN_VERWALTUNG_S).all();
  return json({
    herausforderungen: rows.results.map(d => {
      const gespielt = d.status === 'completed';
      const ergebnis = gespielt && duellAusgang(d.challenger_correct, d.challenger_score, d.challenged_correct, d.challenged_score);
      return {
        am: d.created_at, von: d.von, an: d.an,
        stand: gespielt ? 'gespielt' : d.status === 'declined' ? 'abgelehnt' : 'offen', offen: d.status === 'pending',
        vonRichtig: d.challenger_correct, anRichtig: gespielt ? d.challenged_correct : null,
        ausgang: gespielt ? { won: 'von', lost: 'an', tied: 'unentschieden' }[ergebnis] : null,
        nachPunkten: gespielt && ergebnis !== 'tied' && d.challenger_correct === d.challenged_correct,
        aufgaben: aufgabenAus(d.reihen_config),
      };
    }),
  });
}

// Alle Gruppen für den Betreiber, zuletzt aktive zuerst, dazu Summen zu Freunden. Nur Zahlen: keine Namen und Kennungen von Kindern.
async function handleUebersicht({ env }) {
  const { heute, woche, kinder } = await aktivitaet(env);
  const [gruppen, duelle, [freunde]] = (await env.DB.batch([
    env.DB.prepare(`SELECT g.id, g.code, g.name, COUNT(p.id) AS kinder, COUNT(CASE WHEN p.zustimmung_at IS NULL THEN p.id END) AS ohne
                    FROM groups g LEFT JOIN players p ON p.group_id = g.id
                    WHERE ${nichtReserviert('g.id')} GROUP BY g.id ORDER BY g.name, g.code`),
    env.DB.prepare(`SELECT group_id, SUM(CASE WHEN status = 'pending' AND created_at >= ?1 THEN 1 ELSE 0 END) AS offen,
                           SUM(CASE WHEN status = 'completed' AND responded_at >= ?2 THEN 1 ELSE 0 END) AS gespielt
                    FROM direct_challenges GROUP BY group_id`).bind(now() - OFFEN_VERWALTUNG_S, tagesbeginn(woche[0])),
    // In der technischen Gruppe stehen die Kinder ohne Gruppe und alle Duelle unter Freunden.
    env.DB.prepare(`SELECT COUNT(*) AS kinder, COUNT(CASE WHEN ${OHNE_ZUSTIMMUNG} THEN 1 END) AS ohneZustimmung,
                           (SELECT COUNT(*) FROM freundschaften) AS freundschaften
                    FROM players WHERE group_id = ?`).bind(RESERVIERTE_GRUPPE),
  ])).map(e => e.results);
  const jeGruppe = new Map(gruppen.map(g => [g.id, []]));
  for (const k of kinder.values()) jeGruppe.get(k.gruppe)?.push(k);
  const liste = gruppen.map(g => {
    const ks = jeGruppe.get(g.id), d = duelle.find(z => z.group_id === g.id);
    return {
      code: g.code, name: g.name, kinder: g.kinder,
      aktiv7d: ks.filter(k => woche.some(tag => k.tage.has(tag))).length,
      aktivJeTag: woche.map(tag => ks.filter(k => k.tage.has(tag)).length),
      zuletzt: ks.reduce((bisher, k) => (k.zuletzt && !(bisher >= k.zuletzt) ? k.zuletzt : bisher), null),
      runden7d: ks.reduce((n, k) => n + woche.reduce((m, tag) => m + (k.runden[tag] || 0), 0), 0),
      duelle7d: d ? d.gespielt : 0, offeneDuelle: d ? d.offen : 0,
      ohneZustimmung: g.ohne,
    };
  });
  const rang = g => g.zuletzt || '';
  liste.sort((a, b) => (rang(a) < rang(b) ? 1 : rang(a) > rang(b) ? -1 : 0)); // sonst bleibt die Reihenfolge nach Namen
  const duelle7d = duelle.find(z => z.group_id === RESERVIERTE_GRUPPE)?.gespielt || 0;
  return json({ heute, ...await loeschtagInPause(env), gruppen: liste, freunde: { ...freunde, duelle7d } });
}

async function handleAdminKindLoeschen({ env, group, rest: playerId }) {
  // Nur Spieler der eigenen Gruppe (Admin-PIN gilt je Gruppe).
  const spieler = await env.DB.prepare('SELECT id FROM players WHERE id = ? AND group_id = ?')
    .bind(playerId, group.id).first();
  if (!spieler) return json({ error: 'Player not found' }, 404);
  await env.DB.batch(kinderLoeschen(env, 'id = ?1', playerId));
  return json({ deleted: playerId });
}

// Löscht nach `datum`, also nach Tagen in Weltzeit. Ohne gültigen Tag passiert nichts.
async function handleAdminErgebnisseLoeschen({ env, group, url }) {
  const date = url.searchParams.get('date') || '';
  if (!wocheVon(date)) return json({ error: 'date must be YYYY-MM-DD' }, 400);
  const geloescht = await env.DB.batch([
    env.DB.prepare('DELETE FROM blitz_runden WHERE group_id = ? AND datum = ?').bind(group.id, date),
    env.DB.prepare('DELETE FROM scores WHERE challenge_id IN (SELECT id FROM challenges WHERE group_id = ? AND date = ?)').bind(group.id, date),
  ]);
  return json({ deleted: geloescht.reduce((n, e) => n + (e.meta?.changes ?? 0), 0), date });
}

async function handleBeitritt({ request, env, group }) {
  const { zu } = (await getBody(request)) || {};
  if (typeof zu !== 'boolean') return json({ error: 'zu must be true or false' }, 400);
  await env.DB.prepare('UPDATE groups SET beitritt_zu = ? WHERE id = ?').bind(zu ? 1 : 0, group.id).run();
  return json({ beitrittZu: zu });
}

// „Neue PIN“ (G-18): Alle Anmeldungen des Kindes enden, eine Sperre nach falschen PINs ebenso.
// Die Grenze je Adresse bleibt, sonst ließe sie sich hiermit umgehen.
async function handleNeuePin({ request, env, group, rest }) {
  const [, playerId] = /^([^/]+)\/pin$/.exec(rest) || [];
  if (!playerId) return json({ error: 'Not Found' }, 404);
  const { pinHash } = (await getBody(request)) || {};
  if (typeof pinHash !== 'string' || !/^[0-9a-f]{64}$/.test(pinHash)) return json({ error: 'pinHash: SHA-256 as hex required' }, 400);
  const player = await env.DB.prepare('SELECT id, nickname FROM players WHERE id = ? AND group_id = ?')
    .bind(playerId, group.id).first();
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

// Admin löscht die ganze Gruppe samt allen Spielern und Daten („Gruppe löschen“). Eine Transaktion: entweder alles weg oder nichts.
async function handleDeleteGroup({ env, group }) {
  const g = group.id;
  await env.DB.batch([
    env.DB.prepare('DELETE FROM scores WHERE challenge_id IN (SELECT id FROM challenges WHERE group_id = ?)').bind(g),
    // Auch Duelle ihrer Kinder, die unter einer anderen Gruppe stehen
    ...kinderLoeschen(env, 'group_id = ?1', g),
    ...['blitz_runden', 'direct_challenges', 'challenges'].map(t => env.DB.prepare(`DELETE FROM ${t} WHERE group_id = ?`).bind(g)),
    zaehlerLoeschen(env, ['admin', group.code.slice(0, 64)]),
    // Auch zu Namen, die es in der Gruppe nie gab
    ...['ziel', 'paar'].map(art => env.DB.prepare('DELETE FROM fehlversuche WHERE substr(schluessel, 1, length(?1)) = ?1')
      .bind(JSON.stringify([art, 'spieler', group.code.slice(0, 64)]).slice(0, -1) + ',')),
    env.DB.prepare('DELETE FROM groups WHERE id = ?').bind(g),
  ]);
  return json({ deleted: group.code });
}

async function handleGetGroupPlayers(request, env) {
  const player = await requirePlayer(request, env);
  const rows = await env.DB.prepare(
    `SELECT nickname FROM players WHERE group_id = ? AND id != ? ${nichtPausiert(env)} ORDER BY nickname`
  ).bind(player.group_id, player.id).all();
  return json({ players: rows.results });
}

// Kennung, die das Gerät selbst erzeugt (Klare Duelle, KD37). Nur Kleinbuchstaben: Die Datenbank unterscheidet
// Groß und Klein, sonst gäbe es dasselbe Duell zweimal.
const DUELL_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// Duelle unter Freunden stehen in der technischen Gruppe und nennen in Antworten die Freundschaft. Für die übrigen
// sehen die Antworten aus wie vor dem Freundes-Code.
const FREUNDSCHAFT_SQL = `(SELECT f.id FROM freundschaften f WHERE dc.group_id = '${RESERVIERTE_GRUPPE}' AND ${PAAR_DES_DUELLS('dc')}) AS freundschaft`;
const mitFreundschaft = d => (d.freundschaft ? { freundschaft: d.freundschaft } : {});
const nurInGruppen = (env, spalte) => (env.FREUNDE_AUS ? `AND ${nichtReserviert(spalte)}` : '');

// Gibt es die Kennung schon? Dieselbe Herausforderung noch einmal: Erfolg. Sonst 400, ohne Hinweis auf ein fremdes Duell.
async function schonAngelegt(env, id, playerId, { freundschaft, challengedNickname, seed, score, correctCount }) {
  const d = await env.DB.prepare(
    `SELECT dc.challenger_id, dc.seed, dc.challenger_score, dc.challenger_correct, dc.status, p.nickname, ${FREUNDSCHAFT_SQL}
     FROM direct_challenges dc
     JOIN players p ON p.id = dc.challenged_id
     WHERE dc.id = ?`
  ).bind(id).first();
  if (!d) return null;
  const passt = freundschaft === undefined ? !d.freundschaft && d.nickname === challengedNickname : d.freundschaft === freundschaft;
  const gleich = d.challenger_id === playerId && passt && d.seed === seed
    && d.challenger_score === score && d.challenger_correct === correctCount;
  return gleich ? json({ id, status: d.status }) : json({ error: 'Invalid id' }, 400);
}

async function handleCreateDirectChallenge(request, env) {
  const player = await requirePlayer(request, env);
  const body = await getBody(request);
  const { freundschaft, challengedNickname, seed, seedDate, score, correctCount, reihenConfig } = body;
  if (freundschaft !== undefined && env.FREUNDE_AUS) throw freundeAus();
  if ((!challengedNickname && freundschaft === undefined) || seed == null || !seedDate || score == null || correctCount == null) {
    return json({ error: 'challengedNickname, seed, seedDate, score, correctCount required' }, 400);
  }
  if (!punkteGueltig(score, correctCount)) {
    return json({ error: 'Score implausible' }, 400);
  }
  // An Freunde außerhalb der Gruppe geht kein freier Text.
  if (freundschaft !== undefined && !(Number.isInteger(seed) && typeof seedDate === 'string' && wocheVon(seedDate))) {
    return json({ error: 'seed, seedDate invalid' }, 400);
  }
  const eigeneId = body.id !== undefined;
  if (eigeneId) {
    if (typeof body.id !== 'string' || !DUELL_ID.test(body.id)) return json({ error: 'Invalid id' }, 400);
    // Vor Gegenüber und Grenze, damit das Nachsenden auch gelingt, wenn sich dort etwas geändert hat
    const vorhanden = await schonAngelegt(env, body.id, player.id, body);
    if (vorhanden) return vorhanden;
  }
  const challenged = await gegenueber(env, player, body);
  // code: Nur damit verwirft die App eine wartende Herausforderung, ein anderes 404 heißt weiter warten.
  if (!challenged) return freundschaft === undefined ? json({ error: 'Player not found in group', code: 'kind_fehlt' }, 404) : freundschaftFehlt();
  if (phaseBSeit(env) !== null && challenged.zustimmung_at === null) return kindUnbekannt();
  if (challenged.id === player.id) return json({ error: 'Cannot challenge yourself' }, 400);

  const id = eigeneId ? body.id : uuid(), jetzt = now();
  const configText = JSON.stringify(reihenConfig || { alleReihen: true, rechenart: 'mult' });
  const configJson = freundschaft === undefined ? configText : JSON.stringify(aufgabenAus(configText));
  // Zählen und Anlegen in einem Befehl: Zwei gleichzeitige Anfragen kommen so nicht über die Grenze.
  const r = await env.DB.prepare(
    `INSERT INTO direct_challenges
     (id, group_id, challenger_id, challenged_id, seed, seed_date, reihen_config, challenger_score, challenger_correct, created_at)
     SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
     WHERE (SELECT COUNT(*) FROM direct_challenges
            WHERE challenger_id = ? AND challenged_id = ? AND status = 'pending' AND created_at > ?) < ?
       ${freundschaft === undefined ? '' : 'AND EXISTS (SELECT 1 FROM freundschaften WHERE id = ?)'}
     ON CONFLICT(id) DO NOTHING`
  ).bind(id, freundschaft === undefined ? player.group_id : RESERVIERTE_GRUPPE, player.id, challenged.id, seed, seedDate, configJson, score, correctCount, jetzt,
    player.id, challenged.id, jetzt - OFFEN_FENSTER_S, OFFEN_MAX, ...(freundschaft === undefined ? [] : [freundschaft])).run();
  if (!r.meta.changes) {
    // Seit dem Nachschlagen oben kann eine zweite Anfrage mit derselben Kennung schneller gewesen sein.
    const vorhanden = eigeneId && await schonAngelegt(env, id, player.id, body);
    if (vorhanden) return vorhanden;
    if (freundschaft !== undefined && !await gegenueber(env, player, body)) return freundschaftFehlt();
    return json({ error: 'Too many open challenges' }, 409);
  }
  return json({ id, status: 'pending' });
}
// Wen darf das Kind herausfordern? Nur hier entschieden: ein Kind seiner echten Gruppe über den Spitznamen oder einen
// Freund über die Kennung der Freundschaft. Steht beides da, muss es zusammenpassen.
function gegenueber(env, player, { freundschaft, challengedNickname }) {
  if (freundschaft === undefined) {
    return env.DB.prepare(`SELECT id, zustimmung_at FROM players WHERE group_id = ? AND nickname = ? AND ${nichtReserviert('group_id')}`)
      .bind(player.group_id, challengedNickname).first();
  }
  if (typeof freundschaft !== 'string') return null;
  return env.DB.prepare(
    `SELECT p.id, p.zustimmung_at FROM freundschaften f JOIN players p ON p.id = ${FREUND_VON_1}
     WHERE f.id = ?2 AND ?1 IN (f.a_id, f.b_id) AND (?3 IS NULL OR ${spitzname('p')} = ?3)`
  ).bind(player.id, freundschaft, challengedNickname === undefined ? null : String(challengedNickname)).first();
}
const freundschaftFehlt = () => json({ error: 'No such friend', code: 'freundschaft_fehlt' }, 404);
const kindUnbekannt = () => json({ error: 'Player not found in group' }, 404);
// Höchstens so viele offene Duelle gegen dasselbe Kind; ältere zählen nicht, damit niemand dauerhaft gesperrt ist.
const OFFEN_MAX = 3, OFFEN_FENSTER_S = 7 * 86400;

// Offene Duelle eines Kindes. Eingehende von einem pausierten Kind fehlen, ausgehende an eines warten weiter. ich: Spalte mit dem fragenden Kind, andere: mit dem Gegenüber
async function offeneDuelle(env, playerId, ich, andere) {
  const rows = await env.DB.prepare(
    `SELECT dc.id, dc.seed, dc.seed_date, dc.reihen_config, dc.challenger_score, dc.challenger_correct, dc.created_at,
            ${spitzname('p')} AS ${andere}_nickname, ${FREUNDSCHAFT_SQL}
     FROM direct_challenges dc
     JOIN players p ON p.id = dc.${andere}_id
     WHERE dc.${ich}_id = ? AND dc.status = 'pending' ${ich === 'challenged' ? nichtPausiert(env, 'p') : ''} ${nurInGruppen(env, 'dc.group_id')}
     ORDER BY dc.created_at DESC`
  ).bind(playerId).all();
  // reihen_config ist JSON-Text, die App bekommt ein Objekt
  return (rows.results || []).map(({ freundschaft, ...c }) => ({
    ...c, ...mitFreundschaft({ freundschaft }),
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

// Beendete Duelle, die das Kind gestartet hat: 14 Tage lang, ungesehene auch danach noch. Pausiert das andere
// Kind, bleiben ungesehene höchstens 30 Tage (G-7l). Ältere fehlen nur in der Antwort, die Zeile bleibt.
const ERGEBNIS_FENSTER_S = 14 * 86400, UNGESEHEN_PAUSE_S = 30 * 86400, ERGEBNIS_MAX = 20;
async function duellErgebnisse(env, playerId) {
  const ungesehen = phaseBSeit(env) === null ? '' : `AND (p.zustimmung_at IS NOT NULL OR dc.responded_at > ${now() - UNGESEHEN_PAUSE_S})`;
  const rows = await env.DB.prepare(
    `SELECT dc.id, dc.status, dc.responded_at, dc.gesehen_at, ${spitzname('p')} AS challenged_nickname, ${FREUNDSCHAFT_SQL},
            dc.challenger_score, dc.challenger_correct, dc.challenged_score, dc.challenged_correct
     FROM direct_challenges dc
     JOIN players p ON p.id = dc.challenged_id
     WHERE dc.challenger_id = ? AND dc.status IN ('completed', 'declined')
       AND ((dc.gesehen_at IS NULL ${ungesehen}) OR dc.responded_at > ?) ${nurInGruppen(env, 'dc.group_id')}
     ORDER BY dc.responded_at DESC, dc.created_at DESC
     LIMIT ?`
  ).bind(playerId, now() - ERGEBNIS_FENSTER_S, ERGEBNIS_MAX).all();
  return (rows.results || []).map(d => {
    const e = {
      id: d.id, challenged_nickname: d.challenged_nickname, status: d.status,
      myCorrect: d.challenger_correct, myScore: d.challenger_score,
      responded_at: d.responded_at, neu: d.gesehen_at == null, ...mitFreundschaft(d),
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
// Duelle, zu denen das Kind herausgefordert war und die es gespielt hat, aus seiner Sicht
async function gespielteDuelle(env, playerId) {
  const rows = await env.DB.prepare(
    `SELECT dc.id, dc.responded_at, ${spitzname('p')} AS challenger_nickname, ${FREUNDSCHAFT_SQL},
            dc.challenger_score, dc.challenger_correct, dc.challenged_score, dc.challenged_correct
     FROM direct_challenges dc
     JOIN players p ON p.id = dc.challenger_id
     WHERE dc.challenged_id = ? AND dc.status = 'completed' AND dc.responded_at > ? ${nurInGruppen(env, 'dc.group_id')}
     ORDER BY dc.responded_at DESC, dc.created_at DESC
     LIMIT ?`
  ).bind(playerId, now() - ERGEBNIS_FENSTER_S, ERGEBNIS_MAX).all();
  return (rows.results || []).map(d => ({
    id: d.id, challenger_nickname: d.challenger_nickname,
    result: duellAusgang(d.challenged_correct, d.challenged_score, d.challenger_correct, d.challenger_score),
    myCorrect: d.challenged_correct, myScore: d.challenged_score,
    theirCorrect: d.challenger_correct, theirScore: d.challenger_score,
    responded_at: d.responded_at, ...mitFreundschaft(d),
  }));
}
async function handleDuellStand(request, env) {
  const player = await requirePlayer(request, env);
  const [eingehend, ausgehend, ergebnisse, gespielt] = await Promise.all(
    [eingehendeDuelle, ausgehendeDuelle, duellErgebnisse, gespielteDuelle].map(f => f(env, player.id)));
  return json({ eingehend, ausgehend, ergebnisse, gespielt });
}

async function handleDuelleGesehen(request, env) {
  const player = await requirePlayer(request, env);
  const ids = await liesIds(request);
  await env.DB.prepare(
    `UPDATE direct_challenges SET gesehen_at = ?
     WHERE challenger_id = ? AND status != 'pending' AND gesehen_at IS NULL AND id IN (${ids.map(() => '?').join(', ')})
       ${nurInGruppen(env, 'group_id')}`
  ).bind(now(), player.id, ...ids).run();
  return json({ ok: true });
}
async function liesIds(request) {
  const { ids } = (await getBody(request)) || {};
  if (!Array.isArray(ids) || !ids.length || ids.length > 50 || !ids.every(id => typeof id === 'string')) {
    throw fehler(400, 'ids: 1 to 50 strings required');
  }
  return ids;
}

// Sieger nach richtigen Aufgaben, bei Gleichstand nach Punkten (Marco, 16.12.2026); aus Sicht des ersten Kindes
function duellAusgang(meineRichtig, meinePunkte, andereRichtig, anderePunkte) {
  const vergleich = (meineRichtig - andereRichtig) || (meinePunkte - anderePunkte);
  return vergleich > 0 ? 'won' : vergleich < 0 ? 'lost' : 'tied';
}
// code: So unterscheidet die App das vom 404, wenn es das angemeldete Kind nicht mehr gibt.
const duellBeendet = () => json({ error: 'Challenge not found or already completed', code: 'duell_beendet' }, 404);
const duellId = path => path.split('/')[3];
// Das offene Duell kommt von einem pausierten Kind: Es bleibt bis zur Zustimmung liegen.
const duellPausiert = async (env, id, player) => phaseBSeit(env) !== null && !!await env.DB.prepare(
  `SELECT 1 FROM direct_challenges dc JOIN players p ON p.id = dc.challenger_id
   WHERE dc.id = ? AND dc.challenged_id = ? AND dc.status = 'pending' AND p.zustimmung_at IS NULL`
).bind(id, player.id).first();

// Mit FREUNDE_AUS bleiben Duelle unter Freunden liegen, wie sie sind.
async function freundesduellAus(env, id, player) {
  if (env.FREUNDE_AUS && await env.DB.prepare(
    `SELECT 1 FROM direct_challenges WHERE id = ? AND challenged_id = ? AND group_id = '${RESERVIERTE_GRUPPE}'`
  ).bind(id, player.id).first()) throw freundeAus();
}

async function handleRespondToChallenge(request, path, env) {
  const player = await requirePlayer(request, env);
  const id = duellId(path);
  await freundesduellAus(env, id, player);
  const { score, correctCount } = await getBody(request);
  if (score == null || correctCount == null) return json({ error: 'score, correctCount required' }, 400);
  if (!punkteGueltig(score, correctCount)) return json({ error: 'Score implausible' }, 400);
  if (await duellPausiert(env, id, player)) return kindUnbekannt();

  const lies = () => env.DB.prepare(
    `SELECT dc.*, ${spitzname('p')} AS challenger_nickname
     FROM direct_challenges dc
     JOIN players p ON p.id = dc.challenger_id
     WHERE dc.id = ? AND dc.challenged_id = ?`
  ).bind(id, player.id).first();
  // Kam nur unsere Antwort nicht an, schickt die App dieselben Zahlen noch einmal und bekommt denselben Ausgang.
  const schonGezaehlt = d => !!d && d.status === 'completed' && d.challenged_score === score && d.challenged_correct === correctCount;
  const challenge = await lies();
  if (!challenge || (challenge.status !== 'pending' && !schonGezaehlt(challenge))) return duellBeendet();

  // Ein anderes Gerät kann das Duell seit der Abfrage oben gespielt oder abgelehnt haben.
  if (challenge.status === 'pending') {
    const r = await env.DB.prepare(
      `UPDATE direct_challenges
       SET challenged_score = ?, challenged_correct = ?, status = 'completed', responded_at = ?
       WHERE id = ? AND status = 'pending'`
    ).bind(score, correctCount, now(), id).run();
    if (!r.meta.changes && !schonGezaehlt(await lies())) return duellBeendet();
  }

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
  await freundesduellAus(env, duellId(path), player);
  if (await duellPausiert(env, duellId(path), player)) return kindUnbekannt();
  const r = await env.DB.prepare(
    `UPDATE direct_challenges SET status = 'declined', responded_at = ?
     WHERE id = ? AND challenged_id = ? AND status = 'pending'`
  ).bind(now(), duellId(path), player.id).run();
  return r.meta.changes ? json({ ok: true }) : duellBeendet();
}

// ── Aufbewahrungsfristen ──────────────────────────────────────────────────
// Spielzeiten 90 Tage, je Kind nur der neueste Lernstand, alles Übrige 12 Kalendermonate (Marco, 27.12.2026).
// Gerechnet wird in ganzen Tagen nach deutscher Zeit. Läuft eine Frist heute ab, sind die Daten heute weg.

// Der erste Tag, der noch bleibt. Für die Monate vom morgigen Tag aus zurück: So läuft auch der 29. Februar
// am letzten Tag des Zielmonats ab.
function ersterTag({ tage = 0, jahre = 0 }) {
  const d = new Date(deutscherTag(now()) + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + 1 - tage);
  d.setUTCFullYear(d.getUTCFullYear() - jahre);
  return d.toISOString().slice(0, 10);
}

// Kinder ohne Zustimmung verschwinden 12 Monate nach Beginn von Phase B. Den Beginn merkt sich der Server
// zusätzlich selbst, es zählt der spätere: Ein altes oder vertipptes Datum in PHASE_B_AB löscht so niemanden sofort.
// Er merkt ihn sich, sobald er den Tag zum ersten Mal nennt. So bleibt ein genannter Tag, wie er ist.
async function loeschtag(env) {
  const lies = () => env.DB.prepare("SELECT wert FROM einstellungen WHERE name = 'phase_b_gesehen'").first();
  let gesehen = await lies();
  if (!gesehen) {
    await env.DB.prepare("INSERT INTO einstellungen (name, wert) VALUES ('phase_b_gesehen', ?) ON CONFLICT(name) DO NOTHING").bind(String(Date.now())).run();
    gesehen = await lies();
  }
  const [jahr, ...rest] = deutscherTag(Math.max(phaseBSeit(env), Number(gesehen.wert)) / 1000).split('-');
  return [Number(jahr) + 1, ...rest].join('-').replace('-02-29', '-02-28');
}
// Für die Verwaltung: Steht der Tag in der Antwort, pausieren Kinder ohne Zustimmung. Vorher fehlt er.
const loeschtagInPause = async env => (phaseBSeit(env) === null ? {} : { loeschtag: await loeschtag(env) });
const OHNE_ZUSTIMMUNG = 'zustimmung_at IS NULL';
async function ohneZustimmungLoeschen(env) {
  if (phaseBSeit(env) === null) {
    await env.DB.prepare("DELETE FROM einstellungen WHERE name = 'phase_b_gesehen'").run();
    return;
  }
  if (deutscherTag(now()) >= await loeschtag(env)) await env.DB.batch(kinderLoeschen(env, OHNE_ZUSTIMMUNG));
}
// Ab 30 Tagen vorher: Tag und Zahl je Gruppe, für die Admin-Seite. groupId leer: alle Gruppen
async function anstehendeLoeschungen(env, groupId = null) {
  if (phaseBSeit(env) === null) return { gruppen: [] };
  const tag = await loeschtag(env);
  if (Date.parse(tag) - Date.parse(deutscherTag(now())) > 30 * 86400000) return { gruppen: [] };
  const { results } = await env.DB.prepare(
    `SELECT g.code, g.name, COUNT(*) AS anzahl FROM players p JOIN groups g ON g.id = p.group_id
     WHERE p.${OHNE_ZUSTIMMUNG} AND ${nichtReserviert('g.id')} AND (?1 IS NULL OR g.id = ?1) GROUP BY g.id ORDER BY g.code`
  ).bind(groupId).all();
  return { tag: results.length ? tag : undefined, gruppen: results };
}
async function handleLoeschungen({ env }) {
  return json(await anstehendeLoeschungen(env));
}

async function raeumeAuf(env) {
  const jahr = ersterTag({ jahre: 1 }), seitJahr = tagesbeginn(jahr);
  const db = (sql, ...werte) => () => env.DB.prepare(sql).bind(...werte).run();
  const teile = {
    spielzeiten: db('DELETE FROM session_events WHERE played_at < ?', tagesbeginn(ersterTag({ tage: 90 }))),
    lernstand: db(`DELETE FROM progress_snapshots WHERE rowid IN (SELECT r FROM (
      SELECT rowid AS r, ROW_NUMBER() OVER (PARTITION BY player_id ORDER BY snapshotted_at DESC, rowid DESC) AS nr
      FROM progress_snapshots) WHERE nr > 1)`),
    // Das Spieldatum kommt vom Gerät und kann in der Zukunft liegen: Es zählt, was früher war.
    blitzrunden: db('DELETE FROM blitz_runden WHERE datum < ? OR submitted_at < ?', jahr, seitJahr),
    // offene ab dem Anlegen, beendete ab dem Ende
    duelle: db('DELETE FROM direct_challenges WHERE COALESCE(responded_at, created_at) < ?', seitJahr),
    tagesergebnisse: db('DELETE FROM scores WHERE submitted_at < ?', seitJahr),
    zaehler: () => alteZaehlerLoeschen(env, now()).run(),
    'ohne Zustimmung': () => ohneZustimmungLoeschen(env),
    freundescodes: db('DELETE FROM freundes_codes WHERE gueltig_bis <= ?', now()),
    // 12 Monate ohne Anfrage. Hat sich ein Kind nie gemeldet, kam die Antwort beim Anlegen wohl nie an.
    'Kinder ohne Gruppe': () => env.DB.batch(kinderLoeschen(env,
      `group_id = '${RESERVIERTE_GRUPPE}' AND CASE WHEN zuletzt_at IS NULL THEN created_at < ?1 ELSE zuletzt_at < ?2 END`,
      tagesbeginn(ersterTag({ tage: 30 })), seitJahr)),
  };
  let gescheitert = null;
  for (const [name, loesche] of Object.entries(teile)) {
    try { await loesche(); }
    catch (e) { console.error(`Aufräumen, ${name}: ${e.message}`); gescheitert = e; }
  }
  if (gescheitert) throw gescheitert; // So zeigt Cloudflare den Lauf als gescheitert.
}

// ── Adressen ──────────────────────────────────────────────────────────────
// Der erste passende Eintrag gilt. Ohne `ohneZustimmung: true` ist die Adresse für Kinder gesperrt, deren Eltern
// noch nicht zugestimmt haben, ohne `ohneGruppe: true` für Kinder ohne Gruppe. So ist eine neue Adresse gesperrt, wenn
// niemand daran denkt. `freunde`: Mit FREUNDE_AUS für alle abgeschaltet, `trotzAus`: geht auch dann, zum Löschen.
const ADRESSEN = [
  { methode: 'GET', pfad: '/api/freunde', tu: handleFreunde, ohneGruppe: true, freunde: true },
  { methode: 'POST', pfad: '/api/freunde/kind', tu: handleFreundeKind, freunde: true, ohneZustimmung: true },
  { methode: 'POST', pfad: '/api/freunde/anmelden', tu: handleFreundeAnmelden, freunde: true, ohneZustimmung: true },
  { methode: 'POST', pfad: '/api/freunde/zustimmung', tu: handleFreundeZustimmung, ohneGruppe: true, freunde: true },
  { methode: 'POST', pfad: '/api/freunde/eltern-code', tu: handleElternCode, ohneGruppe: true, freunde: true },
  { methode: 'POST', pfad: '/api/freunde/code', tu: handleFreundesCode, ohneGruppe: true, freunde: true },
  { methode: 'POST', pfad: '/api/freunde/einloesen', tu: handleEinloesen, ohneGruppe: true, freunde: true },
  { methode: 'POST', pfad: '/api/freunde/gesehen', tu: handleFreundeGesehen, ohneGruppe: true, freunde: true },
  { methode: 'POST', pfad: '/api/freunde/entfernen', tu: handleEntfernen, ohneGruppe: true, ohneZustimmung: true, freunde: true, trotzAus: true },
  { methode: 'POST', pfad: '/api/freunde/ausschalten', tu: handleFreundeAusschalten, ohneGruppe: true, ohneZustimmung: true, freunde: true, trotzAus: true },
  { methode: 'POST', pfad: '/api/players/join', tu: handlePlayerJoin, ohneZustimmung: true, ohneGruppe: true },
  { methode: 'POST', pfad: '/api/players/auth', tu: handlePlayerAuth, ohneZustimmung: true },
  { methode: 'POST', pfad: '/api/players/zustimmung', tu: handleZustimmung, ohneZustimmung: true },
  { methode: 'POST', pfad: '/api/players/loeschen', tu: handleKindLoeschen, ohneZustimmung: true },
  { methode: 'GET', pfad: '/api/challenge/today', tu: (request, env, url) => handleGetChallenge(request, url, env) },
  { methode: 'POST', pfad: '/api/scores', tu: handlePostScore },
  { methode: 'POST', pfad: '/api/blitz-runden', tu: handlePostBlitzRunde },
  { methode: 'GET', pfad: /^\/api\/leaderboard\//, tu: (request, env, url) => handleLeaderboard(request, url, url.pathname, env) },
  { methode: 'POST', pfad: '/api/progress', tu: handlePostProgress },
  { methode: 'POST', pfad: '/api/sessions', tu: handlePostSession },
  { methode: 'GET', pfad: '/api/players', tu: handleGetGroupPlayers },
  { methode: 'POST', pfad: '/api/challenges', tu: handleCreateDirectChallenge, ohneGruppe: true },
  { methode: 'GET', pfad: '/api/challenges/pending', tu: handleGetPendingChallenges, ohneGruppe: true },
  { methode: 'GET', pfad: '/api/challenges/outgoing', tu: handleGetOutgoingChallenges, ohneGruppe: true },
  { methode: 'GET', pfad: '/api/challenges/stand', tu: handleDuellStand, ohneGruppe: true },
  { methode: 'POST', pfad: '/api/challenges/gesehen', tu: handleDuelleGesehen, ohneGruppe: true },
  { methode: 'POST', pfad: /^\/api\/challenges\/[^/]+\/ablehnen$/, tu: (request, env, url) => handleDeclineChallenge(request, url.pathname, env), ohneGruppe: true },
  { methode: 'POST', pfad: /^\/api\/challenges\/.*\/respond$/, tu: (request, env, url) => handleRespondToChallenge(request, url.pathname, env), ohneGruppe: true },
  // Verwaltung: nicht mit der Anmeldung eines Kindes, Rechte siehe VERWALTUNG
  { methode: 'POST', pfad: '/api/super/anmelden', tu: handleSuperAnmelden, ohneZustimmung: true },
  { methode: 'POST', pfad: '/api/admin/anmelden', tu: handleAdminAnmelden, ohneZustimmung: true },
  { pfad: /^\/api\/(groups$|(admin|super)\/)/, tu: (request, env, url) => handleVerwaltung(request, url, url.pathname, request.method, env), ohneZustimmung: true },
];

async function route(request, url, method, path, env) {
  const adresse = ADRESSEN.find(a => (!a.methode || a.methode === method) && (typeof a.pfad === 'string' ? a.pfad === path : a.pfad.test(path)));
  let kind = null;
  if (request.headers.get('X-Player-Token')) {
    gelesen.set(request, liesKind(request, env));
    // Alle anderen Gründe behandelt die Adresse selbst.
    kind = await gelesen.get(request).then(g => g.player, e => { if (!e.status) throw e; return null; });
  }
  const allein = !!kind && ohneGruppe(kind);
  if (env.FREUNDE_AUS && !adresse?.trotzAus && (allein || adresse?.freunde)) throw freundeAus();
  // Vor allem anderen: Ein Kind ohne Gruppe kommt nur durch, wo es ausdrücklich erlaubt ist.
  if (allein && !adresse?.ohneGruppe) throw fehler(403, 'Not without a group', { code: 'keine_gruppe' });
  if (!adresse) return json({ error: 'Not Found' }, 404);
  if (adresse.ohneZustimmung) ohneZustimmungErlaubt.add(request);
  else if (phaseBSeit(env) !== null && request.headers.get('X-Player-Token')) {
    // Alle anderen Gründe behandelt die Adresse selbst: Manche gehen auch ohne Anmeldung.
    await requirePlayer(request, env).catch(e => { if (e.code === 'zustimmung_fehlt') throw e; });
  }
  return adresse.tu(request, env, url);
}

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...extraHeaders },
  });
}
