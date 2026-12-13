# SettingsPage in Brauhaus2

Das Redesign basiert auf `c182b98` von `origin/master`. Dieser Stand enthält die vorhandene `ControllerSection`, die Sensorzuordnung, die Temperaturregelung und die Temperaturkalibrierung.

## Navigation und Routing

`/settings` öffnet „Oberfläche“. Die folgenden Pfade funktionieren als Direktlinks und bleiben nach einem Reload sowie beim Vor- und Zurücknavigieren erhalten. Ein unbekannter Unterpfad wird auf `/settings/appearance` normalisiert. Desktop und Mobil verwenden denselben Settings-Bereich im vorhandenen Redux- und History-Routing.

| Gruppe | Einstellungsbereich | Pfad |
| --- | --- | --- |
| Allgemein | Oberfläche | `/settings/appearance` |
| Allgemein | Benachrichtigungen | `/settings/notifications` |
| Brauanlage | Systemstatus | `/settings/controller/status` |
| Brauanlage | Temperaturregelung | `/settings/controller/temperature-control` |
| Brauanlage | Temperatursensoren | `/settings/controller/temperature-sensors` |
| Brauanlage | Temperaturkalibrierung | `/settings/controller/calibration` |
| Brauanlage | Wasserfüllung | `/settings/controller/water` |
| Brauanlage | Rührwerk | `/settings/controller/agitator` |
| Brauanlage | Sicherheit | `/settings/controller/safety` |
| Brauanlage | Audio | `/settings/controller/audio` |
| Gärung | Gärungsbenachrichtigungen | `/settings/fermentation/notifications` |
| System | Entwicklung | `/settings/development` |
| System | Systemdienste | `/settings/services` |

Neue Gruppen lassen sich über die Routentabelle und den Navigationskatalog ergänzen. Systemdienste verwendet BeerDataStore `GET/PUT /config/services` für die drei optionalen Browserlinks und die bestehende Dirty-/Busy-Statusmeldung.

## Architektur und Zustände

`SettingsPage` koordiniert Bereichsauswahl, geladene Controllerwerte, Entwürfe und laufende Requests. `SettingsLayout` rendert Sidebar, Drawer und Inhaltsbereich. Die fachliche Darstellung liegt in `Sections/` und den bestehenden Sensor-, Kalibrierungs- und Gärungsformularen. `SettingsSection`, `SettingsFieldGroup` und `SettingsActionBar` vereinheitlichen Überschriften, Gruppen und Aktionen. `ControllerSection` meldet die jeweilige Verfügbarkeit und sperrt Controller-Steuerelemente bei nicht aktuellen Werten.

Ein aufgerufener Bereich bleibt innerhalb der Seite gemountet. Inaktive Bereiche sind aus dem sichtbaren und bedienbaren Layout ausgeblendet. Charts behalten eine messbare Containerbreite. So bleiben auch Vorschauparameter, Entwürfe, laufende Speichervorgänge und die Kalibrierungsanzeige beim Wechsel erhalten. Temperaturregelung und Kalibrierung laden jeweils über die bestehende `LazyView` mit Neuversuch bei einem Chunk-Fehler. Die Modellzusammenfassung ist Teil des Chunks für die Temperaturregelung.

Die Sidebar verwendet vorhandene HTTP- und Socket-Zustände sowie Entwurfs- und Formularstatus. Sie zeigt Symbole und zugängliche Beschriftungen für Laden, Fehler, Offline, fehlende Unterstützung, veraltete Werte, ungespeicherte Eingaben und eine laufende Kalibrierung. Die Anzeige allein fragt keine Daten ab. Bei Verbindungswechseln bleiben Reconnect, Request-Koordination und der Schutz gegen ältere Antworten aktiv. Bei einer zwischenzeitlich fehlerhaften Section-Antwort bleiben Entwürfe im Speicher und die betroffenen Felder gesperrt. Beim Verlassen der Settings über Hauptnavigation oder Browserverlauf kann der Benutzer den Wechsel abbrechen. Reload und Schließen verwenden die native Browserabfrage.

Wasserfüllung speichert `pulsesPerLiter` und `sensorStartDelaySeconds` gemeinsam. Heizungs- und Prozess-Safety haben getrennte Speicheraktionen für `heaterSafety` und `processSafety`. Statische und adaptive Regelung verwenden einen gemeinsamen Schreibvorgang für `temperatureControl`. Es gelten die vorhandenen Section-Endpunkte, JSON-Felder und Einheiten. Temperaturregelung und Safety übernehmen die dokumentierten Eingabegrenzen des Controllers. Der globale Heizungs-Sicherheitsdialog besitzt weiterhin die Laufzeitwarnung und die Reset-Aktion. [Frontend-Verträge](interfaces.md) · [Temperaturregelung und Kalibrierung](thermal-control.md)

## Responsive Darstellung

Desktop-Navigation ist 252 px breit und im Icon-Modus 62 px. Sie animiert über 180 ms mit Berücksichtigung von `prefers-reduced-motion`. Die Desktop-Präferenz liegt unter `brauhaus.settingsNavigationCollapsed` im Local Storage. Tablet startet kompakt und merkt das Umschalten für die laufende Ansicht. Mobil öffnet der Hamburger die Kategorien über dem Inhaltsbereich. Escape stellt den Fokus auf den Hamburger zurück. Nach einer Auswahl schließt der Drawer, und die Bereichsüberschrift erhält den Fokus. Navigation und Inhalt haben unabhängige Scrollbereiche. Der Inhaltsbereich richtet alle Titel links aus. Einfache Seiten nutzen bis zu 1200 px, Chart-Bereiche bis zu 1600 px.

Der Browser verwendet auf Mobilgeräten die Gerätebreite mit normaler Initialskalierung. Die bestehenden vier mobilen Hauptnavigationseinträge passen bei den geprüften Breiten vollständig in die Leiste.

### Layout der Inhaltsseiten

`SettingsCard` bündelt Überschrift und Inhalt in einer gemeinsamen Kartenoberfläche. Temperatursensoren zeigen zwei Sensorkarten sowie separate Karten für Messkonfiguration und Zuordnung. Temperaturregelung verteilt die sichtbare Breite ungefähr im Verhältnis 45:55 auf Einstellungen und Vorschau. Die Aktionsleiste steht vor den Formularkarten im normalen Dokumentfluss.

Die Temperaturkalibrierung zeigt Parameter, Controller-Freigabe und den aktuellen Status. Der Hinweis am Startknopf beruht auf den bestehenden Startbedingungen. Messkurven und Auswertung erscheinen bei vorliegenden Daten in einer eigenen Karte. Systemmeldungen und Push belegen eigene Karten. HTTP-Fehler werden mit dem tatsächlichen Status angezeigt. Aufklappbare technische Details enthalten den ursprünglichen Fehlertext.

Die Folgeoptimierung wurde gegenüber `aade13d` in Chromium bei 100 % geprüft. Die vier Seiten wurden bei 1920 × 1080, 1600 × 900, 1366 × 768 und 1024 × 768 in beiden Sidebar-Zuständen sowie bei 390 × 844 mit mobilem Drawer aufgenommen. Die Titel stehen pro Ansichtsgröße an derselben Kante. Die Prüfungen bestätigen fehlenden horizontalen Überlauf, stabile Chart-Instanzen und identische Settings-Abfragen beim Sidebar-Wechsel. Der Produktionsbuild sowie die TypeScript-Prüfung sind erfolgreich. Im gezielten Jest-Lauf bestehen 96 Tests. Die fünf fehlschlagenden Tests wurden bereits auf dem Ausgangsstand beobachtet.

Das initiale `/settings` lädt 284.354 statt 283.129 gzip-Bytes. Temperaturregelung und Kalibrierung bleiben separat geladen. Das Vergleichsarchiv enthält 79 Screenshots und die Prüfprotokolle unter `/workspace/shared/downloads/settings-inhaltsseiten.zip`.

## Visuelle Abnahme

Chromium 154.0.8037.57 rendert den Produktionsbuild mit lokal simulierten Controller-, Socket.IO- und Datenbankantworten. Die Kalibrierung verwendet eine synthetische Messreihe. Die sieben Viewports wurden bei Skalierung 1 geprüft. Die Chartbreite beschreibt den tatsächlichen Container.

| Viewport | Temperaturregelung | Chartbreite | Horizontaler Überlauf in Settings |
| --- | --- | ---: | --- |
| 1920 × 1080 | Zwei Spalten | 665 px | 0 px |
| 1600 × 900 | Zwei Spalten | 621 px | 0 px |
| 1366 × 768 | Zwei Spalten | 503 px | 0 px |
| 1024 × 768 | Zwei Spalten, kompakte Sidebar | 436 px | 0 px |
| 768 × 1024 | Eine Spalte, kompakte Sidebar | 640 px | 0 px |
| 390 × 844 | Eine Spalte, Drawer | 316 px | 0 px |
| 375 × 812 | Eine Spalte, Drawer | 301 px | 0 px |

Chromium hat auch den Tooltip in der Icon-Navigation und den Heizungs-Sicherheitsdialog über dem geöffneten Drawer geprüft. Die Chromium-Prüfung deckt alle zwölf Navigationsziele, Direktlinks, Reload, Browserverlauf, Fehlerpfad, Dirty-Anzeige, Verwerfen, Abbruch beim Verlassen, Offline, Drawer-Tastatursteuerung und den Wechsel aus einer laufenden Kalibrierung ab. Der Sidebar-Wechsel erhält die SVG-Instanz beider Charts. Der Test beobachtet dabei die relevanten API-Lesezugriffe und Browserfehler. Chart und Einstellungen sind auf den geprüften Desktop-Größen gleichzeitig sichtbar. Mobil liegt der Chart unter den Eingabefeldern.

### Vorher- und Nachher-Aufnahmen

Die 18 PNGs und das Prüfprotokoll liegen in der Cloud-Arbeitsumgebung unter `/workspace/shared/downloads/settings-abnahme.zip`.

| Vorher | Nachher |
| --- | --- |
| `vorher-01-accordion.png` | `nachher-01-sidebar-offen.png`, `nachher-02-sidebar-kompakt.png`, `nachher-07-oberflaeche.png` |
| `vorher-02-temperaturregelung.png` | `nachher-03-temperaturregelung.png`, `nachher-10-mobile-temperaturregelung.png`, `nachher-11-mobile-chart.png` |
| `vorher-03-kalibrierung.png` | `nachher-04-kalibrierung.png` |
| | `nachher-05-temperatursensoren.png`, `nachher-06-sicherheit.png`, `nachher-08-offline.png`, `nachher-09-mobile-navigation.png` |
| | Vier zusätzliche Desktop- und Tablet-Aufnahmen mit dem Viewport im Dateinamen |

## TypeScript, Build und Regressionen

- `tsc --noEmit` und `npm run build` erfolgreich. CRA meldet die bestehenden Hinweise zum Browserslist-Stand und zum Babel-Preset.
- Die gezielte Jest-Prüfung umfasst 94 Tests. 92 bestehen, einschließlich der Settings-, Routing-, Kalibrierungs-, Sensor-, Reconnect- und globalen Safety-Tests. Zwei in derselben Prüfung reproduzierte Altfehler betreffen mobile Produktionsanzeigen. Der Settings-Scrolltest besteht ebenfalls.
- Der vollständige Jest-Lauf verwendet wie die Baseline die Axios-CommonJS-Auflösung. Baseline: 991 bestanden und 133 fehlgeschlagen in 126 Suites. Endstand: 1.017 bestanden und 115 fehlgeschlagen in 126 Suites. Jede im Endstand fehlschlagende Suite und jeder benannte Fehler kommt bereits im Baseline-Lauf vor. Der Settings-Scrolltest und alle fachlichen Settings-Suites bestehen.

## Bundle-Größe

Messung der vom Browser geladenen JavaScript- und CSS-Dateien aus getrennten frischen Browserkontexten. Gzip-Größen wurden aus den tatsächlich geladenen Build-Artefakten berechnet.

| Gemessene Dateien | Vorher, gzip | Nachher, gzip |
| --- | ---: | ---: |
| Erste Anzeige von `/settings` | 370.002 B | 283.129 B |
| Direktlink zur Temperaturregelung | 370.002 B | 380.141 B |
| Direktlink zur Temperaturkalibrierung | 370.002 B | 381.233 B |
| Globales Main-JavaScript | 204.284 B | 205.353 B |
| Alle erzeugten JS- und CSS-Dateien | 578.770 B | 576.118 B |

Der Einstieg in die Settings lädt 86.873 B weniger (23,5 %). Beim direkten Einstieg in einen Chart-Bereich lädt Chromium den jeweiligen Fach-Chunk und gemeinsam genutzten Chart-Code. Die beiden direkten Chart-Einstiege liegen 2,7 % beziehungsweise 3,0 % über dem bisherigen Einstieg, der beide Chart-Bereiche bereits geladen hat.

## Verbleibende Einschränkungen

Die Abnahme verwendet ausschließlich simulierte Daten. Die Hardware-Freigabe für adaptive Regelung bleibt eine Controller-Einstellung. Der verwendete Lernstatus-Vertrag veröffentlicht dafür kein separates Freigabefeld. Die Oberfläche zeigt weiterhin den vorhandenen Freigabehinweis. UI-Schalter und Temperatureinheit behalten ihren bisherigen Funktionsumfang. Für die bestehenden Produktionsfehler gelten die getrennten Jest-Protokolle.

## Geänderte Dateien

- `docs/codex/app-context.md`
- `docs/codex/settings-layout.md`
- `public/index.html`
- `src/actions/actions.ts`
- `src/containers/Mobile/MobileStatusView/MobileProductionView.connect.ts`
- `src/containers/Mobile/MobileStatusView/MobileProductionView.css`
- `src/containers/Mobile/MobileStatusView/MobileProductionView.test.tsx`
- `src/containers/Mobile/MobileStatusView/MobileProductionView.tsx`
- `src/containers/Settings/Navigation/SettingsLayout.tsx`
- `src/containers/Settings/Navigation/settingsNavigation.ts`
- `src/containers/Settings/Sections/AgitatorSettingsSection.tsx`
- `src/containers/Settings/Sections/GeneralSections.tsx`
- `src/containers/Settings/Sections/OperationalSection.tsx`
- `src/containers/Settings/Sections/SoundTests.tsx`
- `src/containers/Settings/Sections/TemperatureControlSection.tsx`
- `src/containers/Settings/Sections/ThermalModelSummary.tsx`
- `src/containers/Settings/SettingsPage/CalibrationPanel.tsx`
- `src/containers/Settings/SettingsPage/SettingsPage.controllerState.test.tsx`
- `src/containers/Settings/SettingsPage/SettingsPage.css`
- `src/containers/Settings/SettingsPage/SettingsPage.test.tsx`
- `src/containers/Settings/SettingsPage/SettingsPage.tsx`
- `src/containers/Settings/SettingsPage/TemperatureControlSettings.test.tsx`
- `src/containers/Settings/SettingsPage/TemperatureSensorSettings.tsx`
- `src/containers/Settings/components/ControllerSection/ControllerSection.tsx`
- `src/containers/Settings/components/FermentationNotificationSettings/FermentationNotificationSettings.test.tsx`
- `src/containers/Settings/components/FermentationNotificationSettings/FermentationNotificationSettings.tsx`
- `src/containers/Settings/components/SettingsAccordion/SettingsAccordion.tsx`
- `src/containers/Settings/components/SettingsSection.tsx`
- `src/containers/Settings/state/operationalFields.ts`
- `src/containers/cssOwnership.test.ts`
- `src/index.tsx`
- `src/utils/settingsLeaveGuard.ts`
- `src/utils/settingsRoutes.ts`
- `src/utils/viewRoutes.test.ts`
- `src/utils/viewRoutes.ts`
