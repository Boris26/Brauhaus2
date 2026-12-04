# Umstellung der PDF-Exporte auf BeerDataStore

## Inventar und Referenz

Die Referenz ist Brauhaus2 `42e1d5c`. PDFMake 0.2.20 und die eingebetteten Roboto-Schriften wurden beim ersten Export geladen. Die beiden sichtbaren Aktionen starteten einen Browser-Download. Der Stand enthält keine weitere PDF-Aktion, keine Vorschau, keinen eigenständigen Rezeptdruck und keinen separaten Zollbericht mit steuerlicher Berechnung.

| Aktion | Bisherige Daten und Berechnungen | Dokument und Dateiname |
| --- | --- | --- |
| „Einkaufsliste“ in der Rezeptliste | Gewähltes Rezept aus Redux, gegebenenfalls temporär auf Menge und Sudhausausbeute skaliert. Das bisherige PDF enthielt Rezeptname, Beschreibung, Stammwürze, Wasser, Kochdaten, Maischeschritte, Malz-, Hopfen- und Hefetabellen. Diese Auswahl bleibt erhalten. | A4 hoch, `{Rezeptname}.pdf` |
| „PDF exportieren“ in der Sudhistorie | Liste aus Redux nach Startjahr und Aktivstatus gefiltert. Das PDF berechnete Anzahl und Liter-Gesamtsumme und zeigte Name, Start, Ende, Liter, Stammwürze, Restextrakt, Notiz und Status. | Bisher A4 hoch mit automatischen Spaltenbreiten und wiederholter Tabellenüberschrift, `Fertig Gebraute.pdf` |

## Implementierung

Die vorhandenen Buttons dispatchen weiter Actions. Redux hält Lade- und Fehlerzustände getrennt je Dokumenttyp. Die Epics verhindern parallele Mehrfachanfragen pro Export, können den jeweils anderen Dokumenttyp unabhängig laden und führen den Browser-Download aus. Der Repository-Aufruf liest eine PDF-Antwort als Blob und übernimmt den UTF-8-Dateinamen aus `Content-Disposition`. Fehler erscheinen an der jeweiligen Ansicht, deren Button dann erneut bedienbar ist. Temporäre Links und Object-URLs werden freigegeben.

| Backend-Route unter `/api/database` | Übergabe |
| --- | --- |
| `GET /reports/shopping-list/{beer_id}/pdf` | Rezept-ID und optionale Zielmenge in Litern sowie Sudhausausbeute in Prozent |
| `GET /reports/finished-brews/pdf` | Startjahr und Aktivfilter der Tabelle |

BeerDataStore liest PostgreSQL über die bestehenden Repositories. Eine eigene PDF-Schicht trennt Datenbeschaffung und Rechenlogik vom Renderer. ReportLab wurde gegenüber browserbasierten Renderern und HTML/CSS-Renderern mit zusätzlichen Systemabhängigkeiten gewählt, weil es die benötigten Tabellen, Umbrüche, Schriften und In-Memory-Ausgabe in Python bereitstellt. ReportLab und die eigenen Schriften gehören zur App-venv. PDFMake, seine virtuellen Schriften, die TypeScript-Deklarationen und die drei clientseitigen PDF-Module sind entfernt. `pdf-lib` war bereits vor dieser Migration aus den Abhängigkeiten entfernt.

Die serverseitige Einkaufsliste verwendet dieselben Faktoren, Standardverluste und Rundungsregeln wie der interaktive Brauplan. Die UI-Skalierung bleibt für die Brauplanung erhalten. Der Export braucht keinen Rezept-Snapshot, da er aus der Liste gespeicherter Rezepte startet. Die Sudhistorie filtert und summiert auf dem Server. Der aktive Status, das Startjahr aus dem ISO-Datum und die Darstellung der Liter auf zwei Dezimalstellen bleiben erhalten. Die Sudhistorie ist für die acht Spalten jetzt quer gesetzt und chronologisch sortiert.

## Bundle-Messung

Beide CRA-Produktionsbuilds wurden mit identischem Versionsparameter erstellt. Unkomprimierte Dateigröße und gzip-Stufe 9 stammen aus den Build-Artefakten. „Initial“ ist der beim Aufruf von `/ingredients` tatsächlich übertragene JavaScript-Body in einem frischen Chromium-Kontext, über einen lokalen HTTP-Server mit gzip. Die Artefakte des neuen Builds wurden anhand der Source Maps auf PDF-Code und Schriften geprüft.

| Messwert | Vorher | Nachher |
| --- | ---: | ---: |
| Main-JS, raw / gzip | 727.377 / 205.479 B | 724.221 / 204.688 B |
| Initial übertragene JS-Daten, gzip | 223.526 B | 222.771 B |
| Alle JS-Dateien, raw / gzip | 4.177.011 / 1.528.297 B | 1.786.770 / 496.700 B |
| Anzahl JS-Dateien | 26 | 24 |
| Entfallener PDF-Engine-Chunk, raw / gzip | 1.560.253 / 581.818 B | 0 B |
| Entfallener PDF-Font-Chunk, raw / gzip | 830.084 / 449.985 B | 0 B |
| Einträge im npm-Lockfile | 1.821 | 1.803 |

Ein direktes Paket und 17 transitive Lockfile-Einträge entfielen. Der Build enthält keine PDF-Engine oder PDF-Schriften mehr.

## Referenzvergleich und Messung im Backend

Beide Browser-Versionen exportierten über ihre jeweiligen Buttons aus demselben lokalen PostgreSQL-14-Testdatenbestand. Der Brauplan hatte 20 l und 65 % Ausbeute. Die Sudhistorie war auf aktive Sude im Jahr 2026 gefiltert. Die Dateinamen blieben `Märzen & Weißbier.pdf` und `Fertig Gebraute.pdf`. Beide Dokumentpaare wurden mit Poppler gerendert und als Text geprüft.

- Einkaufsliste: Hauptguss 5,76 l, Nachguss 21,78 l, Hopfen 24,69 g und Hefe 2 stimmen mit der Referenz überein. Das alte PDF schrieb für Malz die Grammzahl 1920 unter die Spalteneinheit kg. Das neue PDF druckt dieselbe Menge als 1,92 kg. Hopfengaben erhalten die gespeicherte Zeiteinheit.
- Sudhistorie: Ein aktiver Sud mit 12,35 l erscheint im Export. Inaktive Sude und das Vorjahr werden ausgeschlossen. Notizen und Umlaute sind erhalten. Datum und Dezimaltrennzeichen sind einheitlich deutsch formatiert.
- Beide verwenden jetzt Bitstream Vera, gemeinsame Tabellenlinien, wiederholte Tabellenüberschriften und Seitenzahlen. Die Einkaufsliste bleibt im Hochformat, die Sudhistorie erhält im Querformat breitere Felder für Namen und Notizen.

Die Zeit ist der Median von fünf warmen Python-Läufen für Berechnung und Rendering in Speicher, ohne HTTP- und Datenbanklatenz. Die Spitzenwerte stammen aus einem separaten `tracemalloc`-Lauf und erfassen Python-Allokationen, nicht den gesamten Prozessspeicher.

| Szenario | Zeit | PDF-Größe | Python-Spitze | Seiten |
| --- | ---: | ---: | ---: | ---: |
| Einkaufsliste, Referenz | 11,5 ms | 64.947 B | 0,54 MiB | 1 |
| Sudhistorie, Referenz | 6,3 ms | 42.701 B | 0,46 MiB | 1 |
| Einkaufsliste, 450 Malzzeilen | 96,6 ms | 82.128 B | 2,19 MiB | 12 |
| Sudhistorie, 1.000 Sude | 879,3 ms | 129.622 B | 23,11 MiB | 38 |

Die alten Referenz-PDFs waren 27.651 B und 16.884 B groß. Die größeren neuen Dateien enthalten eingebettete Vera-Schriften. Der HTTP-Body bleibt für die erwarteten Downloadgrößen klein, und der Backend-Zeilen- und Textgrenzwert begrenzt die Arbeit pro Request.

## Abnahme und Rollout

- Alle 371 Backend-Tests gegen einen isolierten PostgreSQL-14-Cluster bestanden, darunter 16 PDF-Tests. Abgedeckt sind Skalierung, Header und extrahierter PDF-Text, leere Berichte, mehrseitige Tabellen, paralleles Rendering, Grenzen und Fehlerantworten.
- Produktionsbuild und TypeScript-Prüfung abgeschlossen. 25 Tests der betroffenen Frontend-Suites bestanden. Die bestehende Datums-Textabfrage im Sudhistorien-Test schlug auch im unveränderten Referenzstand fehl.
- Chromium prüfte beide Downloads, die ursprünglichen Dateinamen und einen Backend-Fehler mit erfolgreichem Neuversuch. Die Integration lief mit simulierten Controller-Antworten und echtem PostgreSQL.
- Eine lokale Caddy-Instanz prüfte `/api/database/ready`, den bestehenden JSON-Rezeptaufruf und beide PDF-Responses über dasselbe Präfix. Produktive Hosts und Daten wurden für die Abnahme nicht verwendet.
- Zuerst BeerDataStore aktualisieren, anschließend dessen bestehende JSON- und neue PDF-Aufrufe über Caddy prüfen. Erst dann Brauhaus2 ausrollen. Die aktuell veröffentlichte UI nutzt während des Backend-Updates ihre bisherigen JSON-Endpunkte.
- Der geplante Server-Installer verwendet für diese Funktionen die App-venv aus BeerDataStore `requirements.txt`. Die Tests liefen lokal gegen PostgreSQL 14 mit Python 3.12. Der projektseitige PostgreSQL-Workflow verwendet Ubuntu 22.04 und Python 3.10. [Installer Issue #90](https://github.com/Boris26/BeerDataStore/issues/90)

## Geänderte Dateien

### Brauhaus2

- `docs/codex/app-context.md`
- `docs/codex/compatibility/cross-repo-contracts.md`
- `docs/codex/dependencies.md`
- `docs/codex/interfaces.md`
- `docs/codex/server-pdf-migration.md`
- `package-lock.json`
- `package.json`
- `src/actions/actions.ts`
- `src/containers/MainView/BeerRecipes/Table/Table.connect.ts`
- `src/containers/MainView/BeerRecipes/Table/Table.test.tsx`
- `src/containers/MainView/BeerRecipes/Table/Table.tsx`
- `src/containers/MainView/FinishBrewsBeers/FinishedBrewsTable/FinishedBrewsTable.connect.ts`
- `src/containers/MainView/FinishBrewsBeers/FinishedBrewsTable/FinishedBrewsTable.test.tsx`
- `src/containers/MainView/FinishBrewsBeers/FinishedBrewsTable/FinishedBrewsTable.tsx`
- `src/epics/beerEpics.ts`
- `src/epics/pdfReports.test.ts`
- `src/model/PdfReport.ts`
- `src/reducers/beerReducer.ts`
- `src/repositorys/PdfReportRepository.test.ts`
- `src/repositorys/PdfReportRepository.ts`
- `src/types/pdfmake.d.ts`
- `src/utils/downloadPdf.test.ts`
- `src/utils/downloadPdf.ts`
- `src/utils/pdf/PdfGenerator.ts`
- `src/utils/pdf/finishedBrewStrategy.ts`
- `src/utils/pdf/shoppingListPdfStrategy.ts`

### BeerDataStore

- `Beer/repository/FinishedBeerRepository.py`
- `Reports/__init__.py`
- `Reports/data.py`
- `Reports/documents.py`
- `Reports/errors.py`
- `Reports/layout.py`
- `Reports/routes.py`
- `app.py`
- `docs/codex/compatibility/cross-repo-contracts.md`
- `docs/codex/exports/backend-api-contract.md`
- `docs/codex/interfaces.md`
- `docs/codex/report-pdfs.md`
- `openapi_contract.py`
- `requirements-test.txt`
- `requirements.txt`
- `tests/test_pdf_reports.py`
