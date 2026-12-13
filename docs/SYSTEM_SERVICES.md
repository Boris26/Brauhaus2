# Systemdienste

Die Settings enthalten den Bereich „Systemdienste“ mit genau drei optionalen
HTTP(S)-URLs. Die bestehende BaseRepository-/DatabaseURL-Anbindung lädt und speichert
den vollständigen Record über BeerDataStore `GET/PUT /config/services`.
Die Formularwerte sind ausschließlich React-State; leere Eingaben werden `null`.
Ungültige URLs oder eingebettete Zugangsdaten blockieren das Speichern.
Bei Speicherfehlern bleiben Eingaben erhalten; erst die PUT-Antwort gilt als gespeichert.
Der Bereich ist als Kategorie unter `/settings/services` in die vorhandene
Settings-Navigation eingebunden. SettingsActionBar, Statusanzeige und Verlassen-Warnung
berücksichtigen ungespeicherte Eingaben. Die bestehende Seite verwendet deutsche Texte.

Die Info-Seite behält die Versionsabfragen für Brauhaus, Braumeister, Beer Data Store
und die Sensor-Firmware bei. Der FermentationSensor-Link steht direkt in den
vorhandenen Sensorzeilen, einschließlich Lade-, Fehler- und Leerzustand.
VictoriaLogs und die optionale PostgreSQL-Administration erhalten nur bei gültiger
Konfiguration eine eigene Zeile. Aus einer URL wird kein Installations- oder
Gesundheitsstatus abgeleitet.
Alle Links verwenden `target="_blank" rel="noopener noreferrer"`.

Aktualisierung erfolgt beim Öffnen, nach erfolgreichem Speichern in derselben
Anwendung und bei Fensterfokus. Andere Browserclients übernehmen Änderungen beim
erneuten Öffnen/Fokussieren. Es gibt keine neuen Versionsabfragen oder Pollingloops.
Ein Ladefehler verbirgt Links und zeigt einen Hinweis; Versionswerte bleiben nutzbar.

BeerDataStore hält die Datei außerhalb des App-/Bundle-Verzeichnisses unter
`/etc/brauhaus/beerdatastore/services.json` oder `BEER_DATASTORE_SERVICES_FILE`.
Sein Deployment initialisiert fehlende Konfiguration, erhält Bestandsdateien und
stellt Schreibrechte her. Der bestehende UI-Bundle-Deploymentpfad benötigt keine Änderung.
Das Repository Braumeister besitzt die Pi-Steuerung, nicht diese React-UI.
Produktive systemd-Berechtigungen und browserseitige Erreichbarkeit: Needs verification.

Gezielte Prüfung:

```sh
CI=true npm test -- --watchAll=false --runInBand --transformIgnorePatterns 'node_modules/(?!axios/)' --runTestsByPath src/containers/Version/VersionPage.test.tsx src/containers/Settings/components/SystemServicesSettings/SystemServicesSettings.test.tsx src/repositorys/ServiceSettingsRepository.test.ts src/repositorys/FermentationNotificationSettingsRepository.test.ts
./node_modules/.bin/tsc --noEmit
npm run build
```

Die Axios-Transformoption ist nur eine Testlaufoption für die bestehende
ESM/Jest-Konstellation; Projekt- und Dependency-Konfiguration bleiben unverändert.
Nach Zusammenführung mit dem Settings-Redesign bestehen die gezielten Settings-,
Versions-, Repository- und Routingtests. Der ältere Testbericht für `64c7550`
ist durch diesen aktualisierten Lauf ersetzt.
