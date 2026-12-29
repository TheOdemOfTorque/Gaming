// Antworten verraten nichts, Klasse 5 und 6 (AN1 bis AN5, AN9, AN10). Rest: antworten-verraten-nichts.test.js.
const { messe } = require('./helfer/antworten-messung');
messe(name => !/^(Einmaleins|plus|minus) /.test(name));
