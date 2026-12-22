#!/bin/bash
set -u

listener() { lsof -nP -iTCP:"$1" -sTCP:LISTEN -t 2>/dev/null | head -1; }

pids_for() {
  for pid in $(lsof -nP -a -c ssh -iTCP -sTCP:LISTEN -t 2>/dev/null | sort -u); do
    command="$(ps -o command= -p "$pid") "
    case "$command" in ssh\ *" -L "*) ;; *) continue ;; esac
    [ $# -eq 0 ] && { echo "$pid"; continue; }
    for spec in "$@"; do
      case "$command" in *" $spec "*) echo "$pid"; break ;; esac
    done
  done
}

definition() { zsh -ic 'alias "$1" || functions "$1"' _ "$1" 2>/dev/null </dev/null; }
specs_in() { grep -oE -- '-L +[0-9]+:[^ ]+' | sed -E "s/^-L +//; s/'$//"; }

case "${1:-}" in
  status)
    stat -f 'zshrc %m' "$HOME/.zshrc"
    for pid in $(pids_for); do ps -o etime=,command= -p "$pid"; done
    exit 0 ;;
  list)
    names="$(sed -nE 's/^[[:space:]]*alias +([A-Za-z0-9._-]+)=.*/\1/p; s/^[[:space:]]*(function +)?([A-Za-z0-9._-]+) *\(\).*/\2/p' "$HOME/.zshrc")"
    zsh -ic 'for n in "$@"; do print -r -- "@@ $n"; alias "$n" || functions "$n"; done' _ $names 2>/dev/null </dev/null |
      awk '
        /^@@ /{ if (name && specs) print name "\t" specs; name=$2; specs=""; next }
        /ssh|-L/{ line=$0; while (match(line, /-L +[0-9]+:[^ ]+/)) { s=substr(line,RSTART,RLENGTH); sub(/^-L +/,"",s); specs=specs (specs?" ":"") s; line=substr(line,RSTART+RLENGTH) } }
        END{ if (name && specs) print name "\t" specs }'
    exit 0 ;;
  close)
    if [ -n "${2:-}" ]; then
      specs="$(definition "$2" | specs_in)"
      if [ -z "$specs" ]; then echo "$2 was not found in ~/.zshrc."; exit 1; fi
      pids="$(pids_for $specs)"
    else
      pids="$(pids_for)"
    fi
    [ -n "$pids" ] && kill $pids
    exit 0 ;;
esac

name="${1:?usage: tunnel.sh <shortcut> | list | status | close [shortcut]}"
case "$name" in *[!A-Za-z0-9._-]*) echo "Bad name: $name"; exit 2 ;; esac
specs="$(definition "$name" | specs_in)"
if [ -z "$specs" ]; then echo "$name was not found in ~/.zshrc."; exit 1; fi

open=0; total=0; busy=""
for spec in $specs; do
  total=$((total + 1)); port="${spec%%:*}"; pid="$(listener "$port")"
  [ -n "$pid" ] || continue
  case " $(ps -o command= -p "$pid") " in
    *" $spec "*) open=$((open + 1)) ;;
    *) busy="$busy $port ($(ps -o comm= -p "$pid" | sed 's#.*/##'))" ;;
  esac
done
if [ -n "$busy" ]; then echo "Port already in use:$busy. Close that first."; exit 1; fi
if [ "$open" = "$total" ]; then echo "$name is already open."; exit 0; fi
if [ "$open" -gt 0 ]; then echo "$name is partly open. Close all tunnels, then try again."; exit 1; fi

log="$(mktemp -t tunnel)"
zsh -ic 'ssh() { command ssh -o BatchMode=yes -o ConnectTimeout=15 -o ExitOnForwardFailure=yes "$@" }; eval "$1"' _ "$name" >"$log" 2>&1 </dev/null

missing=""
for spec in $specs; do [ -n "$(listener "${spec%%:*}")" ] || missing="$missing ${spec%%:*}"; done
if [ -n "$missing" ]; then
  echo "$name did not open port(s):$missing"
  grep -aiE 'ssh|denied|refused|timed out|resolve|forward|host key' "$log" | tail -5
  rm -f "$log"; exit 1
fi
rm -f "$log"
echo "$name is open:"
for spec in $specs; do echo "  localhost:${spec%%:*} -> ${spec#*:}"; done
