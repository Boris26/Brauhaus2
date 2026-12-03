# Temperaturregelung in Brauhaus2

Die Anlagenkonfiguration liest `temperatureControl` und `temperatureControlDefaults`
über den Controller. Der vorhandene Section-Endpunkt übernimmt Validierung und
Speicherung. Standardwerte oder gespeicherte Werte können als Entwurf übernommen
werden. Die schematische Vorschau verwendet den Entwurf und einen frei wählbaren
Beispielsollwert. Wasser-Aufheizung, Wasser-Haltephase, Maische-Aufheizung und
Rast-Haltephase sind getrennt auswählbar.

Die Desktop-Prozessbestätigung beim Einmaischen akzeptiert optional die tatsächlichen
Wasser- und Malzmengen. Unausgefüllte Mengen erzeugen den bisherigen Request ohne
JSON-Payload. Die anderen Bestätigungen verwenden denselben bisherigen Contract.

Die Produktionstimeline übernimmt `thermalControl` für jede gültige Beobachtung aus
`/ProcessTimeline`. Sie zeichnet die damaligen Schaltgrenzen, das Hystereseband,
die Heizanforderung und den ausgegebenen Heizbefehl. Die Rückmeldespur bleibt
bei fehlender Hardware-Rückmeldung leer. Medienwechsel unterbrechen die thermische
Spur. Lernvorlauf und beobachteter Nachlauf erscheinen im Tooltip, der wirksame
Vorlauf und der Modus beim aktuellen Verlauf. Der vorhandene History-Collector
übernimmt die Felder auch in versionierte Sudarchive. Die Chart-Instanz und das
Replay bleiben an die vorhandene Timeline gebunden.

Der Lernstatus wird in den Anlagen-Settings einmal geladen. Das Zurücksetzen ruft
`POST /Settings/temperatureControl/learning/reset` auf. Die adaptive Hardware-Freigabe
liegt beim Controller. Für den feldgenauen Vertrag gilt die Braumeister-Dokumentation
in `docs/codex/thermal-control.md`.

## Zuordnung der Änderungen zu den Issues

| Issue | Geänderte Dateien | Automatisierte Prüfung | Offene Abnahme |
| --- | --- | --- | --- |
| #351 | `SettingsPage.tsx`, `SettingsPage.css`, `TemperatureControlPreview.tsx`, `OperationalSettings.ts`, `OperationalSettingsRepository.ts`, `TemperatureControlPreview.test.ts`, `TemperatureControlSettings.test.tsx` | Vorschau für kontextabhängige Grenzen, Backend-Defaults, Speichern und Validierungsfehler | UI mit Zielcontroller und realer Anlagenkonfiguration prüfen |
| #352 | `ProductionTemperatureTimeline.tsx`, `temperatureTimelineModel.ts`, `authoritativeTimeline.test.ts`, `ProcessTimeline.ts`, `dataCollector.ts` | Historische Schaltgrenzen, Medienwechsel und Unterscheidung von Anforderung, ausgegebenem Befehl und fehlender Rückmeldung | Live-Reconnect und Verlauf mit Messdaten der Anlage prüfen |
| Braumeister #162 | `ProcessList.tsx`, `Production.tsx`, `Production.connect.ts`, `Production.test.tsx`, `actions.ts`, `productionEpics.ts`, `ProductionRepository.ts`, `MashQuantities.ts` | Optionale Mengeneingabe und bestehende Bestätigungen | Eingabe oder Übernahme bekannter Ist-Mengen beim Einmaischen vor Ort prüfen |

## Kalibrierung, Anlagenmodell und Zeitprognose

Die Anlagenkonfiguration startet eine beaufsichtigte Wasserkalibrierung über
`/ThermalCalibration`. Der Controller liefert Füllgrenzen, Defaults, verfügbaren
Rührwerksmodus und Status. Für die Startfreigabe bestätigt die bedienende Person
die tatsächliche Füllung und ihre Anwesenheit. Die laufende Kalibrierung kann
aus dem Dialog abgebrochen werden.

Der Event `thermal-calibration-changed` auf der bestehenden Controllerverbindung
liefert Messcursor und letzte Originalmessung. Bei Lücken oder Reconnect liest
die UI die betreffenden Reihen einmal per HTTP nach. Der Chart zeigt Temperatur,
Schaltgrenzen, Heizanforderung, ausgegebenen Befehl, verfügbare Rückmeldung,
Kalibrierungsabschnitte und Gradient. Die Auswertung zeigt gültige und verworfene
Zyklen, Nachlauf und belastbare Vorlaufvorschläge. Die Übernahme eines
Kalibrierungsprofils muss ausdrücklich bestätigt werden.

Für CSV und JSON verwendet der Button „Messdaten exportieren“ den Download vom
Controller. Auch abgebrochene und fehlgeschlagene Kalibrierungen lassen sich
exportieren, wenn Messpunkte vorliegen. Die UI verwendet die Kalibrierungs-ID
im Dateinamen. Das abgeleitete Anlagenmodell kann separat exportiert werden.

Vor dem Start erzeugt die Produktionsansicht eine Prognose über
`POST /ThermalModel/forecast`. Sie kennzeichnet Schätzwerte, Unsicherheit,
Datenbasis und unbekannte Phasen. Im laufenden Sud zeigt sie die laufende
Aufheizprognose aus der Status-Telemetrie. Bei Pause, veralteter Telemetrie oder
fehlenden geeigneten Messdaten erscheint der Zustand an Stelle einer
Restdauer. Die Zeitreihe ergänzt den Vergleich der ursprünglichen Prognosen mit
gemessenen Aufheizzeiten. Rasttimer beziehen ihre Dauer weiterhin aus dem
bestehenden Zeitvertrag des Controllers.

Beide Startformulare erlauben die manuelle Eingabe der optionalen
Umgebungstemperatur in °C. Der Sud sendet sie als Teil des Startbefehls. Die
Kalibrierung sendet sie in den Session-Parametern. Vorhandene Rezeptfelder und
Rezeptübertragung bleiben gleich. Versionierte Sudarchive übernehmen
Prognosevergleiche und ergänzende Session-Metadaten aus der Controller-Timeline.

## Optionaler Umgebungssensor und Sensorinitialisierung

Die Anlagenkonfiguration zeigt den Prozesssensor und den optionalen
Umgebungssensor mit ID, Temperatur, Zustand und Zeitpunkt der letzten gültigen
Messung. Bei getrenntem Socket werden die früheren Werte als veraltet
gekennzeichnet. Ein fehlender Umgebungssensor erscheint als Betriebswarnung.
Für den Braustart ist weiterhin die Prozessmessung maßgeblich.

Die Einstellung „Umgebungssensor vorhanden“ gilt unabhängig davon, ob der
Sensor gerade erreichbar ist. In einer unkonfigurierten Einzelsensoranlage
zeigt die UI beim Aktivieren die bereits gefundene Prozess-ID ausdrücklich
zur Übernahme an. Rollenänderungen erfolgen im geführten Assistenten. Die UI
zeigt nur die vom Controller bestätigten Schritte und Kandidaten an und
sendet die Setup-Revision bei jeder Bestätigung mit. Der bestehende Socket
liefert nach Reconnect den aktuellen Assistentenstand. Der Assistent kann
auch bei fehlender Socket-Verbindung über HTTP abgebrochen werden.

Der bisherige Prozesssensor-Event bleibt Grundlage für Braustart und
Recovery. Die Umgebungsmessung verwendet den zusätzlichen
`temperature-sensors-changed`-Status. Sud- und Kalibrierungsformulare zeigen
eine frische automatische Umgebungsmessung an. Der optionale manuelle Wert
dient als Ersatz bei fehlender gültiger Messung. Der Kalibrierungs-Chart zeigt
automatische Werte und manuelle Ersatzwerte als getrennte Reihen.
CSV und JSON stammen weiterhin vollständig vom Controller. Beide enthalten
Zeitpunkt, Herkunft und Gültigkeit der tatsächlichen Umgebungsmessung.

Der Vertrag liegt in Braumeister unter `docs/codex/interfaces.md` und dem
OpenAPI-Dokument. Ziel-Pi-Tests für Trennen, Wiederanschließen sowie hängende
Lesezugriffe auf dem gemeinsamen 1-Wire-Bus bleiben erforderlich.
