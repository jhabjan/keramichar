<div align="center">

<a href="https://beegoesmoo.co.uk/keramichar/"><img src="public/pregled.jpg" alt="KERAMICHAR Simulator 2027: čekić u ruci keramičara i libela na tek postavljenoj pločici" width="100%"></a>

# KERAMICHAR Simulator 2027

**Svi se šalimo da ćemo u keramičare jer je bolja zarada.**<br>
Ovo je simulator za one koji prvo žele testirati.

<a href="https://beegoesmoo.co.uk/keramichar/"><img src="docs/igraj.svg" alt="Igraj odmah" width="240"></a>

Besplatno, u pregledniku, na računalu i mobitelu

![Verzija: 1.0.0 alpha](https://img.shields.io/badge/verzija-1.0.0_alpha-d9a106)
[![Licenca: GPL v3](https://img.shields.io/badge/licenca-GPL_v3-3f7d86)](LICENSE)
![TypeScript](https://img.shields.io/badge/TypeScript-3178c6?logo=typescript&logoColor=white)
![Three.js](https://img.shields.io/badge/Three.js-222222?logo=threedotjs&logoColor=white)
![Pull requestovi su dobrodošli](https://img.shields.io/badge/PR-dobrodo%C5%A1li-5b8c3a)

[O igri](#o-igri) · [Dva lika](#dva-lika) · [Kontrole](#kontrole) · [Pokretanje](#pokretanje) · [Pridruži se](#pridruži-se) · [English](#in-english)

</div>

## O igri

Realistična 3D igra keramičara iz prvog lica. Imaš pod koji treba složiti, kantu, gleter i investitora koji uvijek gleda. Na početku biraš koliko pločica slažeš prije fugiranja: od jedne do cijelog poda (28).

1. 🪣 **Zamiješaj ljepilo.** Prvo voda, pa prah, pa mješalica.
2. 🧱 **Nanesi ga gleterom.** Premalo i pločica je šuplja, previše i strši.
3. 🔨 **Spusti pločicu i kucni čekićem.** Nježno. Ako nisi kucnuo nježno, pokupi krhotine.
4. 📏 **Provjeri libelom.** Ravno je stvar mišljenja. Libela nema mišljenje.
5. 🔁 **Zovi investitora, pa na sljedeću.** Red po red, do praga.
6. 🧽 **Zafugiraj, operi i predaj posao.** Pet zvjezdica ili reklamacija.

<div align="center">
<img src="docs/razbijanje.webp" alt="Animacija: čekić udarac po udarac savije i razbije libelu, a zatim pukne i pločica" width="100%"><br>
<sub><b>Rekao sam nježno!</b></sub>
</div>

### S gradilišta

<table>
  <tr>
    <td width="50%"><img src="docs/voda.jpg" alt="Voda se ulijeva u kantu"><br><sub>Prvo voda, pa prah. Nikad obrnuto.</sub></td>
    <td width="50%"><img src="docs/mijesanje.jpg" alt="Bušilica s mješalicom miješa ljepilo u kanti"><br><sub>Miješaj dok ne bude kao puding.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/ljepilo.jpg" alt="Ruka gleterom grabi ljepilo iz kante"><br><sub>Zagrabi. Ne štedi, nije tvoje.</sub></td>
    <td><img src="docs/gleter.jpg" alt="Nazubljeni gleter razvlači ljepilo po podu"><br><sub>Brazde u istom smjeru. Kao u crtankama.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/polaganje.jpg" alt="Ruka vakuumskim držačem spušta pločicu na ljepilo"><br><sub>Milimetar lijevo. Ne, drugi lijevo.</sub></td>
    <td><img src="docs/libela.jpg" alt="Libela na pločici i gumeni čekić u ruci"><br><sub>Libela nije čekić. Čekić nije libela.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/krhotine.jpg" alt="Ruka skuplja krhotine razbijene pločice"><br><sub>Tko razbije, taj i kupi.</sub></td>
    <td><img src="docs/fugiranje.jpg" alt="Ruka gumenom gladilicom utiskuje fugu"><br><sub>Fuga je važnija od priče.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/cijedenje.jpg" alt="Dvije ruke cijede spužvu iznad kante"><br><sub>Iscijedi je k’o investitor majstora.</sub></td>
    <td><img src="docs/pauza.jpg" alt="Keramičar na pauzi drži bocu mineralne vode"><br><sub>Pauza je dio tehnologije.</sub></td>
  </tr>
</table>

<div align="center">
<img src="docs/grafit.jpg" alt="Grafit Developers Hrvatska Relaxed na zidu iznad svježeg ljepila" width="100%"><br>
<sub>Umjetnost je ostala od prethodne ekipe.</sub>
</div>

📻 **Nema gradilišta bez radija.** Svira pravi radio uživo, a postaju biraš sam. Ako ti se pjesma ne sviđa, tu je i čekić.

🥚 **Ima i easter eggova.** Tko čita kod, neka ne spoila.

## Dva lika

Posao je isti, ali pravila i rječnik nisu.

<img src="docs/likovi.jpg" alt="Izbor lika u igri: Majstor ili IT-jevac u prekvalifikaciji" width="100%">

| 👷 Majstor | 💻 IT-jevac u prekvalifikaciji |
| --- | --- |
| Zamiješaj ljepilo | Buildaj ljepilo |
| Uzmi pločicu | Uzmi pločicu iz backloga |
| Libela | Pokreni testove |
| Digni pločicu | Rollback |
| Fugiraj | Deploy fuge |
| Zovi investitora | Code review |
| Pauza | Daily |
| Predaj posao | Zatvori ticket |

## Kontrole

| Miš i tipkovnica | Što radi |
| --- | --- |
| Pomak miša | vodi ruku |
| Lijevi klik | radi alatom; drži i vuci |
| Drži klik s pločicom i povuci | okreće je; puštanje je ne spušta |
| Dvoklik ili <kbd>Enter</kbd> | spušta pločicu; ako si blizu, križići je sami navedu |
| Kratak klik na libelu | pokupi je; duži je udarac čekićem |
| Desna tipka | pogled oko sebe |
| Kotačić | okreće šaku s gleterom (i dok vučeš) ili pločicu; inače te naginje bliže |
| <kbd>Ctrl</kbd> + kotačić | nagni se bliže |
| <kbd>Shift</kbd> + kotačić | kut gletera ili sitan okret pločice |
| <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> ili strelice | hodanje na koljenima |
| <kbd>R</kbd> i <kbd>F</kbd> | digni se i spusti |
| <kbd>Q</kbd> i <kbd>E</kbd> | okret šake s gleterom ili okret pločice |

📱 **Na mobitelu:** jedan prst vodi alat i radi, kružić hoda, oko iznad njega okreće pogled, okrugli gumb lijevo okreće šaku s gleterom i dok vučeš ili pločicu u ruci, dva prsta gledaju ili okreću pločicu, gumb „Spusti pločicu” je spušta, a širenje prstiju te nagne bliže.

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

<details>
<summary><b>Sve naredbe</b></summary>

| Naredba | Što radi |
| --- | --- |
| `npm run dev` | razvojni server |
| `npm run mobitel` | isto, ali dostupno i mobitelu na istoj mreži |
| `npm test` | kvadratura, prijevodi i poruke, pločica preko susjedne |
| `npm run check` | provjera tipova |
| `npm run release` | gotova igra u mapi `release/`, spremna za bilo koji statični hosting |
| `npm run bake` | ponovno izračuna svjetlo prostorije (`public/light.bin`) |

</details>

<details>
<summary><b>Kako je napravljeno</b></summary>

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

</details>

## Pridruži se

**Traže se keramičar majstori svih profila:** programeri, dizajneri, prevoditelji, testeri i pokoji pravi keramičar da nam kaže što sve radimo krivo. Kod je otvoren, alat donesi svoj.

- 🛠️ Kako početi i ideje za prvi zadatak: [CONTRIBUTING.md](CONTRIBUTING.md)
- 🐛 Greške i prijedlozi: [Issues](https://github.com/jhabjan/keramichar/issues)
- 📧 Prijave, pohvale i reklamacije: [habjan@gmail.com](mailto:habjan@gmail.com)

## Licenca

Copyright (C) 2026 HABJAN

Igra je pod licencom [GNU GPL v3](LICENSE): smiješ je koristiti, mijenjati i dijeliti, i komercijalno. Tko objavi svoju verziju, mora zadržati podatke o autoru i objaviti i njezin kod pod istom licencom.

Radio stanice sviraju preko svojih javnih prijenosa. Nazivi i znakovi stvarnih proizvoda i radio stanica pripadaju njihovim vlasnicima, koji s ovom igrom nisu povezani. Licenca igre ne daje prava na njih.

## In English

A realistic first-person tiling simulator that runs in the browser, on desktop and mobile. Choose how many tiles to lay, from one to the whole floor. Mix the adhesive, spread it, lay each tile, tap it level (gently), then grout, wash and face the client. Play as a seasoned pro or as a developer retraining as a tiler. The game is available in Croatian and English.

**[Play it here](https://beegoesmoo.co.uk/keramichar/)** and switch the language in the settings.

To run it locally you need Node.js 24 or newer: `npm install`, then `npm run dev`. Contributions are welcome, and issues and pull requests in English are fine. Contact: [habjan@gmail.com](mailto:habjan@gmail.com). Licensed under the [GNU GPL v3](LICENSE); third-party names and logos belong to their owners.

<div align="center">
<br>
<b>KERAMICHAR by HABJAN</b><br>
<sub>Kriva pločica nije bug, nego neravan pod.</sub>
</div>
