# Ansichtswechsel und Bundle-Größe

## Fehlerursachen

Die Desktop- und Mobilansichten werden über `React.lazy` geladen. Die vorhandenen Suspense-Grenzen zeigten einen Ladehinweis, solange der Import offen war. Ein abgelehnter Import oder ein Renderfehler wurde jedoch an den App-Root weitergereicht. Im Referenzbuild ließ sich der vollständig leere Root reproduzieren, indem Chromium den beim ersten Wechsel nach „Version“ angeforderten Webpack-Chunk blockierte. Der Browser meldete `Loading chunk … failed`. Unbekannte numerische View-Werte konnten auf dem Desktop unabhängig davon einen leeren `IndexContent` erzeugen, da die Desktopprüfung jeden Wert erlaubte.

Die Shell aus `AppContainer`, festem Header, `Index` und `IndexContent` begrenzt den sichtbaren Bereich auf den Viewport. Der graue Hintergrund blieb im reproduzierten Fall erhalten, nachdem React den Seiteninhalt entfernt hatte. Weder ein neuer Viewport-Offset noch eine pauschale Overflow-Änderung ist für diese Fehlerpfade erforderlich.

Die bisherigen Redux-Fehlermeldungen stammen aus Anwendungsaktionen und Epics. Lade- und Renderfehler einer React-Ansicht erreichten diesen Pfad bisher nicht. Die neue Fehlergrenze protokolliert sie direkt und hält den Header bedienbar.

Beim atomaren Releasewechsel bleibt in offenen Tabs die Webpack-Runtime des alten Builds aktiv. Sie verwendet für noch nicht besuchte Ansichten die alten, gehashten URLs. Der alte Releaseordner liegt zwar weiterhin auf dem Host, doch Caddy bedient die URL aus dem aktiven Document Root. Ein fehlender alter Chunk kann dort als 404 oder als HTML aus dem SPA-Fallback ankommen. Der Service Worker liefert keine Ersatzantwort und veranlasst keinen Reload. Ob derselbe Auslöser bei jedem gemeldeten Vorfall vorlag, lässt sich ohne Browser- oder Caddy-Logs der Installation nicht feststellen.

## Änderungen

- Desktop und Mobil legen Suspense und Error Boundary direkt um die jeweilige Ansicht. Navigation, Redux und die globalen Sicherheits- und Wiederherstellungsdialoge bleiben außerhalb. Die Rückmeldung erscheint beim Laden sofort und bietet nach einem Fehler oder einem nach 45 Sekunden noch offenen Import eine manuelle Wiederholung. Diese legt eine neue Lazy-Instanz an. Die Konsole protokolliert Phase, Ansicht, UI-Version, Pfad, Fehler und Komponentenstack.
- View-Werte werden gegen das Enum und den UI-Modus geprüft. Die Rückfallansicht ist die Hauptansicht auf dem Desktop und die Produktion im Controller-Modus. Messdaten behalten ihren Direktlink. Der Ansichtswechsel löst keinen Browser-Reload aus.
- Das Deployment übernimmt gehashte statische Assets vor dem Umschalten. Neue HTML-, Versions- und Manifest-Dateien stammen aus dem ausgewählten Release. Upload- und HTTP-Prüfung prüfen weiterhin die originalen Artefakt-Digests. Der lokale Deployment-Test verwendet isolierte Releaseordner und einen HTTP-Server. Die produktive Caddy-Installation war nicht Teil der Prüfung.

## Bundle-Analyse

Der Referenzbuild und der gemessene Fix basieren auf `2dae6f6`. Beide Builds wurden mit dem CRA-Produktionsbefehl und den vorhandenen Source Maps erstellt. Die Zuordnung über die Mapping-Intervalle ergibt ungefähre Anteile des minifizierten Codes. Komprimierte Größen wurden mit gzip-Stufe 9 separat pro Datei gemessen.

| Fundstelle | Zuordnung und Entscheidung |
| --- | --- |
| PDF | `index.tsx → store.ts → beerEpics.ts → PdfGenerator.ts` zog PDFMake und die Font-VFS in das Main-Bundle. Die Font-VFS belegte rund 830 kB im minifizierten Code, Fontkit rund 253 kB, der PDFKit-Fork rund 107 kB und die PDF-bezogenen eingebetteten Core-JS-Module rund 428 kB. Engine und Schriften werden jetzt erst bei einem PDF-Export angefordert. |
| MUI | Der Header und die globalen Dialoge benötigen MUI v5 beim Start. Symbolimporte verweisen auf einzelne Module. Die von Webpack aus den MUI-Barrels behaltenen Module werden gemeinsam mit dem Shell-Code beziehungsweise den nutzenden Ansichten geladen. Für MUI v4 gab es keinen Quellimport. Das Paket wurde entfernt. |
| Bootstrap und Font Awesome | Bootstrap-CSS bleibt global für das bestehende Layout und die Dienstklassen. React Bootstrap wurde nicht importiert. Font Awesome wurde als komplettes CSS in der Produktion geladen, ohne dass die UI die Icon-Klassen verwendete. Die ungenutzten Font-Awesome-Pakete und das CSS wurden entfernt. |
| Lodash | Die CommonJS-Barrel-Imports zogen für einzelne Hilfsfunktionen das große Gesamtmodul in Lazy-Chunks. Direkte Funktionsimporte reduzieren diesen Code. Recharts verwendet außerdem sein eigenes `lodash-es`. |
| Charts und Canvas | Recharts war bereits auf Lazy-Chunks beschränkt und bleibt dort. React Google Charts und pdf-lib wurden nicht importiert und wurden entfernt. Konva und React-Konva stehen nur im unverdrahteten Timeline-Quellmodul und erscheinen in keinem Produktionschunk. Eine Entfernung dieses Moduls ist separat möglich. |
| Mehrfachversionen | Der Lockfile enthält React und React DOM 18.2.0 sowie je 16.0.0 unter einer transitiven Abhängigkeit. Es gibt je eine MUI-v5-Version pro Paket. Die Produktions-Source-Maps weisen nur eine React-Laufzeit und eine React-DOM-Laufzeit aus. Die zweite Version im Lockfile wurde daher in diesem Task nicht angefasst. |

## Vorher und nachher

Alle Größen sind in Byte angegeben. „Raw / gzip“ summiert die Dateien jeweils unkomprimiert und einzeln gzip-komprimiert. Beim Start auf `/ingredients` enthält die gemessene JS-Übertragung das Main-Bundle und die sofort benötigten Lazy-Chunks. Der nächste Klick öffnet erstmals „Version“.

| Messgröße | Vorher | Nachher |
| --- | ---: | ---: |
| Main-Bundle und JS-Entrypoint, raw / gzip | 3.114.769 / 1.237.831 | 727.421 / 205.512 |
| Alle JavaScript-Dateien, raw / gzip | 4.220.948 / 1.545.256 | 4.176.858 / 1.528.375 |
| Alle JS- und CSS-Dateien, raw / gzip | 4.784.921 / 1.640.800 | 4.634.448 / 1.601.822 |
| JS-Dateien gesamt / asynchron | 23 / 22 | 26 / 25 |
| CSS-Dateien | 13 | 12 |
| Gesamtartefakt ohne Source Maps und Lizenzdateien, raw / gzip | 10.229.184 / 6.669.140 | 9.130.854 / 6.033.679 |
| Beim Start übertragener JS-Body, gzip | 1.258.300 | 223.512 |
| Navigation bis „Zutatenverwaltung“ sichtbar, Median | 7.929 ms | 2.201 ms |
| Erster Wechsel nach „Version“, Median | 230 ms | 227 ms |

Messung in Chromium mit je fünf frischen Browserkontexten, 1440 × 900 Pixeln, deaktiviertem HTTP-Cache und blockiertem Service Worker. Der lokale HTTP-Server lieferte gzip-Kompression. Die CDP-Drosselung war für beide Builds gleich eingestellt (100 ms Latenz, 200.000 Byte/s Download, 100.000 Byte/s Upload). Die API-Antworten waren simuliert. Die nahezu gleiche Zeit für den ersten Wechsel nach „Version“ liegt im Streubereich dieser Messung.

### Einzeldateien

| Vorher | Raw / gzip | Nachher | Raw / gzip |
| --- | ---: | --- | ---: |
| `css/131.2c4db2eb.chunk.css` | 39.101 / 7.709 | `css/201.a4f33509.chunk.css` | 7.972 / 1.767 |
| `css/201.a4f33509.chunk.css` | 7.972 / 1.767 | `css/25.aab380df.chunk.css` | 1.511 / 657 |
| `css/311.f65af2dc.chunk.css` | 1.512 / 658 | `css/285.11bd36fe.chunk.css` | 39.101 / 7.709 |
| `css/360.aa7f02a5.chunk.css` | 30.425 / 5.229 | `css/360.aa7f02a5.chunk.css` | 30.425 / 5.229 |
| `css/456.76debd01.chunk.css` | 11.784 / 2.469 | `css/456.76debd01.chunk.css` | 11.784 / 2.469 |
| `css/502.29ce3025.chunk.css` | 19.836 / 3.465 | `css/502.29ce3025.chunk.css` | 19.836 / 3.465 |
| `css/632.f1822029.chunk.css` | 21.439 / 3.797 | `css/632.f1822029.chunk.css` | 21.439 / 3.797 |
| `css/675.16ec3206.chunk.css` | 9.651 / 2.184 | `css/675.16ec3206.chunk.css` | 9.651 / 2.184 |
| `css/749.f9926303.chunk.css` | 106.463 / 22.105 | `css/752.004fe8d9.chunk.css` | 28.479 / 4.394 |
| `css/752.004fe8d9.chunk.css` | 28.479 / 4.394 | `css/80.f72f059d.chunk.css` | 4.261 / 1.096 |
| `css/80.f72f059d.chunk.css` | 4.261 / 1.096 | `css/937.4d88835c.chunk.css` | 10.705 / 2.184 |
| `css/937.4d88835c.chunk.css` | 10.705 / 2.184 | `css/main.66ba9592.css` | 272.426 / 38.496 |
| `css/main.83634938.css` | 272.345 / 38.487 | `js/167.47a31a0e.chunk.js` | 17.368 / 5.586 |
| `js/131.26f49336.chunk.js` | 101.813 / 27.247 | `js/201.2c4638ce.chunk.js` | 41.146 / 10.407 |
| `js/167.9b5e72c7.chunk.js` | 17.299 / 5.548 | `js/206.e80c283a.chunk.js` | 86.527 / 21.888 |
| `js/201.86155bbe.chunk.js` | 41.007 / 10.340 | `js/221.baba70a3.chunk.js` | 24.482 / 8.113 |
| `js/206.d42ff3b7.chunk.js` | 86.419 / 21.818 | `js/25.15a5aa8a.chunk.js` | 4.327 / 1.351 |
| `js/311.f2628b38.chunk.js` | 4.367 / 1.352 | `js/285.5951b210.chunk.js` | 94.315 / 25.053 |
| `js/360.7304d89e.chunk.js` | 20.310 / 5.696 | `js/360.2afd654f.chunk.js` | 20.345 / 5.720 |
| `js/444.e3e2830d.chunk.js` | 12.095 / 3.862 | `js/435.087215cf.chunk.js` | 1.560.253 / 581.821 |
| `js/456.8ecc8dfb.chunk.js` | 22.276 / 6.709 | `js/444.22234791.chunk.js` | 12.127 / 3.882 |
| `js/477.6c9aacc5.chunk.js` | 9.138 / 2.823 | `js/456.219810cd.chunk.js` | 26.057 / 8.027 |
| `js/49.052f9433.chunk.js` | 75.265 / 26.214 | `js/477.8d601279.chunk.js` | 9.223 / 2.847 |
| `js/502.c48988b2.chunk.js` | 89.441 / 22.540 | `js/502.1508b416.chunk.js` | 89.565 / 22.613 |
| `js/601.2b0f139b.chunk.js` | 334.799 / 91.061 | `js/601.85ef0a76.chunk.js` | 335.532 / 91.363 |
| `js/605.eee1ad8d.chunk.js` | 21.780 / 7.627 | `js/605.ab753741.chunk.js` | 21.847 / 7.660 |
| `js/632.3abad4d4.chunk.js` | 70.576 / 17.163 | `js/632.7ce29839.chunk.js` | 65.028 / 15.066 |
| `js/675.feb34c69.chunk.js` | 19.744 / 5.175 | `js/675.769d8a21.chunk.js` | 19.783 / 5.208 |
| `js/693.e309e992.chunk.js` | 14.966 / 5.206 | `js/693.e1745dea.chunk.js` | 15.024 / 5.235 |
| `js/752.580e0602.chunk.js` | 48.148 / 13.530 | `js/752.371b2003.chunk.js` | 48.217 / 13.582 |
| `js/77.53b258f3.chunk.js` | 60.676 / 17.896 | `js/77.3d1242f4.chunk.js` | 60.730 / 17.943 |
| `js/80.712b6417.chunk.js` | 13.943 / 4.064 | `js/80.41776a6a.chunk.js` | 13.970 / 4.078 |
| `js/929.540d3bba.chunk.js` | 7.289 / 2.228 | `js/834.1b5e8b96.chunk.js` | 830.087 / 449.987 |
| `js/937.bf8c1ff2.chunk.js` | 31.503 / 8.561 | `js/836.cbfcc61a.chunk.js` | 11.285 / 3.837 |
| `js/938.725a40f6.chunk.js` | 3.325 / 765 | `js/929.1097f14d.chunk.js` | 7.303 / 2.241 |
| `js/main.03f8b3a3.js` | 3.114.769 / 1.237.831 | `js/937.24b6331b.chunk.js` | 31.564 / 8.584 |
| – | – | `js/938.82408c04.chunk.js` | 3.332 / 771 |
| – | – | `js/main.2b925274.js` | 727.421 / 205.512 |

## Abnahme

- Produktionsbuild und TypeScript-Prüfung abgeschlossen. 33 gezielte Jest-Tests in acht Suites bestanden, einschließlich globalem Heizungsalarm bei einem Renderfehler. Für Jest wurde Axios über die vorhandene CommonJS-Datei aufgelöst.
- Chromium prüfte alle neun Hauptnavigationseinträge, 50 schnelle Klicks, den Messdaten-Direktlink, verzögertes Laden, abgebrochene Chunks mit erfolgreichem Neuversuch auf Desktop und Mobil sowie den PDF-Download. Der simulierte Renderfehler wird zusätzlich vom Jest-Test abgedeckt.
- Die Deployment-Prüfung umfasste HTTP-Digestprüfung, Rückkehr zum vorherigen Root nach HTTP-Fehler, atomaren Releasewechsel und Rollback. Je ein bereits geöffneter Chromium-Tab konnte nach Publish beziehungsweise Rollback erstmals einen Chunk seiner ursprünglichen Version laden.
- Größere Folgemaßnahmen sind die separate Bewertung des globalen Bootstrap-CSS, die Aufräumung nicht eingebundener Diagrammkomponenten und eine Speicherstrategie für historische Releases. Die globale Heizungs- und Wiederherstellungslogik bleibt beim App-Start verfügbar.
