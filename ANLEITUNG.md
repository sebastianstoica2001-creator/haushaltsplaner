# Haushaltsplaner einrichten

Einmalig, am besten am Computer. Einzelne Menünamen können bei Supabase und GitHub leicht anders heißen.

## 1. Datenbank (Supabase)
1. Auf supabase.com ein kostenloses Konto anlegen und ein neues Projekt erstellen. Region: **Frankfurt (eu-central-1)**.
2. **SQL Editor** öffnen, den ganzen Inhalt von `supabase/migrations/0001_init.sql` einfügen und **Run** drücken. Nur einmal ausführen.
3. **Authentication → Sign In / Providers**: „Allow new users to sign up“ **ausschalten**. So kann sich niemand Fremdes registrieren.
4. **Authentication → Users → Add user → Create new user**: für jede Person E-Mail und ein langes Passwort eintragen, „Auto Confirm User“ anhaken.
5. **Project Settings → API Keys**: die Project URL und den **Publishable Key** kopieren und in `.env.production` eintragen. Den Secret Key niemals weitergeben.

## 2. Veröffentlichen (GitHub)
1. Ein **öffentliches** Repository anlegen und den Code hochladen. Eure Finanzdaten sind nicht darin.
2. **Settings → Pages → Source: GitHub Actions** wählen.
3. Unter **Actions** den Ablauf „Veröffentlichen“ starten. Danach steht dort die Adresse der App.

## 3. Auf dem iPhone
1. Die Adresse in **Safari** öffnen, **Teilen → Zum Home-Bildschirm**.
2. Die App über das neue Symbol öffnen und anmelden.
3. Erste Person: **Neu anlegen**. Danach unter **Mehr → Partner einladen** einen Code erzeugen.
4. Zweite Person: anmelden, **Ich habe einen Code** wählen und ihn eingeben.

## Gut zu wissen
- **Sicherung:** Der kostenlose Tarif macht keine automatischen Sicherungen. Speichert einmal im Monat unter **Mehr → Sicherung** eine Datei.
- **Pause:** Nach etwa einer Woche ohne Nutzung pausiert Supabase das Projekt. Im Supabase-Dashboard lässt es sich wieder starten.
- **Passwort vergessen:** Im Supabase-Dashboard unter Authentication → Users neu setzen.

## Für Entwickler
`npm install`, dann `npm run dev` (Demo mit Beispieldaten, `?demo&leer` startet leer).
Tests: `npm test`, `npm run test:db`, `npm run e2e` (nach `npm run build`), `PGRST=/pfad/zu/postgrest npm run e2e:sync`.
