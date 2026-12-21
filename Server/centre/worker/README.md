# MancStream auf Cloudflare Workers

Die bestehende Test-App 2.3.0 öffnet die Bibliothek im Standardbrowser. Dieser Worker stellt die Buchbereiche und optional die Kontoverknüpfung bereit. Den Branch mancstream-library unter Workers Builds auswählen, Projektname mancstream, Root /, kein Build-Befehl, Deploy mit npx wrangler deploy. Nur den Produktionsbranch aktivieren. Der private R2-Bucket mancstreamlibrary wird unter LIBRARY angebunden. Kein öffentlicher Bucket, keine S3-Schlüssel.

Unter Settings → Variables and Secrets ein verschlüsseltes Secret OWNER_SECRET mit einem einzigartigen zufälligen Passwort aus dem Passwortmanager setzen (mindestens 24 Zeichen, empfohlen 40). Ohne Secret verweigert die API jeden Zugriff. Keine Geheimnisse in den Quellcode, Build-Parameter oder Screenshots aufnehmen. Bei fehlgeschlagenen Anmeldungen am besten zusätzlich Rate Limiting im Cloudflare-Konto einrichten.

Die Worker-Adresse im Browser öffnen und mit owner sowie dem eigenen Secret anmelden. Unter Bibliothekszugang die private App-Adresse kopieren. In MancStream bei E-Books oder Audio B. einfügen. Diese Adresse enthält den Lesezugang im Fragment. Jeder mit der Adresse kann alle Bücher lesen und herunterladen. Nur privat teilen. Rotation des Secrets sperrt bisherige Adressen und Sitzungen. Downloads bleiben auf dem Gerät. Gerätefortschritt ist an das jeweilige Browser-Cookie gebunden. Ohne Cookie kein Zugriff auf den alten Fortschritt. Der Inhaberzugang gilt einen Tag.

R2 Standard und Workers können bei Überschreiten der Freikontingente Geld kosten. Auf Nutzung und Budgets achten. Abgebrochene Multipart-Uploads vor Ablauf der R2-Lifecycle-Frist mit unveränderten Dateien erneut auswählen. Nach Ablauf ggf. die verwaisten v1/jobs-Einträge prüfen. Der Worker verwendet v1/ ausschließlich für diese Bibliothek. Der Katalog wird als JSON gespeichert und mit ETag geprüft. Für eine private Sammlung ausgelegt. Keine Datensicherung durch GitHub.

MP3 und andere Audioformate hängen vom Browser ab. PDF öffnet die Systemansicht. TXT, FB2, einfaches EPUB und CBZ werden bis 32 MiB im Browser verarbeitet. Keine DRM-Entfernung. Große oder komplexe Bücher bei Bedarf herunterladen. Metadaten von Hand korrigieren, Kapitel im selben Ordner werden gemeinsam sortiert. Dieser Worker ersetzt nicht die separate Python-Installation für OAuth und TMDB.

## Entwicklung
Im Verzeichnis Server/centre/worker mit Node 24 npm ci und npm test ausführen. node package-worker.mjs schreibt die beiden auszuliefernden Dateien nach dist/standalone. Nur diese Dateien in den separaten Produktionsbranch übernehmen. Keine Dev-Secrets oder lokalen Mediendateien hochladen.

## Konten für YouTube und Spotify

Ab 2.3.2 öffnet die App die offizielle Anmeldeseite im Systembrowser. Für die zusätzliche persönliche Kontoverknüpfung sind pro Anbieter zwei Cloudflare-Secrets nötig. Keine Geheimnisse im Repository ablegen. Die OAuth-Sitzung wird als verschlüsseltes HttpOnly-Cookie im Browser gespeichert. Sie ist vom Medienzugang getrennt. Nur für den jeweiligen Anbieter konfigurieren.

* Google Cloud Console → YouTube Data API v3 aktivieren → OAuth-Zustimmungsbildschirm und Testnutzer einrichten → OAuth-Client vom Typ Webanwendung. Rücksprungadresse `https://mancstream.tnttommy-f.workers.dev/oauth/youtube/callback`. In Cloudflare unter Production die Secrets `YOUTUBE_ID` und `YOUTUBE_SECRET` setzen. Zugriff nur lesend mit youtube.readonly.
* Spotify Developer Dashboard → Web API App mit Rücksprungadresse `https://mancstream.tnttommy-f.workers.dev/oauth/spotify/callback` anlegen. Testnutzer gemäß Dashboard zulassen. Secrets `SPOTIFY_ID` und `SPOTIFY_SECRET` in Cloudflare hinterlegen. Steuerung setzt aktives Spotify-Gerät und ggf. Premium voraus.
* Erst nach Konfiguration erscheint in der jeweiligen App-Rubrik die Verknüpfung. Bei einem Wechsel des Worker-Hosts auch die Rücksprungadressen und die App aktualisieren. Trennen löscht die lokale Verbindung. Für vollständigen Widerruf in Google bzw. Spotify die Berechtigungen entziehen.
