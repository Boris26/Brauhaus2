# Systemdienste

Die Settings enthalten den Bereich „Systemdienste“ mit genau drei optionalen
HTTP(S)-URLs. Die bestehende BaseRepository-/DatabaseURL-Anbindung lädt und speichert
den vollständigen Record über BeerDataStore `GET/PUT /config/services`.
Die Formularwerte sind ausschließlich React-State; leere Eingaben werden `null`.
Ungültige URLs oder eingebettete Zugangsdaten blockieren das Speichern.
Bei Speicherfehlern bleiben Eingaben erhalten; erst die PUT-Antwort gilt als gespeichert.
Die vorhandene SettingsAccordion- und Fehlerdarstellung sowie deutsche Texte
werden wiederverwendet; die bestehende Seite besitzt kein i18n-Framework.

Die Info-Seite behält die Versionsabfragen für UI, Control und Database bei.
Da dort bisher keine Zeilen/Versionsabfragen für die drei Dienste existierten,
ergänzt sie je konfiguriertem Dienst eine beschriftete Zeile mit direktem Browserlink.
Nicht konfigurierte oder ungültige Links erzeugen keine Zeile; aus einer URL wird
kein Installations- oder Gesundheitsstatus abgeleitet. PostgreSQL bleibt optional.
Alle Links verwenden `target="_blank" rel="noopener noreferrer"`.

Aktualisierung erfolgt beim Öffnen, nach erfolgreichem Speichern in derselben
Anwendung und bei Fensterfokus. Andere Browserclients übernehmen Änderungen beim
erneuten Öffnen/Fokussieren. Es gibt keine neuen Versionsabfragen oder Pollingloops.
Ein Ladefehler verbirgt Links und zeigt einen Hinweis; Versionswerte bleiben nutzbar.

BeerDataStore hält die Datei außerhalb des App-/Bundle-Verzeichnisses unter
`/etc/brauhaus/beerdatastore/services.json` oder `BEER_DATASTORE_SERVICES_FILE`.
Sein Deployment initialisiert fehlende Konfiguration, erhält Bestandsdateien und
stellt Schreibrechte her. Die UI-Build-/rsync-Schritte benötigen keine Änderung.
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
19 gezielte UI-/Repository-Tests bestanden. Die zusätzlich ausgeführten älteren
SettingsPage- und FermentationNotificationSettings-Tests weisen 15 Fehler auf,
die auf dem unveränderten Ausgangscommit `64c7550` reproduziert wurden
(geschlossene Accordions und verfrühte Assertions). Deren Bereinigung ist nicht
Teil dieser Funktion. Anwendungscode und neue Tests sind lintfrei; die vorhandene
SettingsPage-Testdatei enthält weiterhin einen vorbestehenden `no-node-access`-Verstoß.
