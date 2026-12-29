# WEMEDIA Cockpit

Modulares Agentur-Dashboard (Prototyp, statisch). Deploy auf Vercel: Framework „Other“, kein Build.


## Anmeldung
Eine einzige Maske für alle (`middleware.js`): E-Mail und persönliches Passwort (Supabase). Danach landet jeder in seinem Bereich. Kein gemeinsames Team-Passwort mehr.
- Die Maske meldet bei Supabase an und schickt die Sitzung an `/__login`. Dort wird die Unterschrift geprüft und ob es ein Team-Profil gibt, dann öffnet ein HttpOnly-Cookie die Seite für 30 Tage. Daten gibt es nur mit gültiger Sitzung (RLS).
- „Passwort vergessen oder noch keines?“ und die Einladung schicken einen Link (`login-link`), der zu „Dein Passwort“ führt.
- Das CRM hat keine eigene Anmeldung: Das Cockpit reicht die Sitzung per Formular weiter, `darf_crm()` entscheidet.
- Öffentlich bleiben: Terminbuchung im CRM (`?book=1`), Kunden-Fragebogen (`?onboarding=…`) und Freigabe-Seite (`/kunde`).
- Abmelden: `/__logout`.

## Projekte & To-dos (internes Projektmanagement)
Eigener Bereich im Cockpit (`projekte.js`, `projekte.css`): Aufgaben im Team zuschieben, Arbeitsschritte je Person, Kommentare, lückenloser Verlauf, Board, Projekte, Tagesreport (werktags 16:30) und WE-Update (Mittwoch 10:30).
- Daten: Tabellen `pm_*` in Supabase (Migration `20261222000011_projekte_todos.sql`). Den Verlauf (`pm_activity`) schreibt die Datenbank per Trigger – der Browser kann ihn nicht ändern.
- Rechte: nur Team; Kunden sehen nichts. Tagesreports sieht nur die eigene Person und der Admin.
- Zeiten ändern: `PM_REPORT` und `PM_MEET` oben in `projekte.js`.

## 3D-Grafiken
`iso.js` zeichnet die animierten isometrischen Grafiken im eigenen Wemedia-Look (Blöcke mit runden Kanten aus getöntem Glas). Einbau: `<div class="iso" data-iso="admin"></div>` und `isoMount()`. Szenen: admin, sales, smm, grafik, performance, kunde, projekte, cockpit (Gesamtübersicht im Banner der Rollen-Seite).

Die Rollen-Seite (Anmeldung / Vorschau) hat dieselbe Aufteilung wie das Cockpit: Sidebar mit den Bereichen, Banner mit Headline, darunter die Kacheln.

## Neue Version ausliefern

Bei jedem Go-live zwei Stellen gleich hochzählen: `APP_V` in `index.html` und `v` in `version.json` (dazu die `?v=` an `projekte.css`, `iso.js`, `projekte.js`). Offene Tabs prüfen alle 5 Minuten `version.json` und zeigen bei einem Unterschied den Hinweis „Neue Version – jetzt neu laden“.

## Kundenlogos

Fertige Logo-Kacheln liegen in `logos/<kunde>.jpg` (quadratisch). Am Kunden steht im Feld `logo` der Pfad (z. B. `logos/mayduna.jpg`). Die Kunden-Box und der Kopf im Kundenprofil zeigen dieses Logo; ohne Eintrag wird das Logo aus dem Markenprofil genommen, sonst der Anfangsbuchstabe.

## Onboarding

Eigener Bereich (`onboarding`) zwischen „Projekte & To-dos“ und „Social Media“, für Super-Admin und Social Media. Neue Kunden aus dem CRM (`fromDeal`) stehen dort, bis das Onboarding abgeschlossen ist (`brands.ob.doneAt`) – erst dann erscheinen sie in der Kundenliste von Social Media. Bestandskunden ohne Deal bleiben in Social Media und stehen im Onboarding unter „Markenprofil nachtragen“.

## Redaktionsplan „Vorschau & Plan“

Standard-Ansicht im Kundenprofil (Tab „Redaktionsplan“, jetzt der erste Tab): links der Feed, wie er auf Instagram aussehen wird (neueste zuerst, mit Status und Datum auf der Kachel), rechts der Posting-Plan mit allen noch nicht geposteten Beiträgen (nächster Termin zuerst). Gleicher Aufbau wie im Kunden-Dashboard auf car-rep.at. „Kalender“ und „Liste“ bleiben als weitere Ansichten.

## Kunden-Dashboards und ClickUp-Übernahme

- `kunden-portal`: Kunden-Dashboards (car-rep.at, Galaxy Fitness) holen ihre Beiträge aus dem Cockpit und schicken Freigabe, Korrektur und Kommentar zurück. Je Kunde ein Schlüssel (`portal_keys`, nur der Hash) und beim Kunden zwei Einstellungen: `WEMEDIA_PORTAL_URL`, `WEMEDIA_PORTAL_KEY`.
  Seit 28.12.2026 auch Kampagnen (Budget freigeben, Änderung, Kommentar, Anpassung) und `stand`: ein Stempel, den das Galaxy-Dashboard alle 20 Sekunden vergleicht. Antworten an den Kunden im Cockpit mit „An Kunde:“ beginnen. Das Kundenprofil zeigt „Kunden-Dashboard verbunden · zuletzt abgerufen …“ (`portal_stand`).
  Beiträge und Kampagnen haben `creative` (Bilder in Reihenfolge) und `vids` ({Titelbild: Video}), Hochladen in `beitrag.js`, über 6 MB in Teilen (TUS, `bmTeile`). Die Obergrenze setzt Supabase → Storage → Settings. `approval.cre` merkt sich, welche Werbemittel der Kunde freigegeben hat; später ergänzte warten auf `camp_creatives`. `clients.data.metaAb` = Berichte nur für Kampagnen, die ab diesem Tag gestartet sind (Cockpit und Galaxy). Gelöschte Beiträge landen automatisch in `geloescht_sicherung`.
- `clickup-import`: einmaliger Umzug der Redaktionspläne aus ClickUp (24.12.2026, 761 Beiträge). Ohne gültiges Ticket (`agent_tickets`, purpose `clickup-import`) macht die Funktion nichts.

## Internes zum Kunden
Meeting-Protokolle stehen im Kundenprofil im eigenen Reiter „Meetings“ (neuestes oben und offen); Kontakte und „Gut zu wissen“ bleiben unter „Profil & Marke“. Der Editor steckt in `protokoll.js` (Objekt `PR`): Werkzeugleiste, automatische Gliederung beim Einfügen, Anzeige nur mit erlaubten Tags. Gespeichert werden `h` (formatiert) und `x` (reiner Text für Suche und Agenten).


Kontakte, „Gut zu wissen“ und Meeting-Protokolle liegen in der eigenen Tabelle `client_intern` (nur Team, Kunden mit Portal-Login haben keinen Zugriff). Anzeige und Bearbeiten im Kundenprofil unter „Profil & Marke“. Vereinbarte Leistungen stehen in `clients.data.leistung`. Branchen-Vorlagen im Markenprofil gibt es live nur noch bei neuen Kunden aus dem Verkaufsgespräch.

## Wissensdatenbank
Tabellen `wissen` (Einträge mit Art, Quelle, Status vorschlag/aktiv/abgelehnt/veraltet) und `wissen_quellen` (was schon ausgewertet ist), nur Team. Reiter „Wissen“ im Kundenprofil (`wissen.js`). Die Aktion `lernen` im `content-agent` wertet neue Protokolle, „Gut zu wissen“ und Kundenkommentare aus (4 pro Aufruf; `nur_zaehlen` kostet nichts) und schreibt Vorschläge. Nach dem Speichern eines Protokolls läuft sie automatisch. Der Content-Agent bekommt nur bestätigte Einträge (`kundenwissen`).

## E-Mail-Erinnerung Tagesreport
Edge Function `login-link`: Login-Link und Einladungen per Resend (die eingebauten Supabase-Mails gehen nur an Projektmitglieder), Bremse in `login_mails`. Der Link öffnet `#anmelden/<art>/<code>`; erst der Klick auf „Jetzt anmelden“ löst ihn ein.

Edge Function `erinnerung`, ausgelöst von pg_cron (Job `tagesreport-erinnerung`), Mo–Fr 16:30 Wiener Zeit, nicht an österreichischen Feiertagen. Empfänger stehen in `team_mail` (die Login-Adressen in `profiles` bleiben getrennt), verschickt wird über Resend. Secrets: `RESEND_API_KEY`, optional `RESEND_FROM`. `{nur_zeigen:true}` verschickt nichts.

## Video-Skript
Jede Kampagne hat ein Video-Skript nach WEMEDIA-Muster (3 Hooks, Hauptskript, ein CTA pro Monat, Referenzen), nur fürs Team sichtbar. Code in `skript.js`, gespeichert in `campaigns.data.skript` (`h`,`x`,`am`,`von`), Agent-Aktion `skript` im `content-agent`.
