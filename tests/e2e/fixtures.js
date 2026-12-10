// Gemeinsame Test-Grundlage für alle Browser-Tests (statt direkt '@playwright/test').
// autoThema: welches Design „Auto“ im Test zeigt. Standard Tag, weil Kinder die App meist
// tagsüber nutzen (Marco, 08.12.2026); PW_THEMA=nacht|dino für einen Lauf im anderen Design.
// Tests, die die echte Uhrzeit-Umschaltung prüfen, setzen test.use({ autoThema: null }).
// Die App liest dazu window.__pwThema, das nur dieser Test-Helfer setzt.
const base = require('@playwright/test');

const test = base.test.extend({
  autoThema: [process.env.PW_THEMA || 'tag', { option: true }],
  context: async ({ context, autoThema }, use) => {
    if (autoThema) await context.addInitScript((t) => { window.__pwThema = t; }, autoThema);
    await use(context);
  },
});

module.exports = { ...base, test };
