# MancStream 2.4.0 auf Blitz

1. In Blitz GitHub → tnttommyf/MancStream → Advanced settings → Branch `blitz/240`. Projektstamm, Dockerfile, kein eigener Startbefehl. Eine Instanz. HTTP-Port 8080, Healthcheck `/health`. PORT hat im Image den Standard 8080. HTTPS übernimmt Blitz für https://mancstream.tommyf.prod.page.
2. Unter Files den im Dockerfile angegebenen Ordner `/data` als **Kept folder** bestätigen. Schreibzugriff für UID/GID 10001 erforderlich. Es ist der Pfad innerhalb des Containers. Ohne dauerhaften Ordner keine Freigaben oder Uploads vornehmen. Die SQLite-Datei content.sqlite enthält Geräte, Katalog und Bilder. Vor Änderungen einen konsistenten Snapshot des ganzen Ordners sichern und die Wiederherstellung testen.
3. In Environment das Secret `MANC_ADMIN_TOKEN` setzen. Im Passwortmanager 64 zufällige Buchstaben und Ziffern erzeugen. Niemals ins Repository oder in die App schreiben.
4. Für Buchmeldungen zusätzlich `MANC_LIBRARY_READ` als Secret setzen. Als Inhaberin unter Bibliothekszugang die private Leseadresse über „Für MancStream kopieren“ übernehmen. Diese erteilt Lesezugriff. Kein Inhaberpasswort verwenden. Ohne diese Variable funktioniert der Designkatalog ohne Buchmeldungen. Nach Änderungen den Dienst neu starten.
5. Online stellen. https://mancstream.tommyf.prod.page/health muss HTTP 200 liefern. /v1/catalog muss ohne Gerätetoken gesperrt bleiben. Vor echten Uploads ein Testgerät zulassen und nach erneutem Deployment die Freigabe prüfen.

## Geräte und Veröffentlichungen

* In der App unter Einstellungen → Update die Gerätekennung ablesen. In https://mancstream.tommyf.prod.page/admin mit dem Admin-Token anmelden und nur persönlich geprüfte Kennungen freigeben. Auf dem Gerät erneut prüfen. Widerruf stoppt neue Abrufe, löscht keine Offlinekopien. Bestehende Bibliotheksrechte separat unter Bibliothekszugang verwalten.
* Für ein neues Design eine eigene kurze Kennung, Namen, Hochformat-JPEG (Breite/Höhe 0,45 bis 0,72), vier Farben und obere Motivhöhe eintragen. Banner im Querformat. Höchstens 4 MiB und 12 Megapixel je Bild. Vorschau und Versionsnummer entstehen auf dem Server. Dieselbe eigene Kennung ersetzt eine Veröffentlichung. Mitgelieferte Designs bleiben erhalten.
* Alternativ ZIP mit JPEGs und manifest.json direkt auf oberster Ebene, bis zu 20 Bilder, entpackt insgesamt höchstens 24 MiB. Beispiel für manifest.json

```json
[{"id":"winter-01","kind":"design","name":"Winter","file":"winter.jpg","palette":["#081325","#ffd586","#b76b21","#513219"],"top":34}]
```

* Für E-Books und Hörbücher den Importlink in der Verwaltung wählen. Im bestehenden geschützten Cloudflare-Inhaberbereich nur eigene oder zur Weitergabe freigegebene Dateien importieren. R2 bleibt der zentrale Speicher. Blitz erfasst für die Meldung Kennung und Art der freigegebenen Titel, keine Buchdateien. Der Abruf erfolgt weiter über die private Bibliothek.
* Auf dem Gerät Einstellungen → Update → erneut prüfen. Bei neuen Inhalten herunterladen und in der Designauswahl bzw. Bibliothek prüfen. Die automatische Prüfung läuft nach dem Start und im Vordergrund. Für Programmänderungen bleibt ein signiertes App-Update erforderlich.

[GitHub-Deployment](https://blitz.cloud/docs/deploy-from-github/) · [Dauerhafte Ordner](https://blitz.cloud/docs/settings-and-files/) · [Backups](https://blitz.cloud/docs/backups/)
