#!/bin/bash
# Pokreće se jednom, kao root: automatsko pokretanje servera i dodatak u nginx. Ako nginx nešto zamjeri, vraća stare postavke.
set -euo pipefail
SITE=${1:-/etc/nginx/sites-available/beegoesmoo.com}; HERE=/home/keramichar/server; KOPIJA=/root/keramichar-nginx-$(date +%Y%m%d-%H%M%S).conf
[ "$(id -u)" = 0 ] || { echo "Pokreni kao root."; exit 1; }
[ -x /home/keramichar/node/bin/node ] || { echo "Nema Node.js u /home/keramichar/node."; exit 1; }
[ -f "$SITE" ] || { echo "Nema datoteke $SITE."; exit 1; }
install -d -o keramichar -g keramichar -m 750 /home/keramichar/data
install -m 644 "$HERE/keramichar.service" /etc/systemd/system/keramichar.service
systemctl daemon-reload; systemctl enable keramichar; systemctl restart keramichar
for i in 1 2 3 4 5 6 7 8 9 10; do sleep 1; curl -fs http://127.0.0.1:5310/hello >/dev/null && break; [ "$i" = 10 ] && { echo "Server se nije javio:"; journalctl -u keramichar -n 20 --no-pager; exit 1; }; done
echo "Server radi."
install -m 644 "$HERE/nginx.conf" /etc/nginx/snippets/keramichar-api.conf
if ! grep -q 'snippets/keramichar-api.conf' "$SITE"; then
  cp -p "$SITE" "$KOPIJA"; echo "Kopija nginx postavki: $KOPIJA"
  # ide točno ispred bloka igre, dakle u isti server { }
  sed -i '0,/^[[:space:]]*location ^~ \/keramichar\/ {/s//    include snippets\/keramichar-api.conf;\n\n&/' "$SITE"
  if ! grep -q 'snippets/keramichar-api.conf' "$SITE" || ! nginx -t; then cp -p "$KOPIJA" "$SITE"; echo "nginx dodatak nije prošao, vraćene su stare postavke."; exit 1; fi
else nginx -t; fi
systemctl reload nginx
echo GOTOVO
