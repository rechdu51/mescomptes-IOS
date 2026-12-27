#!/bin/sh
# Copie dans windows/web/ les fichiers de l'interface communs avec le site (site/) : une seule version à maintenir.
# web/index.html reste propre au logiciel Windows.
set -e
cd "$(dirname "$0")"
for f in app.js app.css calc.js deco.js releve.js icone.svg; do cp "../site/$f" "web/$f"; done
mkdir -p web/polices && cp ../site/polices/* web/polices/
echo "Interface copiée depuis site/"
