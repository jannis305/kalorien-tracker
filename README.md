# Kalorien Tracker (PWA)

Gym-Kalorientracker fÃ¼rs Handy: Kalorien und Makros, KÃ¶rpergewicht, Training.
LÃ¤uft im Browser, lÃ¤sst sich zum Homescreen hinzufÃ¼gen und funktioniert offline.
Alle Daten bleiben auf dem Handy (localStorage).

## Online stellen mit GitHub Pages (ca. 5 Minuten, ohne Git-Kenntnisse)

1. Auf <https://github.com> anmelden (oder kostenlos registrieren).
2. Oben rechts **+ â†’ New repository**.
   - Name: `kalorien-tracker`
   - **Public** auswÃ¤hlen (GitHub Pages ist im Gratis-Plan nur fÃ¼r Ã¶ffentliche Repos verfÃ¼gbar. Nur der Code ist Ã¶ffentlich, deine Daten nicht, die bleiben auf dem Handy.)
   - **Create repository**
3. Auf der leeren Repo-Seite auf **â€župloading an existing fileâ€œ** klicken.
4. **Den Inhalt** des Ordners `kalorien-tracker` hineinziehen: alle Dateien und den Ordner `icons`, nicht den Ordner selbst.
   `index.html` muss danach direkt im Repo liegen.
5. Unten **Commit changes**.
6. **Settings â†’ Pages**: unter *Build and deployment* bei *Branch* `main` und `/ (root)` wÃ¤hlen â†’ **Save**.
7. Nach 1â€“2 Minuten ist die App erreichbar unter
   `https://DEIN-GITHUB-NAME.github.io/kalorien-tracker/`

## Auf dem Handy installieren

- **iPhone (Safari):** Link Ã¶ffnen â†’ Teilen-Symbol â†’ **Zum Home-Bildschirm**.
- **Android (Chrome):** Link Ã¶ffnen â†’ â‹®-MenÃ¼ â†’ **App installieren** bzw. **Zum Startbildschirm hinzufÃ¼gen**.

Danach startet die App wie eine normale App im Vollbild. Beim ersten Ã–ffnen unter **Profil** deine Daten eintragen und **Ziele neu berechnen â†’ Speichern**.

## Updates einspielen

GeÃ¤nderte Dateien wieder per **Add file â†’ Upload files** hochladen.
Vorher in `sw.js` die Zeile `const VERSION = 'v7';` hochzÃ¤hlen (z. B. `'v8'`).
Die App zeigt dann oben **â€žNeue Version verfÃ¼gbar â†’ Aktualisierenâ€œ**.

## Funktionen

- **Heute:**
  - Kalorienring (Ã¼brig/drÃ¼ber), Makro-Balken, 4 Mahlzeiten, Training. Mit â€¹ â€º Tage wechseln, Eintrag antippen zum Ã„ndern/LÃ¶schen.
  - *Protein-Fokus:* â€žNoch X g Proteinâ€œ und VorschlÃ¤ge aus deinen proteinreichen Lebensmitteln (antippen = eintragen).
  - *Wasser:* +250/500/750 ml, Ziel ca. 35 ml pro kg (im Profil Ã¤nderbar).
  - *Trainings-/Ruhetag:* Mit eigenen Ruhetag-Zielen zeigt die App, welche Ziele heute gelten.
  - *Backup-Erinnerung:* nach 14 Tagen ohne Backup.
- **Kraft:**
  - Ãœbungen (vorbelegt, eigene anlegbar) mit SÃ¤tzen aus kg Ã— Wiederholungen. Das Satz-Fenster bleibt fÃ¼r den nÃ¤chsten Satz offen und zeigt â€žLetztes Malâ€œ.
  - Rekorde (PR) werden markiert.
  - *Fortschritt:* je Ãœbung schwerster Satz, e1RM (geschÃ¤tztes 1-Wdh.-Maximum) und VerÃ¤nderung in 30 Tagen.
  - *Detail:* Diagramm Top-Satz und e1RM, Volumen pro Einheit, kompletter Verlauf.
- **HinzufÃ¼gen:**
  - *Meine:* gespeicherte Lebensmittel, Favoriten (â˜…) oben
  - *Suche:* Open Food Facts, dazu ~320 Fast-Food-Gerichte von Burger King und McDonald's mit offiziellen Werten pro Portion (z. B. â€žlong chicken veggieâ€œ, â€žbig macâ€œ, â€žbk pommesâ€œ). Dazu Schnitzery pro 100 g (offiziell nur fÃ¼r HÃ¤hnchen; Plant-based-Gerichte sind als â€žSchÃ¤tzungâ€œ markiert und nutzen die Werte der HÃ¤hnchen-Variante). AuÃŸerdem ~55 GetrÃ¤nke: Markenbiere, Radler, Cider und Softdrinks laut Packung (Open Food Facts), Wein, Sekt, Shots und Longdrinks berechnet aus Alkoholgehalt (Vol-% Ã— 0,789 Ã— 7 kcal) plus Zucker bzw. Mixer; Salitos/Desperados als SchÃ¤tzung. Die Fast-Food-Suche geht auch offline. Datei: `fastfood.js`, Stand 12/2026.
  - *Scannen:* Barcode per Kamera
  - *Neu:* eigene Lebensmittel, z. B. Shakes oder Rezepte
- **Cardio-Training:** Art wÃ¤hlen und zwei von Distanz, Dauer, Ã˜ Tempo eingeben, der dritte Wert wird berechnet.
- **Stats:** fÃ¼r 7/30/90 Tage oder 1 Jahr
  - *Protein:* an wie vielen Tagen das Ziel erreicht wurde, Ã˜ pro Tag, Tage in Folge, Balkendiagramm
  - *Kalorien:* Ã˜ kcal pro Tag, Abweichung zum Ziel, Tage im Ziel (Â±10 %), Ã˜ Makros
  - *Wasser:* Ã˜ pro Tag, Tage mit erreichtem Ziel
  - *Echter Kalorienbedarf:* aus Essen und Gewichtstrend der letzten 28 Tage (ab 10 Tagen mit Essen und 6Ã— Wiegen Ã¼ber 2 Wochen), mit Vorschlag und Ein-Tipp-Anpassung des Ziels
  - *Cardio:* je Art (Laufen, Rad, â€¦) Anzahl, Gesamt-km, Ã˜ km/h (bei Laufen/Gehen auch Pace), bestes Tempo, lÃ¤ngste Einheit
  - *Gewicht:* tÃ¤gliches Wiegen, Diagramm mit 7-Tage-Schnitt, kg pro Woche
  - GezÃ¤hlt werden nur abgeschlossene Tage mit EintrÃ¤gen (ohne heute), gemessen an den aktuellen Zielen.
- **Profil:** Ziel-Rechner (Mifflin-St Jeor), Ziele fÃ¼r Trainings- und Ruhetage, Wasserziel, Backup speichern/wiederherstellen.

### Training und Kalorienziel

StandardmÃ¤ÃŸig wird Training nur protokolliert, denn die AktivitÃ¤tsstufe (z. B. â€ž3â€“4Ã— Training/Wocheâ€œ) enthÃ¤lt es schon.
Wer lieber an Trainingstagen mehr essen will:

1. Im Profil **â€žTrainings-kcal tÃ¤glich aufs Ziel addierenâ€œ** einschalten.
2. Als AktivitÃ¤t **â€žKaum aktivâ€œ** wÃ¤hlen.

## Hinweise

- **Backups:** Die Daten liegen nur im Browser des Handys. Wer Safari-Websitedaten lÃ¶scht, verliert sie.
  - Die App bittet den Browser um dauerhaften Speicher und erinnert alle 14 Tage an ein Backup.
  - Auf dem iPhone Ã¶ffnet â€žBackup speichernâ€œ das Teilen-MenÃ¼, dort **â€žIn Dateien sichernâ€œ** wÃ¤hlen.
- **Kamera:** Der Scanner braucht HTTPS. Mit GitHub Pages ist das automatisch erfÃ¼llt.
- **Scanner-Technik:** Auf dem iPhone wird beim ersten Scan eine Scanner-Bibliothek (ZXing) geladen, danach geht es auch offline.
- **Datenquelle:** NÃ¤hrwerte von [Open Food Facts](https://openfoodfacts.org) (ODbL). Werte kurz mit der Packung vergleichen.
