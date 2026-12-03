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
