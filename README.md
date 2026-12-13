# Superheldenfilms

Een privé-overzicht van alle superheldenfilms en -series. Je ziet per titel of je hem hebt, hoe je hem vond, de poster en trailer, en de cijfers.

**Hoe het werkt:** de site draait op GitHub Pages, de data staat in Firebase Firestore en je logt in met Google. Posters, trailers, cast en speelduur komen van TMDb.

## Bestanden
| Bestand | Wat |
|---|---|
| `index.html`, `style.css`, `app.js` | De site |
| `config.js` | Je Firebase-gegevens, je e-mailadres en de TMDb-sleutel |
| `films.json` | Je opgeschoonde sheet (254 titels), voor de eerste import |
| `firestore.rules` | Beveiligingsregels: alleen jij kunt lezen en schrijven |

## Eenmalig instellen

### 1. Firestore-regels
1. Ga in Firebase naar **Firestore** → tabblad **Rules**.
2. Vervang alles door de inhoud van `firestore.rules`.
3. Klik op **Publish**.

### 2. Google-login
1. Ga naar **Authentication** → **Sign-in method** en zet **Google** aan.
2. Voeg onder **Settings** → **Authorized domains** het domein `bldegroot-code.github.io` toe.

### 3. Op GitHub zetten
1. Maak op github.com een nieuwe repository met de naam `superhelden`.
2. Kies **Add file** → **Upload files**, sleep alle bestanden erin en klik op **Commit changes**.
3. Ga naar **Settings** → **Pages**, kies Branch `main` en map `/ (root)` en klik op **Save**.
4. Na ongeveer een minuut staat de site op https://bldegroot-code.github.io/superhelden/

### 4. Data erin zetten
1. Open de site en log in met bldegroot@gmail.com. Je komt vanzelf op de pagina **Beheer** (het tandwiel).
2. Klik op **Importeer films.json**.
3. Klik daarna op **Start ophalen** om bij alle titels de posters en trailers op te halen. Dit duurt een paar minuten.
4. Klik op **Logo's ophalen** voor de logo's op de ruggen in Mijn kast. Titels die je ná deze versie koppelt of toevoegt, krijgen hun logo automatisch.
5. Controleer daarna een paar titels. Is de koppeling verkeerd, dan pas je die aan op de filmpagina met **Opnieuw ophalen via TMDb**.

## Gebruik
- **Rating, gezien, bezit, verlanglijst en notitie** pas je aan op de filmpagina. Alles wordt direct opgeslagen.
- **Gegevens bewerken** gebruik je voor universum, deel, cijfers (zoals de eindstand VS), de releasedatum of een eigen YouTube-trailercode.
- **+ Toevoegen** zoekt een nieuwe titel op TMDb. Poster, trailer en cast worden dan automatisch ingevuld.
- **Mijn kast** toont je schijven als ruggen in een kast. Versleep ze of klik erop en gebruik de pijlen. Je volgorde wordt opgeslagen. Gestippelde ruggen zijn films die je nog niet hebt.
- **Back-up** maak je via Beheer → Download back-up.
- **Bekijken zonder in te loggen** kan met `?demo` achter de URL. Je ziet dan de startdata, maar wijzigingen worden niet bewaard.

## Opschoning van je sheet
- Releasedatums die als "2023" waren opgeslagen, kregen weer het juiste jaar uit de kolom Jaar.
- Een datum van "1-jan." zonder jaar geldt als onbekend.
- Sterren `*` tot `*****` werden je rating (1–5) en die titels staan op "gezien".
- Bij Dvd/Blu-ray werd een `x` of een leeg vak "niet in bezit".
- Series, animatieseries en specials zijn herkend aan "series", "seizoen" en "special presentation" in de titel.
- De eindstand VS stond niet in je sheet. Dat veld is er nu wel, maar nog leeg.
