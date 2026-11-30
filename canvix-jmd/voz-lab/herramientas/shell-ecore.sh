#!/bin/sh
# Lanza chrome-headless-shell con prioridad de fondo de macOS (PRIO_DARWIN_BG): solo núcleos de eficiencia.
exec /usr/sbin/taskpolicy -b /Users/david.roncal/.cache/hyperframes/chrome/chrome-headless-shell/mac_arm-158.0.8127.88/chrome-headless-shell-mac-arm64/chrome-headless-shell "$@"
