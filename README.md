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
Vorher in `sw.js` die Zeile `const VERSION = 'v7';` hochzählen (z. B. `'v8'`).
Die App zeigt dann oben **„Neue Version verfügbar → Aktualisieren“**.

## Funktionen

- **Heute:**
  - Kalorienring (übrig/drüber), Makro-Balken, 4 Mahlzeiten, Training. Mit ‹ › Tage wechseln, Eintrag antippen zum Ändern/Löschen.
  - *Protein-Fokus:* „Noch X g Protein“ und Vorschläge aus deinen proteinreichen Lebensmitteln (antippen = eintragen).
  - *Wasser:* +250/500/750 ml, Ziel ca. 35 ml pro kg (im Profil änderbar).
  - *Trainings-/Ruhetag:* Mit eigenen Ruhetag-Zielen zeigt die App, welche Ziele heute gelten.
  - *Backup-Erinnerung:* nach 14 Tagen ohne Backup.
- **Kraft:**
  - Übungen (vorbelegt, eigene anlegbar) mit Sätzen aus kg × Wiederholungen. Das Satz-Fenster bleibt für den nächsten Satz offen und zeigt „Letztes Mal“.
  - Rekorde (PR) werden markiert.
  - *Fortschritt:* je Übung schwerster Satz, e1RM (geschätztes 1-Wdh.-Maximum) und Veränderung in 30 Tagen.
  - *Detail:* Diagramm Top-Satz und e1RM, Volumen pro Einheit, kompletter Verlauf.
- **Hinzufügen:**
  - *Meine:* gespeicherte Lebensmittel, Favoriten (★) oben
  - *Suche:* Open Food Facts, dazu ~320 Fast-Food-Gerichte von Burger King und McDonald's mit offiziellen Werten pro Portion (z. B. „long chicken veggie“, „big mac“, „bk pommes“). Dazu Schnitzery pro 100 g (offiziell nur für Hähnchen; Plant-based-Gerichte sind als „Schätzung“ markiert und nutzen die Werte der Hähnchen-Variante). Außerdem ~55 Getränke: Markenbiere, Radler, Cider und Softdrinks laut Packung (Open Food Facts), Wein, Sekt, Shots und Longdrinks berechnet aus Alkoholgehalt (Vol-% × 0,789 × 7 kcal) plus Zucker bzw. Mixer; Salitos/Desperados als Schätzung. Die Fast-Food-Suche geht auch offline. Datei: `fastfood.js`, Stand 12/2026.
  - *Scannen:* Barcode per Kamera
  - *Neu:* eigene Lebensmittel, z. B. Shakes oder Rezepte
- **Cardio-Training:** Art wählen und zwei von Distanz, Dauer, Ø Tempo eingeben, der dritte Wert wird berechnet.
- **Stats:** für 7/30/90 Tage oder 1 Jahr
  - *Protein:* an wie vielen Tagen das Ziel erreicht wurde, Ø pro Tag, Tage in Folge, Balkendiagramm
  - *Kalorien:* Ø kcal pro Tag, Abweichung zum Ziel, Tage im Ziel (±10 %), Ø Makros
  - *Wasser:* Ø pro Tag, Tage mit erreichtem Ziel
  - *Echter Kalorienbedarf:* aus Essen und Gewichtstrend der letzten 28 Tage (ab 10 Tagen mit Essen und 6× Wiegen über 2 Wochen), mit Vorschlag und Ein-Tipp-Anpassung des Ziels
  - *Cardio:* je Art (Laufen, Rad, …) Anzahl, Gesamt-km, Ø km/h (bei Laufen/Gehen auch Pace), bestes Tempo, längste Einheit
  - *Gewicht:* tägliches Wiegen, Diagramm mit 7-Tage-Schnitt, kg pro Woche
  - Gezählt werden nur abgeschlossene Tage mit Einträgen (ohne heute), gemessen an den aktuellen Zielen.
- **Profil:** Ziel-Rechner (Mifflin-St Jeor), Ziele für Trainings- und Ruhetage, Wasserziel, Backup speichern/wiederherstellen.

### Training und Kalorienziel

Standardmäßig wird Training nur protokolliert, denn die Aktivitätsstufe (z. B. „3–4× Training/Woche“) enthält es schon.
Wer lieber an Trainingstagen mehr essen will:

1. Im Profil **„Trainings-kcal täglich aufs Ziel addieren“** einschalten.
2. Als Aktivität **„Kaum aktiv“** wählen.

## Hinweise

- **Backups:** Die Daten liegen nur im Browser des Handys. Wer Safari-Websitedaten löscht, verliert sie.
  - Die App bittet den Browser um dauerhaften Speicher und erinnert alle 14 Tage an ein Backup.
  - Auf dem iPhone öffnet „Backup speichern“ das Teilen-Menü, dort **„In Dateien sichern“** wählen.
- **Kamera:** Der Scanner braucht HTTPS. Mit GitHub Pages ist das automatisch erfüllt.
- **Scanner-Technik:** Auf dem iPhone wird beim ersten Scan eine Scanner-Bibliothek (ZXing) geladen, danach geht es auch offline.
- **Datenquelle:** Nährwerte von [Open Food Facts](https://openfoodfacts.org) (ODbL). Werte kurz mit der Packung vergleichen.
