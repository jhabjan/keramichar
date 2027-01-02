<div align="center">

<a href="https://beegoesmoo.co.uk/keramichar/"><img src="public/pregled.jpg" alt="KERAMICHAR Simulator 2027: čekić u ruci keramičara i libela na tek postavljenoj pločici" width="100%"></a>

# KERAMICHAR Simulator 2027

**Svi se šalimo da ćemo u keramičare jer je bolja zarada.**<br>
Ovo je simulator za one koji prvo žele testirati.

<a href="https://beegoesmoo.co.uk/keramichar/"><img src="docs/igraj.svg" alt="Igraj odmah" width="240"></a>

Besplatno, u pregledniku, na računalu i mobitelu. Bez instalacije, bez prijave, bez prašine.

![Verzija: 1.0.6](https://img.shields.io/badge/verzija-1.0.6-d9a106)
[![Licenca: GPL v3](https://img.shields.io/badge/licenca-GPL_v3-3f7d86)](LICENSE)
![TypeScript](https://img.shields.io/badge/TypeScript-3178c6?logo=typescript&logoColor=white)
![Three.js](https://img.shields.io/badge/Three.js-222222?logo=threedotjs&logoColor=white)
![Pull requestovi su dobrodošli](https://img.shields.io/badge/PR-dobrodo%C5%A1li-5b8c3a)

[Što je novo](#što-je-novo) · [O igri](#o-igri) · [Uživo i ljestvica](#ljestvica-natjecanje-i-gledanje-uživo) · [Dva lika](#dva-lika) · [Kontrole](#kontrole) · [Pokretanje](#pokretanje) · [Pridruži se](#pridruži-se) · [English](#in-english)

</div>

## Što je novo

### 1.0.6

- **Vidiš koliko ljepila drži pločicu**: dok kucaš, piše postotak i koliko treba, a sličica pokazuje što je ispod. Svijetlo drži, crveno je zrak.
- **Žuti krug**: pokazuje gdje kucnuti. Kucaj u njega i postotak raste.
- **Lakše nabijanje**: svaki udarac sad vrijedi više, a traži se 85 % (IT-jevac 80 %) umjesto 92 %. Ako je ljepila premalo, igra to odmah kaže, da ne kucaš uzalud.
- **Pločicu vučeš, a ne vrtiš**: na računalu drži klik i povuci, a okrećeš je kotačićem ili gumbom „Okreni”. Kad klik nije pritisnut, pločica miruje.
- **Okvir na podu**: žuti je mjesto za pločicu, a drugi pokazuje gdje bi sada sjela. Pozeleni kad je dobro, a naranči kad bi sjela na susjedu.
- **Jače vodilje za gleter**: bolje se vide, a sad ih ima i na mobitelu. Narančaste su kad bi zamazao gotovu pločicu.
- **Jasniji zapisnik**: uz pogled ispod pločice piše što je što i kako popraviti.
- **Rezanje na naslovnici**: šaka više ne radi jogu dok vuče rezač.
- **Verzija igre** piše već kod učitavanja.

<div align="center">
<img src="docs/ljepilo.jpg" alt="Četiri zaslona s mobitela: vodilje gletera, okvir ispod pločice, žuti krug za čekić i postotak ljepila koji raste" width="100%"><br>
<sub>Vodilje, okvir, žuti krug i postotak. Izgovora je sve manje.</sub>
</div>

### 1.0.5

- **Mirniji zaslon**: svi alati su u jednom redu, a mjere u drugom. Ostalo se pokaže tek kad zatreba. Kut gletera piše na njegovu gumbu, a dodir otvara zglob i kut.
- **Jedan gumb „Pomoć”**: pita treba li završiti samo ovu fazu ili cijelu pločicu, pa majstor uskoči.
- **Žuti gumb ne laže**: uvijek pokazuje sljedeći korak. Ako pločica strši, nudi da je digneš, a ne da zoveš investitora.
- **Zvoni mobitel**: javljaju se ljudi kojima si nešto obećao. Odaberi izgovor ili odbij poziv. „Dolazim sutra” i dalje radi.
- **Kvadratura i gledanje uživo** sad su u postavkama, da ne smetaju dok radiš.
- **Lakše fugiranje i pranje**: fuge se pune dvostruko brže, gleter se sam okreće za potezom, a žuti krug na podu pokazuje gdje još fali masa. I ovdje sad radi „Pomoć”, a čekanje da fuga povuče možeš preskočiti.
- **Novi zaslon s mjerama**: zeleno je dobro, žuto traži pažnju, a crveno popravi. Dodirni ga i piše što koja mjera znači.
- **Kraće upute**: posao u četiri rečenice, a detalje otvoriš na dodir.
- **Odmah na posao**: nova igra više ne počinje narudžbom pločica.
- **Radio čeka tebe**: na početnom ekranu je tišina, a svirati počne kad kreneš raditi.
- **Izlaz u svakoj fazi**: „Odustani od radova” stoji gore desno, a na zapisniku i među gumbima.
- **Kamera miruje kod pranja spužve**: kad je kanta iza leđa, pogled se više ne vrti između kante i pločica.
- **Rjeđe poruke**: investitor, mama i susjeda javljaju se tu i tamo, a na mobitelu još rjeđe.
- **Gledanje uživo**: gledatelj odmah vidi što majstor radi i čuje njegovu stanicu, a ne tek kad se nešto promijeni.
- **Dokle igre stižu**: uz pristanak se anonimno broji koliko igara dođe do kojeg koraka, da se vidi gdje je igra preteška. Bez imena, ID-a i adrese.

<div align="center">
<img src="docs/zaslon.jpg" alt="Četiri zaslona s mobitela: nanošenje ljepila, fugiranje, libela na pločici i poziv s tri izgovora" width="100%"><br>
<sub>Jedan red mjera, jedan red alata i jedan žuti gumb. Ostalo je do tebe.</sub>
</div>

<div align="center">
<img src="docs/poziv.jpg" alt="Libela je na pločici, čekić u ruci, a na mobitelu zove gospon Drago i nude se tri izgovora" width="100%"><br>
<sub>Gospon Drago čeka na terasi. Pada kiša.</sub>
</div>

### 1.0.4

- **„Odustani od radova”**: gumb gore desno, u svakoj fazi, vodi na početni ekran, s izgovorom za investitora. Posao ostaje spremljen, a kad se vratiš, netko te dočeka porukom.
- Postavke se više ne zatvaraju same dok majstor radi umjesto tebe.
- **Završi ovu fazu**: zapneš li, majstor odradi samo ljepilo, polaganje, poravnavanje ili čišćenje, a ostalo je opet tvoje. „Završi cijelu pločicu” i dalje odradi sve.
- **Gleter sluša miša**: potez kreće točno gdje klikneš, ide ravno, a rub gotove pločice vodi lim da je ne zamažeš. Crta na podu pokazuje gdje će sjesti.
- **Klik te više ne vuče po sobi**: krećeš se samo tipkama ili kružićem, a alat radi dokle ruka dohvaća. Dalje od toga treba prići, kao i svaki majstor.
- **„Meni izgleda ok, pusti kako je”**: i profesionalac sad može preko crvenog zapisnika. Zvjezdice pamte.
- **Pokupi sve**: krhotine kupiš komad po komad ili pustiš ruku da ih pokupi redom.
- Šaka se okreće bez izvrtanja, klinovi se smire kad prestaneš lupati, a gumbi za radio stanice stoje jedan pored drugog.

### 1.0.3

- **Crni ekran na Pixelu 10**: grafički driver tog mobitela zna se srušiti kad igra crta sjene. Igra sad prepozna takav čip i sunce i sjene računa formulom.
- **Pad grafike više nije kraj smjene**: na bilo kojem uređaju posao se spremi, a igra se sama vrati s jednostavnijom slikom.

### 1.0.2

<div align="center">
<img src="docs/uzivo.jpg" alt="Lijevo početna stranica s popisom majstora koji igraju uživo, desno prijenos uživo s istom radio stanicom" width="100%"><br>
<sub>Lijevo: tko sad igra. Desno: gledaš tuđe koljeno i slušaš njegov radio.</sub>
</div>

- **Ljestvica i „Majstor tjedna”**: svi dobiju isti zadatak, a pobjednik idući tjedan nosi zlatni gleter.
- **Gledanje uživo**: pusti da te drugi gledaju dok klečiš, uključi i prekini usred igre. Gledatelji ti šalju poruke na mobitel u igri.
- **Isti radio za sve**: gledatelj čuje stanicu koju čuješ i ti, i prati kad je promijeniš.
- **Tko sad igra**: na početnoj stranici piše koliko ljudi igra i koga možeš gledati.
- **Ja majstor**: igraj kao gost ili napravi keramičarski identitet s javnim i privatnim ID-em. Bez e-maila i lozinke.
- **Izazov prijatelju**: pošalji link sa svojim rezultatom, pa neka proba bolje.
- **Radio Stubica**, nova stanica. Doprinos: [@mleskovic](https://github.com/mleskovic), prvi pull request u projektu!
- **Pravila i privatnost**: brojač posjeta i radio uživo kreću tek uz pristanak, a „Samo nužno” je jednako blizu.
- **Nova verzija stiže sama**: igra provjeri ima li novije i osvježi se, a spremljeni posao ostaje.
- Majstor sad stvarno obriše ljepilo oko pločice, pa posao prođe i kad ga on završi.

<details>
<summary><b>Što je donijela 1.0.1</b></summary>

- **Pravo rezanje pločica** na ručnom rezaču: mjera, zarez i lom, uz sve načine da to pođe po zlu.
- **Majstor radi brže i pametnije**: pločicu utisne rukom, par puta je kucne i obriše samo ono što je zamazano. Ne pere vam cijeli stan.
- **Novi uvod**: kratki film u tri kadra. Ljepilo, rez, gablec. Cijela struka u pola minute.
- **„Završi postavljanje pločice”**: kad zapne, majstor nastavi od mjesta gdje si stao i postavi pločicu do kraja.
- **Nivelatori**: klipse, klinovi i odbijanje čekićem kad se ljepilo stvrdne.
- **Gablec**: sendvič s parizerom koji se jede zalogaj po zalogaj, šnite koje se odljepljuju jedna od druge i masna fleka za uspomenu.
- **KAJ i gemišt**: toči, pij i podrigni se. Previše promila i soba se počne micati.
- **Međimurska krpa**: briše, prlja se, pere se, cijedi se i, ako si nepažljiv s čikom, gori.
- **Gleter sad stvarno gura**: pokupi i klinove i križiće s pločica, a poslije ga opereš u kanti.
- **Kanta za šutu**: krhotine više ne ostaju pokraj tebe, nego idu u smeće.
- **Veći prozor i filmski pogled**: dvorište s maslinom, sunce kroz krošnje, sjene po travi, susjedova kuća i Modrićev dres na štriku.
- **Glasnoća radija** kotačićem iznad radija ili dodirom na mobitelu. Tiše je kad mu okreneš leđa.
- **IT-jevac s prijevodom**: uz svaki IT izraz sad piše i kako to zove majstor.
- Realističnija vreća ljepila, a ruke i alat više ne prolaze kroz kante i boce.
- Grudice uz rub kante više ne koče miješanje, a zlatni gleter opet radi.

</details>

## O igri

Realistična 3D igra keramičara iz prvog lica. Imaš pod koji treba složiti, kantu, gleter, ručni rezač i investitora koji uvijek gleda. Ljepilo se suši, pločice pucaju, a radio svira uživo. Na početku biraš koliko pločica slažeš prije fugiranja: od jedne do cijelog poda (28).

1. 🪣 **Zamiješaj ljepilo.** Prvo voda, pa prah, pa mješalica.
2. 🔪 **Odreži rubnu pločicu.** Mjera, crta, jedan miran potez i krc.
3. 🧱 **Nanesi ljepilo gleterom.** Premalo i pločica je šuplja, previše i strši.
4. 🔨 **Spusti pločicu, utisni je i kucni čekićem.** Nježno. Ako nisi kucnuo nježno, pokupi krhotine.
5. 📏 **Provjeri libelom.** Ravno je stvar mišljenja. Libela nema mišljenje.
6. 📐 **Zategni nivelatore.** Povuku milimetar ili dva, a ostalo je na čekiću.
7. 🔁 **Zovi investitora, pa na sljedeću.** Red po red, do praga.
8. 🧽 **Zafugiraj, operi i predaj posao.** Pet zvjezdica ili reklamacija.

🆘 **Zapelo je?** Klikni „Pomoć” i odaberi samo ovu fazu ili cijelu pločicu. Majstor preuzima točno ondje gdje si stao, a ti gledaš i učiš. Za to su najviše četiri zvjezdice, jer i majstor ima svoju cijenu.

### Dvaput mjeri, jednom reži

<div align="center">
<img src="docs/rezanje.webp" alt="Animacija: ruka vuče kotačić ručnog rezača po pločici, a zatim je poluga slomi točno po crti" width="100%"><br>
<sub><b>Krc.</b> Zvuk koji plaća kredit.</sub>
</div>

Rubne pločice režeš sam, na pravom ručnom rezaču. Izmjeriš do zida, oduzmeš fugu, zarežeš kotačićem i slomiš preko hrpta. Juriš li, kotačić preskače. Zarežeš li pola crte, pukne kako ona hoće. Izmjeriš li krivo, ne stane, a majstor to zna i prije tebe.

### Marenda

<div align="center">
<img src="docs/pauza.webp" alt="Animacija pauze: keramičar zagrize sendvič s parizerom, pojede šnitu, popije KAJ, složi gemišt, zapali cigaretu, zapali krpu i ugasi je vodom" width="100%"><br>
<sub><b>Kratka pauza.</b> Ljepilo može čekati, parizer ne.</sub>
</div>

### Rekao sam nježno

<div align="center">
<img src="docs/razbijanje.webp" alt="Animacija: čekić udarac po udarac savije i razbije libelu, a zatim pukne i pločica" width="100%"><br>
<sub>Libela nije preživjela. Pločica isto.</sub>
</div>

### S gradilišta

<table>
  <tr>
    <td width="50%"><img src="docs/voda.jpg" alt="Voda se ulijeva u kantu"><br><sub>Prvo voda, pa prah. Nikad obrnuto.</sub></td>
    <td width="50%"><img src="docs/prah.jpg" alt="Prah za ljepilo pada s lopatice u kantu"><br><sub>Prah ide polako. Tko žuri, taj kiše.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/mijesanje.jpg" alt="Bušilica s mješalicom miješa ljepilo u kanti"><br><sub>Miješaj dok ne bude kao puding.</sub></td>
    <td width="50%"><img src="docs/gleter.jpg" alt="Nazubljeni gleter razvlači ljepilo po podu"><br><sub>Brazde u istom smjeru. Kao u crtankama.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/polaganje.jpg" alt="Ruka vakuumskim držačem spušta pločicu na ljepilo"><br><sub>Milimetar lijevo. Ne, drugi lijevo.</sub></td>
    <td width="50%"><img src="docs/nivelatori.jpg" alt="Ruka gura crveni klin nivelatora u klipsu između pločica"><br><sub>Pitali ste gdje su nivelatori. Evo ih.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/pritisak.jpg" alt="Ruka držačem utiskuje pločicu u svježe ljepilo"><br><sub>Prvo ruka, onda čekić. Pločica nije bubanj.</sub></td>
    <td width="50%"><img src="docs/puklo.jpg" alt="Pločica na rezaču pukla je vijugavo, mimo crte"><br><sub>Zarezao pola crte. Dobio Jadransku magistralu.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/libela.jpg" alt="Libela na pločici i gumeni čekić u ruci"><br><sub>Libela nije čekić. Čekić nije libela.</sub></td>
    <td width="50%"><img src="docs/krhotine.jpg" alt="Ruka skuplja komade razbijene pločice"><br><sub>Tko razbije, taj i kupi.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/fugiranje.jpg" alt="Ruka gumenom gladilicom utiskuje fugu"><br><sub>Fuga je važnija od priče.</sub></td>
    <td width="50%"><img src="docs/cijedenje.jpg" alt="Dvije ruke cijede spužvu iznad kante"><br><sub>Iscijedi je k’o investitor majstora.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/gablec.jpg" alt="Zagrizen sendvič s parizerom u ruci, a investitor piše: Radiš li ili jedeš?"><br><sub>Investitor uvijek piše u pravo vrijeme.</sub></td>
    <td width="50%"><img src="docs/gemist.jpg" alt="Mineralna voda ulijeva se u čašu s bijelim vinom, pokraj su KAJ i cigarete"><br><sub>Pola-pola. Jedina mjera koju svi znaju napamet.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/vatra.jpg" alt="Krpa gori pokraj sendviča, a vrč s vodom stiže"><br><sub>Čik na suhu krpu. Što bi moglo poći po zlu?</sub></td>
    <td width="50%"><img src="docs/prozor.jpg" alt="Pogled kroz prozor na dvorište s maslinom, kuću i kockasti dres s brojem 10 na štriku"><br><sub>Susjed suši rublje i broji ti pauze.</sub></td>
  </tr>
</table>

<div align="center">
<img src="docs/grafit.jpg" alt="Grafit Developers Hrvatska Relaxed na zidu kupaonice" width="100%"><br>
<sub>Umjetnost je ostala od prethodne ekipe.</sub>
</div>

📻 **Nema gradilišta bez radija.** Svira pravi radio uživo, a postaju i glasnoću biraš sam. Ako ti se pjesma ne sviđa, tu je i čekić.

🔪 **Rubne pločice režeš sam.** Izmjeri do zida, oduzmi fugu, zareži kotačićem u jednom potezu i slomi preko hrpta. Dvaput mjeri, jednom reži, a majstor i dalje ima mišljenje.

📐 **Radi se kao danas: križići i nivelatori.** Križići čuvaju širinu fuge, a klipse i klinovi visinu. Zategneš ih dok je ljepilo svježe, a kad se stvrdne, odbiješ ih čekićem uzduž fuge.

🥂 **Gemišt slažeš sam.** Vrč bijelog vina, boca Radenske i čaša čekaju na hrpi pločica. Natoči, dolij, popij. Sve možeš premjestiti kamo želiš, i na gotove pločice, ali čekić ne pita čija je čaša.

<div align="center">
<img src="docs/hrpa.jpg" alt="Na hrpi pločica: vrč bijelog vina, boca KAJ-a, Radenska, čaša, šnite parizera, cigarete, krpa i sendvič" width="100%"><br>
<sub>Hrpa pločica je i stol, i šank, i krčma.</sub>
</div>

🥪 **Gablec je svetinja.** Pol kruha s parizerom (ili podrigušom, tko voli), par šnita parizera na pločicama i boca KAJ-a. Čep se skida upaljačem, a podriguša se javi i kad se vratiš na posao. Tko pretjera s KAJ-em i gemištom, neko vrijeme gleda dvije libele.

🧺 **Međimurska krpa briše sve.** Mast od parizera, ljepilo i dokaze. Operi je u kanti i iscijedi, a čik drži podalje od nje dok je suha.

🥚 **Ima i easter eggova.** Tko čita kod, neka ne spoila.

## Ljestvica, natjecanje i gledanje uživo

- **Majstor tjedna:** svaki tjedan svi dobiju isti zadatak. Pobjednik cijeli idući tjedan nosi zlatni gleter.
- **Igraš kao gost ili s keramičarskim identitetom:** javni ID dijeliš s prijateljima, a privatni čuvaš za sebe. Nema e-maila ni lozinke.
- **Gledanje uživo:** pustiš da te gledaju svi, samo ljudi s linkom ili nitko. Uključiš i isključiš ga usred igre, i kao gost. Gledatelji čuju istu radio stanicu i mogu ti poslati poruku na mobitel u igri.
- **Tko sad igra:** na početnoj stranici piše koliko ljudi igra i koga možeš gledati.
- **Izazov prijatelju:** pošalješ link sa svojim rezultatom, a on neka proba bolje.

Za to služi mali server u mapi [`server/`](server/README.md). Igra radi i bez njega.

## Dva lika

Posao je isti, ali pravila i rječnik nisu.

<img src="docs/likovi.jpg" alt="Izbor lika u igri: Majstor ili IT-jevac u prekvalifikaciji" width="100%">

| 👷 Majstor | 💻 IT-jevac u prekvalifikaciji |
| --- | --- |
| Zamiješaj ljepilo | Buildaj ljepilo |
| Uzmi pločicu | Uzmi pločicu iz backloga |
| Odreži pločicu | Refaktoriraj pločicu |
| Slomi pločicu | Razbij monolit |
| Libela | Pokreni testove |
| Digni pločicu | Rollback |
| Fugiraj | Deploy fuge |
| Zovi investitora | Code review |
| Pauza | Daily |
| Predaj posao | Zatvori ticket |

## Kontrole

<div align="center">
<img src="docs/racunalo.jpg" alt="Zaslon na računalu: brazde ljepila, red alata, klizači za zglob i kut gletera" width="100%"><br>
<sub>Klik na „Gleter” otvara zglob i kut. Još jedan klik i mir.</sub>
</div>

| Miš i tipkovnica | Što radi |
| --- | --- |
| Pomak miša | vodi ruku |
| Lijevi klik | radi alatom; drži i vuci |
| Drži klik i vuci na rezaču | kotačić zareže crtu; jedan miran potez od ruba do ruba |
| Drži klik s pločicom i povuci | vodi je na mjesto; puštanje je ne spušta |
| Kotačić, Q ili E s pločicom | okreće je |
| Dvoklik ili <kbd>Enter</kbd> | spušta pločicu; ako si blizu, križići je sami navedu |
| Kratak klik na libelu | pokupi je; duži je udarac čekićem |
| Klik na klin prije fugiranja | čekić ga odbije; povuci preko više njih |
| Kotačić iznad radija | glasnoća |
| Desna tipka | pogled oko sebe |
| Kotačić | okreće šaku s gleterom (i dok vučeš) ili pločicu; inače te naginje bliže |
| <kbd>Ctrl</kbd> + kotačić | nagni se bliže |
| <kbd>Shift</kbd> + kotačić | kut gletera ili sitan okret pločice |
| <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> ili strelice | hodanje na koljenima |
| <kbd>R</kbd> i <kbd>F</kbd> | digni se i spusti |
| <kbd>Q</kbd> i <kbd>E</kbd> | okret šake s gleterom ili okret pločice |

📱 **Na mobitelu:** jedan prst vodi alat i radi, kružić hoda, oko iznad njega okreće pogled, dodir na „Gleter” otvara kut i okrugli gumb kojim okrećeš šaku i dok vučeš, dva prsta gledaju ili okreću pločicu, gumb „Spusti pločicu” je spušta, a širenje prstiju te nagne bliže.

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
| `src/rezac.ts`, `src/clips.ts`, `src/suta.ts` | rezač, nivelatori i kanta za šutu |
| `src/bar.ts`, `src/gablec.ts`, `src/krpa.ts` | gemišt, KAJ, sendvič i krpa |
| `src/dvor.ts`, `src/rublje.ts` | dvorište iza prozora i rublje na štriku |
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

A realistic first-person tiling simulator that runs in the browser, on desktop and mobile. Choose how many tiles to lay, from one to the whole floor. Mix the adhesive, spread it, cut the edge pieces, lay each tile, tap it level (gently), then grout, wash and face the client. Stuck? “Help” finishes just the current step or the whole tile, exactly from where you stopped. Play as a seasoned pro or as a developer retraining as a tiler. The game is available in Croatian and English.

**New in 1.0.6:** while you tap, you see how much adhesive holds the tile, with a live picture of what is under it and a yellow circle showing where to hit; tapping works faster and the game says at once when there is too little adhesive; on desktop, holding the click drags the tile and the wheel turns it; a frame on the floor shows where the tile will land; trowel guide lines are stronger and now show on phones too; a clearer inspection report.

**New in 1.0.5:** a much calmer screen with one row of tools, one line of readings and a single “Help” button; phone calls from people you promised things to, with a choice of excuses; easier grouting and washing, with “Help” there too; a clearer panel of readings that explains itself when you tap it; a shorter guide; no more tile order at the start; the radio waits until you start playing.

**New in 1.0.4:** “Walk off the job” at the top right takes you back to the start screen with an excuse for the client; your work stays saved. Also new: finishing a tile step by step, a much more precise trowel with the mouse, “Looks fine to me, leave it”, and picking up all the shards with one click.

**New in 1.0.3:** a fix for the black screen on Pixel 10 phones, and the game now saves your work and recovers by itself if the graphics driver crashes.

**New in 1.0.2:** leaderboard, a weekly contest, challenge links, watching other players live with the same radio station, a list of who is playing now, a guest or key-based tiler identity with no e-mail, rules and privacy with a real choice, automatic updates, and Radio Stubica (thanks to [@mleskovic](https://github.com/mleskovic)).

**New in 1.0.1:** a real manual tile cutter (measure, score, snap, or watch it break off the line), the finish button, levelling clips and wedges, a lunch break with a parizer sandwich, KAJ beer and a wine spritzer (go easy, the room starts to move), a kitchen towel that wipes, washes and burns, a rubble bin, a trowel that pushes things around and can be washed, a bigger window onto a sunlit yard with an olive tree, and radio volume.

**[Play it here](https://beegoesmoo.co.uk/keramichar/)** and switch the language in the settings.

To run it locally you need Node.js 24 or newer: `npm install`, then `npm run dev`. Contributions are welcome, and issues and pull requests in English are fine. Contact: [habjan@gmail.com](mailto:habjan@gmail.com). Licensed under the [GNU GPL v3](LICENSE); third-party names and logos belong to their owners.

<div align="center">
<br>
<b>KERAMICHAR by HABJAN</b><br>
<sub>Kriva pločica nije bug, nego neravan pod.</sub>
</div>
