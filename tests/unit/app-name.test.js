// App-Name „Rechenheld“ (Marco, 10.12.2026): Titel, Home-Bildschirm und Fußzeile nennen die App
// so. Der alte Name „Einmaleins-Trainer“ passt nicht mehr, seit es Plus, Minus und Knobeln gibt.
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, '../../1x1-trainer');
const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));

describe('App-Name Rechenheld', () => {
  test('Seitentitel', () => {
    expect(html).toMatch(/<title>[^<]*Rechenheld<\/title>/);
  });

  test('Name auf dem iPhone-Home-Bildschirm', () => {
    expect(html).toContain('<meta name="apple-mobile-web-app-title" content="Rechenheld">');
  });

  test('Manifest: name und short_name', () => {
    expect(manifest.name).toBe('Rechenheld');
    expect(manifest.short_name).toBe('Rechenheld');
    expect(manifest.description).not.toMatch(/Einmaleins üben mit/);
  });

  test('alter Name kommt nirgends mehr vor', () => {
    expect(html).not.toContain('Einmaleins-Trainer');
    expect(html).not.toContain('1×1 Trainer');
    expect(JSON.stringify(manifest)).not.toMatch(/Einmaleins-Trainer|1×1 Trainer/);
  });

  test('Quelltext: Fußzeilentext nennt Rechenheld (sichtbar geprüft in e2e/sichtbare-texte.spec.js)', () => {
    expect(html).toContain("'Rechenheld · Großes 1×1 aktiv' : 'Rechenheld · Kleines 1×1'");
  });

  test('Neuigkeiten nennen den neuen Namen, höchstens 5 Punkte je Version', () => {
    const block = html.match(/\{ version: '2\.15'[\s\S]*?\]\}/)[0];
    expect(block).toContain('Rechenheld');
    expect((block.match(/^\s+'/gm) || []).length).toBeLessThanOrEqual(5);
  });
});
