#!/usr/bin/env bash
# Refaz os atlas dos personagens. Uso: tools/sprites/gerar.sh [kind...]
cd "$(dirname "$0")/../.." || exit 1
B="${BLENDER:-/c/Program Files (x86)/Steam/steamapps/common/Blender/blender.exe}"
for kind in ${@:-chaser shooter bomber tank chaserElite shooterElite summoner miniboss boss swordsman mage}; do
  case $kind in swordsman) dir=espadachim ;; mage) dir=maga ;; *) dir=$kind ;; esac
  "$B" -b --factory-startup --disable-autoexec "art/blender/$dir/v3-animacao.blend" \
    --python-exit-code 1 --python tools/sprites/personagens.py -- "$kind" </dev/null 2>&1 | grep -E "^(OK|FALHOU)|Error"
done
