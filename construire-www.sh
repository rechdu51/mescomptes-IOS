#!/bin/sh
# Prépare le dossier www/ (l'appli web embarquée dans l'appli iPhone).
# À lancer depuis le dépôt complet de MesComptes (il a besoin de ../mobile/construire.sh).
# Le dossier www/ est déjà fourni rempli dans le zip : ce script ne sert que pour le mettre à jour.
set -e
ICI=$(cd "$(dirname "$0")" && pwd)
bash "$ICI/../mobile/construire.sh"
rm -rf "$ICI/www"; mkdir -p "$ICI/www"
cp -r /tmp/mobile-out/MesComptes-telephone/. "$ICI/www/"
# Dans une appli installée : pas de service worker ni de manifeste de site web
rm -f "$ICI/www/sw.js" "$ICI/www/manifest.webmanifest" "$ICI/www/icone-192.png" "$ICI/www/icone-512.png"
sed -i '/rel="manifest"/d' "$ICI/www/index.html"
echo "www prêt : $(ls "$ICI/www" | wc -l) éléments"
