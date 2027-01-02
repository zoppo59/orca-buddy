# Orca-Buddy (Beta)

> **Beta: noch nicht ausgereift.** Orca-Buddy wird gerade getestet und kann Fehler enthalten. Es legt vor jeder Änderung eine Sicherung an. Kopiere deinen Ordner `%APPDATA%\OrcaSlicer` trotzdem vor dem ersten Einsatz selbst einmal. Getestet ist es bisher vor allem mit OrcaSlicer 2.5 und einem Creality K2.
>
> Fehler gefunden? [Melde ihn hier](https://github.com/zoppo59/orca-buddy/issues/new). Hänge dabei bitte keine `OrcaSlicer.conf` an, denn sie enthält Zugangscodes deines Druckers.

**Orca-Buddy ist ein Windows-Programm für alle, die mit [OrcaSlicer](https://github.com/OrcaSlicer/OrcaSlicer) 3D-Druckteile vorbereiten.** Es sammelt an einem Ort, was sonst verstreut ist: Druck- und Filamentprofile, die eigene Filamentsammlung, Spulen, Druckverlauf und den Zustand des Druckers. Auf Wunsch hilft eine KI deiner Wahl mit und schlägt Werte vor.

![Übersicht mit farbigen Kacheln für Drucken, Profile, Lager und Assistent](docs/bilder/uebersicht.png)

*Alle Bilder zeigen erfundene Beispieldaten.*

[Was es kann](#was-es-kann) · [Einrichten](#einrichten) · [Gut zu wissen](#gut-zu-wissen) · [Was ist neu?](VERSIONEN.md)

## Wofür ist das gut?

OrcaSlicer kennt Hunderte Einstellungen. Nach einigen Monaten weiß kaum noch jemand, welches Profil welchen Wert hat, warum er geändert wurde und womit der gute Druck von damals entstand. Orca-Buddy beantwortet genau das:

- **Welches Filament habe ich, wie viel ist noch da, und wie drucke ich es?**
- **Worin unterscheiden sich meine Profile, und was weicht von der Vorlage ab?**
- **Was habe ich gedruckt, was hat es gekostet, und mit welchen Werten ist es gelungen?**
- **Was macht der Drucker gerade, und wann ist die nächste Wartung fällig?**

Orca-Buddy ersetzt OrcaSlicer nicht: Zerlegt und gedruckt wird weiter dort. Es steuert auch den Drucker nicht, es liest nur.

## Was es kann

### Profile

- **Filamente:** Karten mit Farbe, Sternen, Bestand und Notiz. Filterknöpfe für Sorte, Hersteller und Bestand. Ein Klick auf den Farbpunkt öffnet den Farbwähler. Die Messwerte kommen aus Orca. Beim ersten Start baut Orca-Buddy die Sammlung auf Wunsch aus deinen gespeicherten Profilen auf.
- **Druckprofile, Drucker und Düsen:** Schnellzugriff auf die wichtigsten Einstellungen, Suche auf Deutsch und Englisch, eigene Werte fett neben dem Wert der Vorlage. Schieberegler zeigen die Vorlage als orangen Strich in der Mitte und deine Abweichung in Grün.
- **Projekt und Objekte:** öffnet eine 3MF-Datei und gibt jedem Objekt eigene Werte, zum Beispiel mehr Wände nur für einen Haken. Gespeichert wird daneben als „… (Orca-Buddy).3mf“. Aus heruntergeladenen Dateien entfernt Orca-Buddy auf Wunsch die Profile des Erstellers, damit deine eigenen gelten.
- **Profilwächter und Sicherungen:** sichert täglich alle eigenen Profile (30 Tage) und meldet, wenn außerhalb von Orca-Buddy eines verschwindet oder sich ändert. Vor jedem Schreiben entsteht eine Sicherung, die sich mit einem Klick zurückholen lässt. Den Ordner dafür wählst du selbst, zum Beispiel auf einem anderen Laufwerk.

| Filamente | Eigene Werte je Objekt |
|---|---|
| ![Filamentkarten mit Farbe, Kernwerten und Bestand](docs/bilder/filamente.png) | ![Projekt mit zwei Objekten, eines mit eigener Wandzahl](docs/bilder/projekt.png) |

### Drucken

- **Drucker & CFS live:** Fortschritt, Temperaturen, Filamentfächer, Lüfter, Bewegung, Höhenkarte des Betts, Elektronik und auf Wunsch alle Rohwerte. CFS ist die Filament-Wechselbox von Creality.
- **Druckverlauf:** Verbrauch und Kosten je Druck. Dazu Bewertung „gut“ oder „schlecht“, Notiz, Foto und die Werte, mit denen gedruckt wurde.
- **Rezepte:** Drucker, Druckprofil und Filamente als feste Kombination, mit der Orca startet.

| Drucker live | Druckverlauf |
|---|---|
| ![Laufender Druck mit Temperaturen und Filamentfächern](docs/bilder/drucker-live.png) | ![Liste der Drucke mit Dauer, Material und Kosten](docs/bilder/druckverlauf.png) |

### Lager & Pflege

- **Spulen:** Restgramm, Preis, Lagerort und Warnung. Fertige Drucke zählen die Spule in Gebrauch automatisch herunter. Etiketten mit QR-Code als PDF.
- **Wartung:** Aufgaben nach Druckstunden oder Tagen, dazu die Zähler, die der Drucker selbst führt.

![Spulen mit Restmenge, Preis und Lagerort](docs/bilder/spulen.png)

### KI-Assistent

Die KI liest deine Profile und schlägt Werte vor. **Übernehmen musst du sie immer selbst.** Zur Wahl stehen

- Claude Code (Claude-Abo),
- ein API-Schlüssel für Claude, OpenAI, Google Gemini, Mistral, OpenRouter oder einen anderen Dienst mit „Chat Completions“-Schnittstelle,
- ein Modell auf dem eigenen Rechner mit Ollama oder LM Studio.

Über MCP, eine gemeinsame Steckdose für KI-Programme, lesen auf Wunsch auch Programme wie Claude Desktop die Profile und schicken Vorschläge an Orca-Buddy. Ohne KI funktioniert alles andere genauso.

| Beispielgespräch (nachgestellt) | Auswahl der KI |
|---|---|
| ![Die KI schlägt zwei Werte vor, die sich einzeln übernehmen lassen](docs/bilder/ki-gespraech.png) | ![Kacheln der möglichen KI-Anbieter](docs/bilder/ki-assistent.png) |

### Hell und dunkel

Die Oberfläche folgt der Windows-Einstellung.

![Übersicht im dunklen Design](docs/bilder/uebersicht-dunkel.png)

## Einrichten

1. Bei den [Releases](https://github.com/zoppo59/orca-buddy/releases) die oberste Version nehmen und unter „Assets“ `Orca-Buddy-Setup-….exe` herunterladen und starten. Windows warnt vor einem unbekannten Herausgeber, weil die App nicht signiert ist (ein Zertifikat kostet Geld): „Weitere Informationen“, dann „Trotzdem ausführen“.
2. Auf der Übersicht „Aus meinen Profilen aufbauen“ wählen: Orca-Buddy schlägt aus den gespeicherten Filamentprofilen Name, Hersteller, Sorte und Farbe vor. Wer schon eine Datenbank hat, wählt „Vorhandene verbinden“.
3. Unter „KI-Assistent“ eine KI auswählen, die Angaben eintragen und „Verbindung testen“ anklicken. Lehnt Claude Opus 5.6 eine Anfrage ab, übernimmt beim API-Schlüssel automatisch ein anderes Claude-Modell.

## Gut zu wissen

- Orca liest Profile nur beim Start. Orca-Buddy schreibt deshalb nur, wenn Orca geschlossen ist.
- Gebraucht wird OrcaSlicer 2.5 oder neuer.
- Vorlagen von Orca bleiben unangetastet. Geschrieben werden nur eigene Profile und nur Werte, die von der Vorlage abweichen.
- Die Filamentdatenbank liegt ab dem ersten Speichern in `orca-buddy-filamente.json`. Wer die HTML-Seite bisher mit einem eigenen Skript erzeugt hat, startet es danach nicht mehr, sonst überschreibt es sie mit altem Stand.
- Der Drucker braucht Moonraker (den Dienst hinter Fluidd und Mainsail). Orca-Buddy liest dort nur, gesteuert wird nichts. Die Adresse kommt aus dem Druckerprofil oder aus den Einstellungen.
- Verbrauch und Filament stehen in der Druckdatei, die Orca erzeugt. Orca-Buddy gleicht sie mit der Fadenlänge ab, die der Drucker gemessen hat, damit Spülreste mitzählen. Bei abgebrochenen Drucken ist der Verbrauch geschätzt, ab und zu wiegen hilft. Drucke vor dem Anlegen einer Spule werden nicht abgezogen.
- Spulen, Verlauf, Rezepte und Wartung liegen in `orca-buddy-werkstatt.json` neben der Filamentdatenbank, Fotos im Ordner `Druckfotos`.
- Für ein Rezept ändert Orca-Buddy in `OrcaSlicer.conf` nur die zuletzt gewählte Kombination.
- Zugangsdaten des Druckers gehen an keine KI. Was die KI nachliest (Profile, Notizen, Druckverlauf, Fotos), geht an den gewählten Anbieter. Bei lokalen Modellen bleibt es auf dem Rechner.
- API-Schlüssel liegen verschlüsselt in den Einstellungen und gelten nur für die Adresse, für die sie eingetragen wurden.
- Der MCP-Zugang ist ab Werk aus, nur auf diesem Rechner erreichbar und verlangt einen Schlüssel.
- Die Oberfläche folgt den Windows-Designrichtlinien von Microsoft (Abstände, Schriftgrößen, eine Farbe für Bedienelemente) und den WCAG-Kontrastwerten.

## Entwickeln

```
npm ci
npm start
npm test
```

Zum Ausprobieren ohne eigene Profile legt `node tools/beispieldaten.js <Ordner>` erfundene Daten samt nachgebautem Drucker an.

GitHub baut bei jedem Hochladen das Installationsprogramm (Reiter „Actions“). Wird ein Release veröffentlicht, hängt GitHub das Installationsprogramm und den Text aus `VERSIONEN.md` an. Die Liste der Einstellungen erzeugt `tools/build-schema.py` aus dem OrcaSlicer-Quellcode.

Lizenz: AGPL-3.0. Namen und Erklärungen der Einstellungen stammen aus [OrcaSlicer](https://github.com/OrcaSlicer/OrcaSlicer) (AGPL-3.0). Ein Symbol (Schraubenschlüssel): [Feather](https://github.com/feathericons/feather) (MIT). QR-Codes: [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT). Die Ideen zu Spulen, Verlauf und Wartung kamen von [Bambuddy](https://github.com/maziggy/bambuddy).

Orca-Buddy ist ein privates Projekt und gehört nicht zu OrcaSlicer, Creality oder einem der genannten KI-Anbieter. Benutzung auf eigene Verantwortung, ohne Gewähr.
