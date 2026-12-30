# Orca-Buddy

Windows-App, die alle OrcaSlicer-Profile, die eigene Filamentdatenbank und die Einstellungen einzelner Objekte an einem Ort verwaltet. Claude hilft im Gespräch mit und schlägt Änderungen vor.

## Was sie kann

- **Filamente:** Karten mit Farbe, Sternen, Bestand und Notiz. Die Messwerte kommen aus Orca. „Filamentprofile K2.html“ und „filamentbestand.json“ werden weitergepflegt.
- **Druckprofile, Drucker und Düsen:** Schnellzugriff auf die wichtigsten Einstellungen, Suche auf Deutsch und Englisch, eigene Werte fett neben dem Wert der Vorlage.
- **Projekt und Objekte:** öffnet eine 3MF-Datei und gibt jedem Objekt eigene Werte. Gespeichert wird daneben als „… (Orca-Buddy).3mf“.
- **Claude:** liest Profile und schlägt Werte vor. Übernehmen muss sie immer der Mensch.
- **Profilwächter:** sichert täglich alle eigenen Profile (30 Tage) und meldet, wenn außerhalb von Orca-Buddy eines verschwindet oder sich ändert.
- **Spulen:** Restgramm, Preis, Lagerort und Warnung. Fertige Drucke zählen die Spule in Gebrauch automatisch herunter. Etiketten mit QR-Code als PDF.
- **Drucker & CFS live:** Fortschritt, Temperaturen, Filamentfächer, Lüfter, Bewegung, Höhenkarte des Betts, Wartungszähler, Elektronik und auf Wunsch alle Rohwerte des Druckers.
- **Druckverlauf:** Verbrauch und Kosten je Druck. Dazu Bewertung „gut“ oder „schlecht“, Notiz, Foto und die Werte, mit denen gedruckt wurde.
- **Rezepte:** Drucker, Druckprofil und Filamente als feste Kombination, mit der Orca startet.
- **Wartung:** Aufgaben nach Druckstunden oder Tagen.
- **Sicherungen:** vor jedem Schreiben, mit einem Klick zurückzuholen.

## Einrichten

1. `Orca-Buddy-Setup-….exe` starten. Windows warnt vor einem unbekannten Herausgeber, weil die App nicht signiert ist (ein Zertifikat kostet Geld): „Weitere Informationen“, dann „Trotzdem ausführen“.
2. Auf der Übersicht „Aus meinen Profilen aufbauen“ wählen: Orca-Buddy schlägt aus den gespeicherten Filamentprofilen Name, Hersteller, Sorte und Farbe vor. Wer schon eine Datenbank hat, wählt „Vorhandene verbinden“.
3. Für das Gespräch mit Claude in den Einstellungen Claude Code (Claude-Abo) oder einen API-Schlüssel wählen. Lehnt Claude Opus 5.6 eine Anfrage ab, übernimmt beim API-Schlüssel automatisch ein anderes Claude-Modell.

## Gut zu wissen

- Orca liest Profile nur beim Start. Orca-Buddy schreibt deshalb nur, wenn Orca geschlossen ist.
- Gebraucht wird OrcaSlicer 2.5 oder neuer.
- Vorlagen von Orca bleiben unangetastet. Geschrieben werden nur eigene Profile und nur Werte, die von der Vorlage abweichen.
- Die Filamentdatenbank liegt ab dem ersten Speichern in `orca-buddy-filamente.json`. Das frühere Skript `filamentprofile-html.py` danach nicht mehr starten, es würde die HTML-Seite mit altem Stand überschreiben.
- Der Drucker braucht Moonraker (den Dienst hinter Fluidd und Mainsail). Orca-Buddy liest dort nur, gesteuert wird nichts. Die Adresse kommt aus dem Druckerprofil oder aus den Einstellungen.
- Verbrauch und Filament stehen in der Druckdatei, die Orca erzeugt. Orca-Buddy gleicht sie mit der Fadenlänge ab, die der Drucker gemessen hat, damit Spülreste mitzählen. Bei abgebrochenen Drucken ist der Verbrauch geschätzt, ab und zu wiegen hilft. Drucke vor dem Anlegen einer Spule werden nicht abgezogen.
- Spulen, Verlauf, Rezepte und Wartung liegen in `orca-buddy-werkstatt.json` neben der Filamentdatenbank, Fotos im Ordner `Druckfotos`.
- Für ein Rezept ändert Orca-Buddy in `OrcaSlicer.conf` nur die zuletzt gewählte Kombination.
- Zugangsdaten des Druckers gehen nicht an Claude.

## Entwickeln

```
npm ci
npm start
npm test
```

GitHub baut bei jedem Hochladen das Installationsprogramm (Reiter „Actions“). Die Liste der Einstellungen erzeugt `tools/build-schema.py` aus dem OrcaSlicer-Quellcode.

Lizenz: AGPL-3.0. Namen und Erklärungen der Einstellungen stammen aus [OrcaSlicer](https://github.com/OrcaSlicer/OrcaSlicer) (AGPL-3.0). QR-Codes: [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT). Die Ideen zu Spulen, Verlauf und Wartung kamen von [Bambuddy](https://github.com/maziggy/bambuddy).
