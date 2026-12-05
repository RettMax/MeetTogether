# MeetTogether – Demo

## Start
Öffne `index.html` in einem aktuellen Browser oder veröffentliche den Ordner auf GitHub Pages.

## Enthalten
- Responsive Light-Mode-Oberfläche
- Freundesgruppen lokal anlegen
- Eigene Termine manuell erfassen und löschen
- Kalendertermine aus `.ics`-Dateien importieren (Apple Kalender, Google Kalender oder kompatible Apps)
- Verfügbarkeitsfenster für alle / Mehrheit / mindestens 50 % berechnen
- Daten lokal im Browser via `localStorage` speichern

## Wichtige Einschränkung
Das ist ein funktionsfähiger Frontend-Prototyp mit Demo-Mitgliedern und lokalem Datenbestand, aber noch keine echte Multi-User-Anwendung. Google-/Apple-OAuth, automatische Synchronisierung, Einladungslinks, serverseitige Speicherung und echte Verfügbarkeitsdaten von Freunden benötigen einen Backend-Dienst (z. B. Firebase) und korrekt konfigurierte OAuth-Clients. Kalenderpasswörter dürfen niemals im Frontend gespeichert werden.

## Nächste Ausbaustufe
1. Firebase Authentication für Nutzerkonten
2. Firestore für Gruppen, Einladungen und Verfügbarkeitsdaten
3. Google Calendar OAuth + Calendar API
4. Apple iCloud-Anbindung über einen sicheren Server/CalDAV-Flow (keine iCloud-Zugangsdaten im Browser)
5. Datenschutz-/Freigabemodell: nur Busy/Free übertragen, keine privaten Termintitel
