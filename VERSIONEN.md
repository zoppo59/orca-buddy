# Versionen

Orca-Buddy ist eine Beta, also noch nicht ausgereift. Die neueste Version steht oben. Die Bilder sind mit der jeweiligen Version aufgenommen und zeigen erfundene Beispieldaten.

## 0.5.5 – 02.01.2027

**Farbe direkt auf der Karte ändern**

- Ein Klick auf den Farbpunkt eines Filaments öffnet den Farbwähler. Die neue Farbe wird sofort gespeichert.
- Der Farbfilter aus 0.5.4 ist wieder weg, er war zu umständlich. Die Knöpfe für Sorte, Hersteller und Bestand bleiben.

![Filamente mit Filterknöpfen und Farbpunkten](docs/bilder/0.5.5-filamente.png)

## 0.5.4 – 02.01.2027

**Filterknöpfe in der Filamentdatenbank**

- Knöpfe für Sorte, Hersteller und Bestand, wie auf der HTML-Seite. Alle Filter lassen sich verbinden.
- Farbfilter mit Farbwähler: Farbe aussuchen, und Orca-Buddy zeigt die ähnlichsten Filamente zuerst. Wie ähnlich sie sein müssen, stellst du in drei Stufen ein.
- Ein Klick auf den Farbpunkt einer Karte zeigt Filamente in ähnlicher Farbe.
- Sortieren per Knopf, jetzt auch nach Sorte, PA und Bestand. Noch einmal klicken dreht die Richtung um.

![Filamente nach Farbe gefiltert](docs/bilder/0.5.4-filter.png)

## 0.5.3 – 30.12.2026

**Fremde Profile entfernen**

- Heruntergeladene 3MF-Dateien bringen oft Drucker, Druckprofil und Filamente ihres Erstellers mit. Unter „Projekt & Objekte“ legt Orca-Buddy eine Kopie ohne diese Profile an, dann gelten in Orca deine eigenen. Das Original bleibt unverändert.
- Vorher zeigt Orca-Buddy, was in der Datei steckt. Werte an einzelnen Objekten entfernst du auf Wunsch mit. Modifikatoren und Stützblocker bleiben.
- Orca-Buddy ist jetzt als Beta gekennzeichnet.
- Beim Öffnen eines Projekts weist Orca-Buddy auf Profile hin, die du nicht hast.

![Übersicht der fremden Profile vor dem Entfernen](docs/bilder/0.5.3-fremde-profile.png)

## 0.5.2 – 30.12.2026

**Schieberegler**

- Einstellungen mit sinnvollem Bereich haben jetzt einen Schieberegler, zum Beispiel Tempo, Temperatur, Wände, Fülldichte und Fluss. Der orange Strich in der Mitte ist der Standard aus der Vorlage, der grüne Balken zeigt die Abweichung. Zurück in der Mitte gilt wieder die Vorlage.
- Das Zahlenfeld daneben bleibt für genaue Werte und für Werte außerhalb des Reglers. Mit den Pfeiltasten geht es Schritt für Schritt.
- Alle in Orca eingerichteten Drucker erscheinen, auch ohne eigenes Profil.
- Behoben: Einige Einstellungen, zum Beispiel das Tempo interner Brücken, nahmen keine Prozentwerte an.

![Schieberegler im Filamentprofil](docs/bilder/0.5.2-regler.png)

## 0.5.1 – 30.12.2026

**Leichter zu finden**

- Sicherungen: Orca-Buddy fragt, wo sie liegen sollen. Der Ordner lässt sich unter „Einstellungen“ und „Sicherungen“ ändern, vorhandene werden mitkopiert. Ist das Laufwerk einmal nicht da, sichert Orca-Buddy solange in den App-Ordner und trägt später nach.
- Filamentdatenbank: Kacheln und Seiten, die sie brauchen, bieten das Einrichten gleich an. In den Einstellungen lässt sie sich aufbauen, verbinden und öffnen. Beim Verbinden genügt der übergeordnete Ordner.
- Drucker & Düsen zeigt die eigenen Druckprofile, die zum Drucker passen. Die Profilsuche findet auch Treffer in den anderen Bereichen.

![Einstellungen mit Ordnern für Filamentdatenbank und Sicherungen](docs/bilder/0.5.1-einstellungen.png)
![Drucker mit passenden Druckprofilen](docs/bilder/0.5.1-drucker-duesen.png)

## 0.5.0 – 30.12.2026

**Eigene KI und neue Oberfläche**

- KI nach Wahl: Claude Code, API-Schlüssel für Claude, OpenAI, Google Gemini, Mistral, OpenRouter und andere Dienste, oder ein Modell auf dem eigenen Rechner mit Ollama oder LM Studio.
- Andere KI-Programme wie Claude Desktop können sich über MCP anschließen. Der Zugang ist aus, bis du ihn einschaltest.
- Übersicht mit farbigen Kacheln, vier Abschnitte mit eigener Farbe und Symbolen, bessere Kontraste, auch in kleinen Fenstern lesbar.
- Behoben: Zwei Sicherungen in derselben Millisekunde konnten sich überschreiben.

Noch nicht mit echten Anbietern geprüft, nur mit nachgebauten. Nach dem Einrichten bitte „Verbindung testen“ anklicken.

![Übersicht mit farbigen Kacheln](docs/bilder/uebersicht.png)
![Auswahl der KI](docs/bilder/ki-assistent.png)
![Vorschlag der KI im Gespräch, nachgestellt](docs/bilder/ki-gespraech.png)

## 0.4.0 – 30.12.2026

**Drucker & CFS live**

- Alle Angaben, die der Drucker hergibt: Fortschritt, Temperaturen, Filamentfächer, Lüfter, Bewegung, Elektronik, Höhenkarte des Betts und auf Wunsch sämtliche Rohwerte.
- Wartungszähler, die der Drucker selbst führt.
- Verbrauch nach gemessener Fadenlänge, damit Spülreste mitzählen.

![Laufender Druck mit Temperaturen und Filamentfächern](docs/bilder/0.4.0-drucker-live.png)

## 0.3.0 – 30.12.2026

**Werkstatt**

- Profilwächter mit täglicher Sicherung aller Profile.
- Spulen mit Restmenge, Preis, Lagerort und Etiketten mit QR-Code.
- Druckverlauf mit Verbrauch, Kosten, Bewertung, Notiz und Foto.
- Druckerstatus, Rezepte und Wartungsplan.

![Druckverlauf](docs/bilder/0.3.0-druckverlauf.png)
![Spulen](docs/bilder/0.3.0-spulen.png)

## 0.2.0 – 29.12.2026

**Leichter Einstieg**

- Filamentdatenbank aus den gespeicherten Orca-Profilen aufbauen: Name, Hersteller, Sorte und Farbe werden vorgeschlagen und vor dem Anlegen geprüft.

![Übersicht beim ersten Start](docs/bilder/0.2.0-uebersicht.png)
![Vorschläge für die Filamentdatenbank](docs/bilder/0.2.0-datenbank-aufbauen.png)

## 0.1.0 – 29.12.2026

**Erste Fassung**

- Filament-, Druck- und Druckerprofile ansehen, durchsuchen und ändern, immer mit Sicherung.
- Filamentdatenbank mit Sternen, Bestand und Notizen.
- Eigene Werte je Objekt in 3MF-Projekten.
- Claude im Gespräch, mit Vorschlägen zum Übernehmen.

![Filamente](docs/bilder/0.1.0-filamente.png)
![Druckprofile](docs/bilder/0.1.0-druckprofile.png)
