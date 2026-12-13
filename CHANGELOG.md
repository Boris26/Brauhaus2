# Changelog

## Unveröffentlicht

- Der Produktionsbuild enthält Commit, Versionsstand und Prüfsummen. Das
  Deployment prüft das Artefakt, schaltet den Caddy-Dokumentroot atomar um
  und unterstützt den Rückfall auf eine vorherige Version. (#356)
- In der Zutatenverwaltung stehen JSON- und ZIP-Import mit Vorschau,
  Konfliktprüfung und Bestätigung sowie der ZIP-Export über die reguläre
  Anwendungsroute zur Verfügung. (#357)
- Die Zutatenbearbeitung erhält importierte IDs und ursprüngliche Werte bei
  Änderungen an anderen Feldern. (#357)
