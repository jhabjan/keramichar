# KERAMICHAR Simulator 2027

![Čekić u ruci keramičara i libela na tek postavljenoj pločici](public/pregled.jpg)

> Ravno je stvar mišljenja. Libela nema mišljenje.

Svi se šalimo da ćemo u keramičare jer je bolja zarada. Ovo je simulator za one koji prvo žele testirati.

Realistična 3D igra keramičara iz prvog lica, u pregledniku, na računalu i mobitelu.

**▶ Igraj: https://beegoesmoo.co.uk/keramichar/**

*English summary [below](#in-english).*

Verzija 1.0.0. alpha · KERAMICHAR by HABJAN

## Što se radi u igri

1. Zamiješaj ljepilo: prvo voda, pa prah.
2. Nanesi ga gleterom.
3. Spusti pločicu i poravnaj je čekićem. Nježno.
4. Zafugiraj, operi i zovi investitora.

Igraš kao **Majstor** ili kao **IT-jevac u prekvalifikaciji**. Posao je isti, ali pravila i rječnik nisu: što je majstoru „Digni pločicu”, IT-jevcu je „Rollback”.

Na gradilištu svira pravi radio uživo, a stanicu možeš mijenjati. Ima i easter eggova. Tko čita kod, neka ne spoila.

Pune upute su u igri, pod „Kako se igra”.

## Pokretanje

Treba ti [Node.js](https://nodejs.org/) 24 ili noviji.

```bash
git clone https://github.com/jhabjan/keramichar.git
cd keramichar
npm install
npm run dev
```

Otvori adresu koju ispiše Vite. Igra se namjerno ne osvježava sama kad promijeniš kod, da ti ne prekine partiju: pritisni F5.

| Naredba | Što radi |
| --- | --- |
| `npm run dev` | razvojni server |
| `npm run mobitel` | isto, ali dostupno i mobitelu na istoj mreži |
| `npm test` | kvadratura, prijevodi i poruke, pločica preko susjedne |
| `npm run check` | provjera tipova |
| `npm run release` | gotova igra u mapi `release/`, spremna za bilo koji statični hosting |
| `npm run bake` | ponovno izračuna svjetlo prostorije (`public/light.bin`) |

## Kako je napravljeno

TypeScript, [Three.js](https://threejs.org/) i Vite. Nema gotovih 3D modela, tekstura ni snimljenih zvukova: sve se slaže u kodu.

| Datoteka | Sadržaj |
| --- | --- |
| `src/main.ts` | tijek igre, kontrole i petlja |
| `src/layout.ts` | mjere prostorije i raspored stvari |
| `src/adhesive.ts`, `src/grout.ts`, `src/mortar.ts` | ljepilo, fuga i miješanje |
| `src/arm.ts`, `src/body.ts`, `src/tools.ts` | ruka, tijelo i alati |
| `src/shards.ts`, `src/debris.ts`, `src/radio.ts` | sve što se može razbiti |
| `src/audio.ts`, `src/stations.ts` | zvukovi i radio stanice |
| `src/lighting.ts`, `src/post.ts`, `tools/bake.ts` | svjetlo i filmska slika |
| `src/i18n/` | tekstovi na hrvatskom i engleskom, posebno za IT-jevca |

U razvojnom načinu stanje igre je dostupno u konzoli kao `window.K`.

## Pridruži se

Traže se majstori svih profila: programeri, dizajneri, prevoditelji, testeri i pravi keramičari. Kako početi piše u [CONTRIBUTING.md](CONTRIBUTING.md).

## Licenca

Copyright (C) 2026 HABJAN

Igra je pod licencom [GNU GPL v3](LICENSE): smiješ je koristiti, mijenjati i dijeliti, i komercijalno. Tko objavi svoju verziju, mora zadržati podatke o autoru i objaviti i njezin kod pod istom licencom.

## Napomena

Radio stanice sviraju preko svojih javnih prijenosa. Nazivi i znakovi stvarnih proizvoda i radio stanica pripadaju njihovim vlasnicima, koji s ovom igrom nisu povezani. Licenca igre ne daje prava na njih.

## In English

A realistic first-person tiling simulator that runs in the browser, on desktop and mobile. Mix the adhesive, spread it, lay the tile, tap it level (gently), grout, wash and face the client. Play as a seasoned pro or as a developer retraining as a tiler. The game is available in Croatian and English.

Play: https://beegoesmoo.co.uk/keramichar/

To run it locally you need Node.js 24 or newer: `npm install`, then `npm run dev`. Contributions are welcome, and issues and pull requests in English are fine. Licensed under the [GNU GPL v3](LICENSE); third-party names and logos belong to their owners.
