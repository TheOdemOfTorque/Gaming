// 53 Dinos und das Ei als SVG, alle nach rechts blickend, viewBox 0 0 200 160, Boden bei y=150.
// Bauplaene: lang (Langhals), jaeger (Zweibeiner), platten, horn, panzer, schnabel, kuppel.
var DINOS = (function () {
  // name, Bauplan, Farbton, Akzentton, Muster, Merkmal, Futter (p/f/a), Laenge in m, Bedeutung, Satz
  var L = {
    plus: [
      ['Brachiosaurus','lang',150,40,'punkte','','p',22,'Arm-Echse','Seine Vorderbeine waren länger als die Hinterbeine.'],
      ['Stegosaurus','platten',95,22,'','rund','p',9,'Dach-Echse','Auf dem Rücken trug er große Knochenplatten.'],
      ['Velociraptor','jaeger',28,200,'streifen','feder','f',2,'Schneller Räuber','Er hatte wohl Federn und war etwa so groß wie ein Truthahn.'],
      ['Maiasaura','schnabel',45,15,'punkte','','p',9,'Gute-Mutter-Echse','Neben ihren Nestern fand man Reste von Jungtieren.'],
      ['Ankylosaurus','panzer',35,50,'','','p',7,'Versteifte Echse','Am Schwanz saß eine schwere Keule aus Knochen.'],
      ['Diplodocus','lang',205,190,'streifen','','p',26,'Doppel-Balken','Sein Schwanz war lang und dünn wie eine Peitsche.'],
      ['Protoceratops','horn',42,25,'','null','p',2,'Erstes Horngesicht','Er war etwa so groß wie ein Schaf.'],
      ['Compsognathus','jaeger',85,60,'punkte','','f',1,'Zierlicher Kiefer','Sein Körper war so klein wie der von einem Huhn. Man fand ihn auch in Bayern.'],
      ['Corythosaurus','schnabel',170,10,'streifen','helm','p',8,'Helm-Echse','Sein Kamm sah aus wie ein Helm.'],
      ['Triceratops','horn',215,30,'','drei','p',9,'Dreihorn-Gesicht','Er hatte zwei lange Hörner und ein kurzes auf der Nase.']],
    minus: [
      ['Iguanodon','schnabel',110,50,'','','p',10,'Leguan-Zahn','An jeder Hand hatte er einen spitzen Daumen.'],
      ['Plateosaurus','lang',12,35,'streifen','','p',8,'Breite Echse','Viele seiner Knochen wurden in Süddeutschland gefunden.'],
      ['Gallimimus','jaeger',200,30,'','schnabel','u',6,'Hühner-Nachahmer','Er sah ein bisschen aus wie ein Strauß und war sehr schnell.'],
      ['Kentrosaurus','platten',335,280,'','spitz','p',4.5,'Stachel-Echse','Vorne trug er Platten, hinten lange Stacheln.'],
      ['Oviraptor','jaeger',345,45,'punkte','kamm','u',2,'Eier-Dieb','Der Name ist unfair: Die Eier, bei denen man ihn fand, waren wohl seine eigenen.'],
      ['Styracosaurus','horn',5,45,'','kranz','p',5,'Stachel-Echse','Rund um seinen Nackenschild saßen lange Stacheln.'],
      ['Pachycephalosaurus','kuppel',260,40,'punkte','','p',4.5,'Dickkopf-Echse','Sein Schädeldach war dick wie ein Helm.'],
      ['Apatosaurus','lang',320,300,'punkte','','p',21,'Täuschende Echse','Er wog etwa so viel wie drei Elefanten.'],
      ['Euoplocephalus','panzer',350,20,'','','p',5,'Gut bewaffneter Kopf','Sogar seine Augenlider hatten wohl Knochen.'],
      ['Parasaurolophus','schnabel',18,350,'streifen','rohr','p',9,'Ähnlich wie Saurolophus','Durch seinen hohlen Kamm konnte er wohl laut tröten.']],
    einmaleins: [
      ['Coelophysis','jaeger',165,45,'streifen','','f',3,'Hohle Form','Er war leicht, weil seine Knochen hohl waren.'],
      ['Europasaurus','lang',45,25,'punkte','','p',6,'Europa-Echse','Er lebte auf Inseln in Norddeutschland und blieb klein.'],
      ['Leptoceratops','horn',130,90,'','null','p',2,'Kleines Horngesicht','Er hatte trotz seines Namens keine Hörner.'],
      ['Huayangosaurus','platten',55,340,'','spitz','p',4,'Huayang-Echse','Er lebte in China, lange vor dem Stegosaurus.'],
      ['Edmontosaurus','schnabel',80,40,'streifen','','p',12,'Edmonton-Echse','Er hatte hunderte Zähne zum Zermahlen von Pflanzen.'],
      ['Deinonychus','jaeger',250,320,'streifen','feder','f',3,'Schreckliche Kralle','An jedem Fuß hatte er eine große Sichelkralle.'],
      ['Camarasaurus','lang',265,45,'streifen','','p',15,'Kammer-Echse','In seinen Wirbeln waren hohle Kammern.'],
      ['Stegoceras','kuppel',185,25,'streifen','','p',2,'Horn-Dach','Er lief auf zwei Beinen und hatte eine runde Kopfkuppel.'],
      ['Allosaurus','jaeger',15,45,'punkte','horn','f',8,'Andere Echse','Über den Augen saßen kleine Hörner.'],
      ['Tyrannosaurus','jaeger',140,30,'streifen','','f',12,'Tyrannen-Echse','Seine größten Zähne waren mit Wurzel länger als eine Banane.']],
    quadrat: [
      ['Spinosaurus','jaeger',22,5,'','segel','f',14,'Dornen-Echse','Er hatte ein Segel auf dem Rücken und fraß viel Fisch.'],
      ['Chasmosaurus','horn',30,200,'','drei','p',4.5,'Öffnungs-Echse','In seinem Nackenschild waren zwei große Löcher.'],
      ['Lambeosaurus','schnabel',285,40,'punkte','beil','p',7,'Lambes Echse','Sein Kamm sah aus wie ein kleines Beil.'],
      ['Sauropelta','panzer',160,45,'','stachel','p',5,'Echsen-Schild','Am Hals hatte er lange Stacheln.']],
    komma: [
      ['Carnotaurus','jaeger',0,45,'punkte','horn','f',8,'Fleischfressender Stier','Er hatte zwei Hörner und winzige Arme.'],
      ['Argentinosaurus','lang',220,45,'punkte','','p',30,'Argentinien-Echse','Er gehört zu den größten Landtieren aller Zeiten.'],
      ['Pentaceratops','horn',275,45,'','drei','p',6,'Fünfhorn-Gesicht','Zu den drei Hörnern kamen zwei spitze Wangenknochen.'],
      ['Dilophosaurus','jaeger',75,355,'streifen','kamm','f',7,'Zwei-Kamm-Echse','Auf dem Kopf trug er zwei dünne Kämme.'],
      ['Tsintaosaurus','schnabel',195,330,'punkte','helm','p',8,'Qingdao-Echse','Er ist nach einer Stadt in China benannt.']],
    brueche: [
      ['Baryonyx','jaeger',185,40,'punkte','','f',9,'Schwere Kralle','In seinem Bauch fand man Schuppen von Fischen.'],
      ['Amargasaurus','lang',335,45,'','dornen','p',10,'La-Amarga-Echse','Am Hals trug er zwei Reihen langer Dornen.'],
      ['Wuerhosaurus','platten',175,300,'','rund','p',7,'Wuerho-Echse','Er war einer der letzten Dinos mit Rückenplatten.'],
      ['Einiosaurus','horn',340,50,'','haken','p',4.5,'Büffel-Echse','Sein Nasenhorn war nach vorne gebogen.']],
    bruchrechnen: [
      ['Kosmoceratops','horn',175,20,'','kranz','p',4.5,'Schmuck-Horngesicht','Er hatte 15 Hörner und hornartige Spitzen am Kopf.'],
      ['Nigersaurus','lang',25,170,'punkte','','p',9,'Niger-Echse','In seinem Maul steckten mehr als 500 Zähne.'],
      ['Dacentrurus','platten',228,18,'streifen','spitz','p',8,'Sehr spitzer Schwanz','Er war der erste Dino mit Rückenplatten, von dem man viele Knochen fand.'],
      ['Cryolophosaurus','jaeger',210,190,'streifen','kamm','f',7,'Kalt-Kamm-Echse','Man fand ihn in der eisigen Antarktis.'],
      ['Prenocephale','kuppel',118,325,'punkte','','p',2.4,'Schräger Kopf','Um seine Kopfkuppel saß eine Reihe kleiner Knochenhöcker.'],
      ['Borealopelta','panzer',14,40,'','stachel','p',5.5,'Schild aus dem Norden','Seine Haut war wohl rotbraun. Reste davon sind bis heute erhalten.']],
    dezimalbrueche: [
      ['Therizinosaurus','jaeger',65,25,'','krallen','p',10,'Sensen-Echse','Seine Krallen waren bis zu einem halben Meter lang.'],
      ['Giganotosaurus','jaeger',230,10,'streifen','','f',12,'Riesige Südechse','Er war etwa so lang wie der Tyrannosaurus.'],
      ['Nodosaurus','panzer',90,40,'','keinekeule','p',5,'Knoten-Echse','Er war gepanzert, hatte aber keine Schwanzkeule.'],
      ['Mamenchisaurus','lang',110,60,'streifen','','p',22,'Mamenchi-Echse','Sein Hals war fast halb so lang wie das ganze Tier.']],
  };
  var id = 0;
  function f(h, s, l) { return 'hsl(' + h + ' ' + s + '% ' + l + '%)'; }
  function bein(x, y, w, farbe, kr) { return '<path d="M' + x + ' ' + y + 'h' + w + 'v' + (143 - y) + 'a7 7 0 0 1-7 7h-' + (w - 14) + 'a7 7 0 0 1-7-7z" fill="' + farbe + '"/>' + (kr ? '<path d="M' + (x + w - 12) + ' 150a4 4 0 0 1 8 0zM' + (x + w - 4) + ' 149a3 3 0 0 0-4-3z" fill="#fff" opacity=".75"/>' : ''); }
  function gesicht(x, y, r, mx, my) {
    return '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="#fff"/><circle cx="' + (x + r * .22) + '" cy="' + y + '" r="' + r * .68 + '" fill="#23303a"/><circle cx="' + (x + r * .45) + '" cy="' + (y - r * .28) + '" r="' + r * .26 + '" fill="#fff"/>' +
      '<path d="M' + mx + ' ' + my + 'c4 5 11 5 16 0" fill="none" stroke="#23303a" stroke-width="2.6" stroke-linecap="round"/>';
  }
  function wange(x, y) { return '<ellipse cx="' + x + '" cy="' + y + '" rx="5.5" ry="3.8" fill="#ff7f8e" opacity=".55"/>'; }
  function dino(d) {
    var plan = d[1], h = d[2], a = d[3], muster = d[4], m = d[5], n = 'dk' + (++id);
    var c = f(h, 52, 58), s = f(h, 46, 45), hell = f(h, 62, 84), ak = f(a, 88, 62), aks = f(a, 72, 48), horn = '#fff3d9', horns = '#e2cda4';
    var hinten = '', vorn = '', koerper = '', bauch = '', fleck = [], kopf = '';
    if (plan === 'lang') {
      koerper = 'M5 118C30 124 42 100 62 86C82 73 108 74 124 82C134 84 137 66 137 46C137 22 150 9 169 11C187 13 195 27 188 38C182 47 171 45 164 48C158 52 160 92 147 112C136 130 74 132 52 122C36 116 20 126 5 118Z';
      hinten = bein(72, 108, 20, s) + bein(122, 106, 20, s); vorn = bein(56, 104, 22, c, 1) + bein(108, 106, 22, c, 1);
      bauch = '<ellipse cx="100" cy="130" rx="44" ry="17"/><path d="M150 100C164 80 158 60 166 46l-10 2c-6 16-2 38-14 56z"/>';
      fleck = [[74, 92, 6], [92, 85, 5], [110, 92, 6], [84, 104, 4], [143, 62, 4], [144, 78, 5]];
      if (m === 'dornen') hinten += '<path d="M120 86L96 66l26 8-16-26 26 14-10-32 22 20-4-32 18 22z" fill="' + ak + '"/>';
      else hinten += '<path d="M66 86l3-14 10 9 6-14 10 11 8-12 8 12 9-10 3 14z" fill="' + ak + '"/>';
      kopf = gesicht(168, 25, 6.5, 172, 36) + wange(166, 38);
    } else if (plan === 'platten') {
      koerper = 'M4 104C26 110 38 84 62 70C88 55 122 64 138 88C146 96 152 92 162 88C180 82 196 92 194 106C192 119 174 121 158 120C144 134 72 138 52 124C36 116 18 116 4 104Z';
      hinten = bein(74, 112, 20, s) + bein(126, 112, 19, s); vorn = bein(56, 108, 23, c, 1) + bein(108, 110, 21, c, 1);
      bauch = '<ellipse cx="100" cy="134" rx="46" ry="15"/>'; fleck = [[70, 88, 5], [90, 80, 6], [112, 84, 5], [82, 100, 5], [104, 102, 5]];
      var pl = m === 'rund' ? [[46, 88, -42, .8], [66, 72, -22, 1.1], [90, 62, -4, 1.3], [114, 66, 16, 1.1], [133, 82, 38, .8]] : [[40, 92, -48, .9], [58, 77, -32, 1], [77, 67, -14, 1.05], [97, 63, 2, 1], [116, 68, 18, .9], [132, 81, 36, .75]];
      hinten += pl.map(function (p) { return '<g transform="translate(' + p[0] + ' ' + p[1] + ') rotate(' + p[2] + ') scale(' + p[3] + ')">' + (m === 'rund' ? '<path d="M-7 6L-14-12 0-31 14-12 7 6z" fill="' + ak + '" stroke="' + ak + '" stroke-width="4" stroke-linejoin="round"/><path d="M0-31L14-12 7 6H0z" fill="' + aks + '" opacity=".45"/>' : '<path d="M-7 6L0-34 7 6z" fill="' + ak + '" stroke="' + ak + '" stroke-width="3" stroke-linejoin="round"/><path d="M0-34L7 6H0z" fill="' + aks + '" opacity=".45"/>') + '</g>'; }).join('');
      hinten += '<path d="M10 106L2 84l14 18zM22 108l-2-22 11 18z" fill="' + horn + '"/>';
      kopf = gesicht(172, 98, 6.3, 176, 109) + wange(168, 110);
    } else if (plan === 'panzer') {
      koerper = 'M22 112C36 112 40 92 60 82C88 68 124 70 142 88C152 84 170 82 182 92C194 102 190 120 174 122C164 123 156 122 150 122C136 136 70 136 54 126C42 122 30 122 22 120Z';
      hinten = bein(74, 114, 20, s) + bein(128, 114, 19, s) + (m === 'keinekeule' || m === 'stachel' ? '<path d="M39 100.5C31 108 21 111.5 4 118C18 121 40 122 54 126z" fill="' + c + '"/>' : '<circle cx="16" cy="110" r="13" fill="' + aks + '"/><circle cx="13" cy="106" r="7" fill="' + ak + '"/>');
      vorn = bein(56, 110, 23, c, 1) + bein(108, 112, 21, c, 1); bauch = '<ellipse cx="102" cy="134" rx="48" ry="13"/>';
      kopf = '<path d="M50 104C54 74 82 62 104 64C128 66 142 80 146 100C118 110 78 112 50 104Z" fill="' + s + '"/>' + [[66, 96], [84, 100], [103, 101], [122, 98], [138, 93], [74, 83], [92, 86], [111, 86], [128, 82], [86, 72], [105, 71]].map(function (p) { return '<path d="M' + (p[0] - 7) + ' ' + (p[1] + 4) + 'Q' + p[0] + ' ' + (p[1] - 12) + ' ' + (p[0] + 7) + ' ' + (p[1] + 4) + 'z" fill="' + ak + '"/>'; }).join('');
      if (m === 'stachel') kopf += '<path d="M138 102l10-32 6 30zM122 106l4-30 12 27z" fill="' + horn + '"/>';
      kopf += '<path d="M156 90l-6-15 14 9z" fill="' + horn + '"/>' + gesicht(168, 99, 6.3, 171, 111) + wange(164, 112);
    } else if (plan === 'horn') {
      koerper = 'M8 112C26 112 36 88 56 78C78 67 112 70 126 84C140 96 140 118 124 126C104 134 66 134 50 124C36 118 20 120 8 112Z';
      hinten = bein(66, 112, 20, s) + bein(112, 112, 19, s); vorn = bein(48, 108, 23, c, 1) + bein(96, 110, 22, c, 1);
      bauch = '<ellipse cx="88" cy="134" rx="42" ry="14"/>'; fleck = [[62, 90, 5], [80, 82, 6], [70, 104, 5], [92, 98, 5]];
      var fr = ''; for (var i = 0; i < 9; i++) { var w = (128 + i * 27) * Math.PI / 180, R = m === 'null' ? 30 : 38, x = 131 + Math.cos(w) * R, y = 74 + Math.sin(w) * R; fr += m === 'kranz' && i < 7 ? '<path transform="translate(' + x + ' ' + y + ') rotate(' + (128 + i * 27 + 90) + ')" d="M-7 4L0-26 7 4z" fill="' + horn + '"/>' : '<circle cx="' + x + '" cy="' + y + '" r="6" fill="' + ak + '"/>'; }
      var rr = m === 'null' ? 30 : 38;
      kopf = fr + '<circle cx="131" cy="74" r="' + rr + '" fill="' + aks + '"/><circle cx="131" cy="74" r="' + (rr - 6) + '" fill="' + ak + '"/>' +
        '<circle cx="117" cy="58" r="5.5" fill="' + aks + '"/><circle cx="133" cy="50" r="5.5" fill="' + aks + '"/><circle cx="111" cy="75" r="5" fill="' + aks + '"/>';
      if (m === 'drei') kopf += '<path d="M150 68C156 50 168 40 182 36C178 50 172 62 162 74z" fill="' + horns + '"/>';
      kopf += '<path d="M118 84C118 66 134 58 150 62C168 66 176 78 188 90C194 97 190 106 180 108C166 112 146 114 134 108C124 104 118 96 118 84Z" fill="' + c + '"/><path d="M176 81C184 86 194 94 191 101C189 107 182 108 176 109z" fill="' + horn + '"/>';
      if (m === 'drei') kopf += '<path d="M136 70C138 50 148 36 162 28C162 44 158 58 150 72z" fill="' + horn + '"/><path d="M164 76l8-15 6 21z" fill="' + horn + '"/>';
      if (m === 'kranz') kopf += '<path d="M162 76l11-32 6 38z" fill="' + horn + '"/>';
      if (m === 'haken') kopf += '<path d="M160 76C160 58 172 50 190 56C178 60 178 72 180 84z" fill="' + horn + '"/>';
      kopf += gesicht(148, 82, 7, 158, 99) + wange(145, 99);
    } else if (plan === 'schnabel') {
      koerper = 'M4 110C28 116 44 92 64 78C82 66 104 70 114 54C119 36 134 26 152 28C166 29 174 38 186 42C197 46 197 58 185 60C172 62 156 60 150 68C148 92 142 114 124 124C102 134 66 132 52 122C36 118 18 122 4 110Z';
      hinten = '<path d="M112 92c14 4 18 16 16 30" stroke="' + s + '" stroke-width="13" fill="none" stroke-linecap="round"/>' + bein(76, 106, 21, s); vorn = bein(56, 102, 25, c, 1) + '<path d="M122 90c14 6 18 18 15 32" stroke="' + s + '" stroke-width="16" fill="none" stroke-linecap="round"/><path d="M122 90c14 6 18 18 15 32" stroke="' + c + '" stroke-width="12" fill="none" stroke-linecap="round"/>';
      bauch = '<path d="M150 66C150 100 136 128 96 134L90 118C122 116 132 92 136 64z"/>'; fleck = [[66, 90, 6], [84, 82, 5], [100, 88, 6], [80, 102, 4], [114, 76, 4]];
      if (m === 'rohr') hinten += '<path d="M150 34C130 30 112 18 98 6C96 20 116 40 138 46z" fill="' + ak + '"/>';
      if (m === 'helm') hinten += '<path d="M118 42C120 10 146 0 164 34z" fill="' + ak + '"/><path d="M130 40C132 22 144 14 154 34z" fill="' + aks + '" opacity=".5"/>';
      if (m === 'beil') hinten += '<path d="M130 38L118 12 146 4 160 30zM130 36L108 32l18 14z" fill="' + ak + '" stroke="' + ak + '" stroke-width="3" stroke-linejoin="round"/>';
      if (!m) hinten += '<path d="M62 80l2-11 9 6 5-11 8 8 8-10 6 9 10-9-2 16z" fill="' + ak + '"/>';
      kopf = '<path d="M176 38C188 40 198 46 196 53C194 60 184 61 174 61C178 54 179 46 176 38Z" fill="' + horns + '"/>' + gesicht(152, 41, 6.8, 157, 53) + wange(150, 54);
    } else { // jaeger und kuppel
      koerper = 'M4 84C26 98 46 80 68 74C84 70 92 62 94 46C97 22 118 13 142 15C168 17 188 28 187 44C186 60 166 64 144 65C139 84 134 104 116 114C98 124 74 120 62 108C44 106 18 104 4 84Z';
      if (m === 'schnabel' || m === 'krallen') koerper = 'M4 84C26 98 46 80 68 74C88 70 104 62 108 42C111 22 126 13 143 15C162 17 178 28 177 38C176 49 160 52 146 53C139 80 134 104 116 114C98 124 74 120 62 108C44 106 18 104 4 84Z';
      function lauf(x, col, k) { return '<ellipse cx="' + x + '" cy="106" rx="18" ry="19" fill="' + col + '"/><path d="M' + (x - 9) + ' 114l-2 22c0 4 0 14 8 14h20c6 0 6-9 0-10l-9-3 2-20z" fill="' + col + '"/>' + (k ? '<path d="M' + (x + 8) + ' 150a4 4 0 0 1 8 0zM' + (x + 15) + ' 148a4 4 0 0 1 7 2h-7z" fill="#fff" opacity=".8"/>' : ''); }
      hinten = lauf(112, s); vorn = lauf(86, c, 1);
      bauch = '<path d="M144 62C140 100 126 122 88 124L96 106C122 104 124 82 128 62z"/>'; fleck = [[62, 86, 5], [78, 82, 5], [96, 74, 5], [104, 40, 4], [84, 96, 5], [106, 58, 4]];
      var arm = 'M128 82c8 0 12 4 14 10m0 0l6 0m-6 0l3 5';
      if (m === 'krallen') { vorn += '<path d="M124 78c12 2 18 8 20 18" stroke="' + s + '" stroke-width="9" fill="none" stroke-linecap="round"/><path d="M137 98C150 98 164 108 168 122C156 114 146 110 135 106zM140 92C156 88 172 94 180 106C166 102 152 102 140 101z" fill="' + horn + '" stroke="' + horns + '"/>'; }
      else if (m === 'feder') vorn += '<path d="M118 78C132 76 144 84 150 96C142 96 140 102 134 100C130 106 126 102 122 102C116 96 112 84 118 78Z" fill="' + ak + '"/>';
      else vorn += '<path d="' + arm + '" stroke="' + s + '" stroke-width="6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>';
      if (m === 'segel') hinten += '<path d="M30 96C26 34 58 -4 92 14C100 30 98 52 92 78z" fill="' + ak + '"/><path d="M48 84L44 44M62 78l-2-48M77 74l2-50" stroke="' + aks + '" stroke-width="3" stroke-linecap="round"/>';
      else if (plan === 'kuppel') hinten += '<path d="M106 32C106 4 146-2 156 22z" fill="' + ak + '"/>';
      else if (m === 'feder') hinten += '<path d="M104 34L84 26l18-2-12-14 20 8-2-14 18 14zM12 90L-2 70l18 12zM26 94L16 72l18 16z" fill="' + ak + '"/>';
      else if (m === 'kamm') hinten += '<path d="M116 22C118-2 142-4 154 20z" fill="' + ak + '"/>';
      else hinten += '<path d="M50 84l2-13 10 7 5-13 10 7 5-15 11 5 0-16 10 2 0 20-30 24z" fill="' + ak + '"/>';
      if (m === 'horn') kopf += '<path d="M130 20L126 0l16 16z" fill="' + horn + '"/><path d="M144 18l2-17 12 18z" fill="' + horns + '"/>';
      if (plan === 'kuppel') kopf += [[102, 40], [106, 32], [101, 49]].map(function (p) { return '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="4" fill="' + horn + '"/>'; }).join('');
      if (m === 'schnabel' || m === 'krallen') kopf += '<path d="M164 24C176 28 180 36 176 42C172 48 164 50 158 51C164 44 166 34 164 24Z" fill="' + horns + '"/>' + gesicht(142, 29, 6.5, 144, 42) + wange(137, 42);
      else { kopf += gesicht(138, 33, 7.5, 156, 50) + wange(140, 51); if (d[6] === 'f') kopf += '<path d="M161 52.500l3 6 3-5z" fill="#fff"/>'; }
    }
    var mu = muster === 'punkte' ? fleck.map(function (p) { return '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="' + p[2] + '" fill="' + s + '"/>'; }).join('') :
      muster === 'streifen' ? fleck.map(function (p) { return '<path d="M' + (p[0] - 3) + ' ' + (p[1] - 13) + 'q8 10 2 22" stroke="' + s + '" stroke-width="5.500" fill="none" stroke-linecap="round"/>'; }).join('') : '';
    return '<svg viewBox="-4 -10 208 164" aria-hidden="true"><defs><clipPath id="' + n + '"><path d="' + koerper + '"/></clipPath></defs><ellipse cx="98" cy="150" rx="74" ry="4.500" fill="#1b2b22" opacity=".14"/>' +
      hinten + '<path d="' + koerper + '" fill="' + c + '"/><g clip-path="url(#' + n + ')"><g fill="' + hell + '">' + bauch + '</g>' + mu + '</g>' + vorn + kopf + '</svg>';
  }
  // Ei: Farbton je Bereich, risse 0 bis 4 (4 = schluepft gleich)
  var EIFARBE = { plus: [152, 45], minus: [348, 25], einmaleins: [250, 45], quadrat: [28, 200], komma: [212, 45], brueche: [326, 50], dezimalbrueche: [82, 30], bruchrechnen: [174, 20] };
  var RISS = ['M58 22l-8 10 9 8-6 9', 'M58 22l-8 10 9 8-6 9M22 66l11-6 6 9 10-7', 'M58 22l-8 10 9 8-6 9 8 10M16 66l12-6 6 9 10-7 9 8 8-9', 'M58 22l-8 10 9 8-6 9 8 10M8 68l11-7 8 9 9-9 10 9 9-10 9 9 10-8 8 6'];
  function ei(bereich, nr, risse) {
    var q = EIFARBE[bereich], k = 'ek' + (++id), g = f(q[0], 70, 88), t = f(q[0], 55, 66), u = f(q[1], 88, 68), v = nr % 3;
    var mu = v === 0 ? '<circle cx="28" cy="46" r="8" fill="' + t + '"/><circle cx="58" cy="60" r="10" fill="' + u + '"/><circle cx="30" cy="82" r="9" fill="' + u + '"/><circle cx="56" cy="90" r="6" fill="' + t + '"/><circle cx="46" cy="26" r="6" fill="' + u + '"/>'
      : v === 1 ? '<path d="M-2 44q11-12 22 0t22 0 22 0 22 0v14q-11 12-22 0t-22 0-22 0-22 0z" fill="' + t + '"/><path d="M-2 78q11-10 22 0t22 0 22 0 22 0v8H-2z" fill="' + u + '"/>'
        : '<path d="M-2 40l11 12 11-12 11 12 11-12 11 12 11-12 11 12 11-12v12L64 66 53 54 42 66 31 54 20 66 9 54-2 66z" fill="' + u + '"/><circle cx="24" cy="84" r="6" fill="' + t + '"/><circle cx="43" cy="90" r="6" fill="' + t + '"/><circle cx="62" cy="83" r="6" fill="' + t + '"/>';
    return '<svg viewBox="0 0 84 112" aria-hidden="true"><defs><clipPath id="' + k + '"><path d="M42 6C62 6 78 42 78 66C78 90 62 106 42 106S6 90 6 66C6 42 22 6 42 6Z"/></clipPath></defs><ellipse cx="42" cy="106" rx="28" ry="4" fill="#1b2b22" opacity=".16"/><g clip-path="url(#' + k + ')"><path d="M0 0h84v112H0z" fill="' + g + '"/>' + mu + '<path d="M66 20C74 60 66 96 30 108h54V20z" fill="' + f(q[0], 50, 40) + '" opacity=".13"/><ellipse cx="28" cy="32" rx="6" ry="11" transform="rotate(24 28 32)" fill="#fff" opacity=".7"/></g>' +
      (risse ? '<path d="' + RISS[Math.min(risse, 4) - 1] + '" fill="none" stroke="#3b3348" stroke-width="3.200" stroke-linejoin="round" stroke-linecap="round"/>' : '') + '</svg>';
  }
  function schale(bereich, oben) { var q = EIFARBE[bereich]; return oben ? '<svg viewBox="0 0 84 70" aria-hidden="true"><path d="M42 4C60 4 74 34 77 60L66 66 56 56 46 66 36 56 26 66 16 56 7 60C10 34 24 4 42 4Z" fill="' + f(q[0], 70, 88) + '"/><circle cx="30" cy="34" r="8" fill="' + f(q[0], 55, 66) + '"/><circle cx="54" cy="42" r="7" fill="' + f(q[1], 88, 68) + '"/></svg>'
    : '<svg viewBox="0 0 84 52" aria-hidden="true"><path d="M6 8l10-6 10 9 10-9 10 9 10-9 10 9 12-6C80 34 62 50 42 50S4 34 6 8Z" fill="' + f(q[0], 70, 88) + '"/><circle cx="28" cy="30" r="7" fill="' + f(q[1], 88, 68) + '"/><circle cx="56" cy="28" r="6" fill="' + f(q[0], 55, 66) + '"/></svg>'; }
  return { L: L, dino: dino, ei: ei, schale: schale };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = { DINOS: DINOS };
