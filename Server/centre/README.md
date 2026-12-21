# Private Bibliothek – Teststand

Die App öffnet den Server im Systembrowser. Ein gemeinsamer HTTPS-Server ist erforderlich. Weder App noch Repository enthalten Bücher, Konten oder einen fertigen Speicherzugang.

## Betrieb
Python 3.12, eigenes unprivilegiertes Systemkonto, verschlüsseltes persistentes Volume außerhalb des Webroots, regelmäßige verschlüsselte Sicherungen von Datenbank und Dateien. Mit eigenem Server eventuell keine Zusatzkosten. Grobe Planung für einen kleinen gemieteten Server 5–15 Euro monatlich zuzüglich Speicher, Backups und Datenverkehr. Kein Dienst wurde gebucht.

Im Verzeichnis Server/centre eine virtuelle Umgebung verwenden. CENTRE_SECRET einmal zufällig mit mindestens 32 Byte erzeugen und zusammen mit CENTRE_STORAGE (absoluter privater Ordner) über einen Secret Manager setzen. Keine Schlüssel in App oder Git speichern.

```sh
python3 -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt
flask --app app account inhaberin --owner
gunicorn --bind 127.0.0.1:8000 -w 1 --threads 8 --timeout 120 app:app
```

TLS-Reverse-Proxy auf eigener Domain, mindestens 5 MiB pro Anfrage, keine Zwischenspeicherung, keine Protokolle mit Querystrings oder Anmeldedaten. Login nach Client-IP am Proxy begrenzen. Speicher niemals statisch ausliefern. Dateiimporte nur durch vertrauenswürdige Inhaberin, Prozess und Ressourcen isolieren. Vor Produktivbetrieb Sicherheitsprüfung und Wiederherstellungstest durchführen.

Für direkten Lesezugang LIBRARY_ADDRESS serverseitig einmal mit secrets.token_urlsafe(32) erzeugen. Die private Serveradresse besteht aus HTTPS-Origin, einem # und diesem Wert. Einmal in der App eintragen. Wer diese Adresse kennt, erhält ohne Leseranmeldung alle Bücher und Hörbücher. Nicht veröffentlichen. Der Browser entfernt das Fragment vor dem ersten API-Aufruf. Bei Verlust den Wert wechseln und auf beiden Geräten neu eintragen. Keine individuellen Sperren im gemeinsamen Modus. Einzelfreigaben beschränken diesen Zugriff nicht. Nur die Inhaberin meldet sich zum Import an. Fortschritt gilt je Browserprofil und geht bei Cookieverlust für den Leser verloren. Ohne LIBRARY_ADDRESS gilt der Kontomodus.

Import über Dateien oder Ordner, je nach Browser. Bei Unterbrechung dieselbe unveränderte Datei erneut auswählen. Unterstützte Eingaben sind EPUB, PDF, TXT, FB2, CBZ sowie MP3, M4A, M4B, AAC, FLAC, WAV, OGG und Opus. Audio hängt vom Browser ab. Textansicht vereinfacht das Buchlayout. Keine DRM-Entfernung. MOBI, AZW3, CBR und allgemeine ZIP-Importe fehlen. Offline-Dateien werden außerhalb des Portals gespeichert. Fortschritt wird online pro Konto gespeichert, der letzte Schreibzugriff gewinnt.

## Optionale Integrationen
CENTRE_ORIGIN ist die HTTPS-Adresse ohne abschließenden Schrägstrich. TOKEN_KEY ist ein dauerhaft gesicherter Fernet-Schlüssel. Für Google YouTube Data API v3 und Spotify Web API jeweils vertrauliche Webanwendungen anmelden. YOUTUBE_ID, YOUTUBE_SECRET, SPOTIFY_ID und SPOTIFY_SECRET serverseitig setzen. Exakte Rücksprungpfade /oauth/youtube/callback und /oauth/spotify/callback registrieren. Berechtigungen siehe services.py. Testkonten, Anbieterfreigaben, Kontingente und Einbettungsrechte beachten. Spotify-Steuerung braucht ein aktives kompatibles Gerät und gegebenenfalls Premium. Kontotrennung löscht die lokale Tokenkopie, Anbieterfreigaben im jeweiligen Konto widerrufen.

Metadaten standardmäßig aus. Vor ALLOW_METADATA=1 den Pfad /metadata am Proxy mit Kontingenten und Zugriffsschutz versehen. Origin ist keine Authentifizierung. TMDB_TOKEN, optional TRANSLATE_URL und TRANSLATE_KEY nur serverseitig setzen. Titel und Beschreibungen werden nach Aktivierung an den Server und ggf. externe Dienste gesendet. Vor Veröffentlichung Marken- und Lizenzvorgaben prüfen. This product uses the TMDB API but is not endorsed or certified by TMDB.
