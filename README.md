# Kalorien Tracker (PWA)

Gym-Kalorientracker fürs Handy: Kalorien und Makros, Körpergewicht, Training.
Läuft im Browser, lässt sich zum Homescreen hinzufügen und funktioniert offline.
Alle Daten bleiben auf dem Handy (localStorage).

## Online stellen mit GitHub Pages (ca. 5 Minuten, ohne Git-Kenntnisse)

1. Auf <https://github.com> anmelden (oder kostenlos registrieren).
2. Oben rechts **+ → New repository**.
   - Name: `kalorien-tracker`
   - **Public** auswählen (GitHub Pages ist im Gratis-Plan nur für öffentliche Repos verfügbar. Nur der Code ist öffentlich, deine Daten nicht, die bleiben auf dem Handy.)
   - **Create repository**
3. Auf der leeren Repo-Seite auf **„uploading an existing file“** klicken.
4. **Den Inhalt** des Ordners `kalorien-tracker` hineinziehen: alle Dateien und den Ordner `icons`, nicht den Ordner selbst.
   `index.html` muss danach direkt im Repo liegen.
5. Unten **Commit changes**.
6. **Settings → Pages**: unter *Build and deployment* bei *Branch* `main` und `/ (root)` wählen → **Save**.
7. Nach 1–2 Minuten ist die App erreichbar unter
   `https://DEIN-GITHUB-NAME.github.io/kalorien-tracker/`

## Auf dem Handy installieren

- **iPhone (Safari):** Link öffnen → Teilen-Symbol → **Zum Home-Bildschirm**.
- **Android (Chrome):** Link öffnen → ⋮-Menü → **App installieren** bzw. **Zum Startbildschirm hinzufügen**.

Danach startet die App wie eine normale App im Vollbild. Beim ersten Öffnen unter **Profil** deine Daten eintragen und **Ziele neu berechnen → Speichern**.

## Updates einspielen

Geänderte Dateien wieder per **Add file → Upload files** hochladen.
Vorher in `sw.js` die Zeile `const VERSION = 'v1';` hochzählen (z. B. `'v2'`), damit die Handys die neue Version laden.
Das Update erscheint dann nach ein- bis zweimal Öffnen der App.

## Funktionen

- **Heute:** Kalorienring (übrig/drüber), Makro-Balken, 4 Mahlzeiten, Training. Mit ‹ › Tage wechseln. Eintrag antippen zum Ändern/Löschen.
- **Hinzufügen:**
  - *Meine:* gespeicherte Lebensmittel, Favoriten (★) oben
  - *Suche:* Open Food Facts
  - *Scannen:* Barcode per Kamera
  - *Neu:* eigene Lebensmittel, z. B. Shakes oder Rezepte
- **Gewicht:** tägliches Wiegen, Diagramm mit 7-Tage-Schnitt, kg pro Woche.
- **Profil:** Ziel-Rechner (Mifflin-St Jeor), Ziele anpassen, Backup herunterladen/wiederherstellen.

### Training und Kalorienziel

Standardmäßig wird Training nur protokolliert, denn die Aktivitätsstufe (z. B. „3–4× Training/Woche“) enthält es schon.
Wer lieber an Trainingstagen mehr essen will:

1. Im Profil **„Trainings-kcal täglich aufs Ziel addieren“** einschalten.
2. Als Aktivität **„Kaum aktiv“** wählen.

## Hinweise

- **Backups:** Die Daten liegen nur im Browser des Handys. Wer Safari-Websitedaten löscht, verliert sie. Ab und zu unter Profil ein Backup herunterladen.
- **Kamera:** Der Scanner braucht HTTPS. Mit GitHub Pages ist das automatisch erfüllt.
- **Scanner-Technik:** Auf dem iPhone wird beim ersten Scan eine Scanner-Bibliothek (ZXing) geladen, danach geht es auch offline.
- **Datenquelle:** Nährwerte von [Open Food Facts](https://openfoodfacts.org) (ODbL). Werte kurz mit der Packung vergleichen.
