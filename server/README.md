# Server igre

Ljestvica, profili, tjedno natjecanje i gledanje uživo. Treba samo **Node.js 24**, bez ijednog npm paketa. Igra radi i bez njega, samo tada nema tih gumba.

```
node server/index.ts          # http://127.0.0.1:5310
npm run dev                   # igra na računalu sama prosljeđuje /api na taj port
node tools/test-server.ts     # sve provjere, s praznom bazom
```

| Postavka | Zadano | Što radi |
|---|---|---|
| `PORT` | 5310 | port, sluša samo na 127.0.0.1 |
| `DATA` | `server/data` | mapa s bazom `keramichar.db` i dnevnim kopijama (zadnjih 7) |
| `HOSTS`, `PER_HOST`, `VIEWERS` | 40, 30, 150 | najviše prijenosa, gledatelja po majstoru i gledatelja ukupno |
| `ORIGINS` | prazno | dodatne adrese stranice koje smiju otvoriti prijenos |

## Postavljanje na Linux

1. Mapa `server/` ide u `/home/keramichar/server`, a Node.js u `/home/keramichar/node`.
2. Kao root: `bash /home/keramichar/server/postavi.sh`. Skripta uključi automatsko pokretanje ([keramichar.service](keramichar.service)) i doda [nginx.conf](nginx.conf) u stranicu.

Baza ne smije biti u mapi stranice, jer bi je nginx poslao svakome.

## Održavanje

```
node server/admin.ts stanje              # koliko je majstora i poslova
node server/admin.ts igre 30             # dokle igre stižu u zadnjih 30 dana
node server/admin.ts prijave             # prijavljena imena
node server/admin.ts nadji Štef
node server/admin.ts ime KM-7F3K-9Q2D Novo Ime
node server/admin.ts zabrani KM-7F3K-9Q2D
```

Riječi koje ne smiju u imena i poruke su u `zabranjeno.txt`; nakon promjene ponovno pokreni server.

## Kako radi identitet

Privatni ID je ključ Ed25519 koji nastaje u pregledniku i nikad ga ne napušta. Javni ID je skraćeni sažetak javnog ključa. Svaki upis nosi potpis, vrijeme i sažetak sadržaja, a server provjeri potpis. Nema e-maila, lozinki ni kolačića.

## Što se sprema

Ime, javni ID, javni ključ i predani poslovi. Uz pristanak igrača i dnevni zbroj koliko je igara stiglo do kojeg koraka (tablica `steps`), bez imena, ID-a i adrese. Uz prijavu imena sprema se samo otisak IP adrese (HMAC s tajnom iz `otisak.key`), najdulje 90 dana. IP adrese inače piše nginx u svoj dnevnik. Slika uživo i poruke se ne spremaju. Ako ovo promijeniš, promijeni i `src/i18n/rules.hr.ts` i `rules.en.ts`.

Bodove računa server iz izmjerenih vrijednosti i odbija nemoguće poslove. Igra se ipak vrti u pregledniku, pa uporan varalica može poslati izmišljene mjere: ljestvica je za hvalisanje, ne za novčane nagrade.
