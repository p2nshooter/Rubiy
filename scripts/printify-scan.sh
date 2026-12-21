#!/usr/bin/env bash
# Live Printify catalog scan: every canvas blueprint, its materials text, providers and shipping to EU.
# Nothing is guessed: all numbers come straight from api.printify.com (cents, currency as returned).
set -uo pipefail
K=$(printf %s "${PF:-}" | tr -d '[:space:]')
[ -n "$K" ] && echo "::add-mask::$K"
API=https://api.printify.com/v1
get() { curl -sS --retry 3 --retry-delay 2 -H "Authorization: Bearer $K" -H "User-Agent: AxtoDigitalGlobal" "$API$1"; }
mkdir -p scan
get /catalog/blueprints.json > scan/blueprints.json
echo "blueprints in catalog: $(jq 'length' scan/blueprints.json)"
echo; echo "##### CANVAS BLUEPRINTS"
jq -r '.[] | select((.title + " " + (.description // "")) | test("canvas"; "i")) | "\(.id)\t\(.title)\t\(.brand)"' scan/blueprints.json | tee scan/canvas-list.tsv
EUC="DE FR IT ES NL PL SE AT BE IE DK CZ PT LU CH GB"
JQ_PROF='def prof($c): ([.profiles[]? | select(.countries | index($c))]) as $x | if ($x|length) > 0 then $x else [.profiles[]? | select(.countries | index("REST_OF_THE_WORLD"))] end;'
while IFS=$'\t' read -r BP TITLE BRAND; do
  [ -z "$BP" ] && continue
  echo; echo "################ BLUEPRINT $BP | $TITLE | $BRAND"
  get "/catalog/blueprints/$BP.json" > scan/bp$BP.json
  echo "--- materials text (Printify, tags stripped):"
  jq -r '.description // ""' scan/bp$BP.json | sed -e 's/<br *\/\?>/\n/g' -e 's/<\/div>/\n/g' -e 's/<\/p>/\n/g' -e 's/<[^>]*>//g' | sed '/^[[:space:]]*$/d'
  get "/catalog/blueprints/$BP/print_providers.json" > scan/pl$BP.json
  for PID in $(jq -r '.[]?.id' scan/pl$BP.json); do
    get "/catalog/print_providers/$PID.json" > scan/pp$PID.json
    get "/catalog/blueprints/$BP/print_providers/$PID/variants.json" > scan/v$BP-$PID.json
    get "/catalog/blueprints/$BP/print_providers/$PID/shipping.json" > scan/s$BP-$PID.json
    LOC=$(jq -r '"\(.title) (\(.location.city // "?"), \(.location.country // "?"))"' scan/pp$PID.json)
    NV=$(jq '.variants | length' scan/v$BP-$PID.json 2>/dev/null || echo 0)
    SIZES=$(jq -r '[.variants[]?.title] | .[0:3] | join(" | ")' scan/v$BP-$PID.json 2>/dev/null)
    echo "== provider $PID: $LOC | variants: $NV | e.g. $SIZES"
    LINE="   first-item shipping (cents, min..max per country):"
    for C in $EUC; do
      R=$(jq -r --arg c "$C" "$JQ_PROF"' prof($c) | [.[].first_item.cost] | if length == 0 then "-" else "\(min)..\(max)" end' scan/s$BP-$PID.json 2>/dev/null)
      LINE="$LINE $C=$R"
    done
    echo "$LINE"
    echo "   currency: $(jq -c '[.profiles[]?.first_item.currency] | unique' scan/s$BP-$PID.json) | handling: $(jq -c '.handling_time' scan/s$BP-$PID.json)"
    FREE=$(jq -r --arg eu "$EUC" '[.profiles[]? | select(.first_item.cost == 0) | .countries[]] | unique | join(",")' scan/s$BP-$PID.json 2>/dev/null)
    [ -n "$FREE" ] && echo "   >>> FREE FIRST-ITEM SHIPPING profiles for: $FREE"
  done
done < scan/canvas-list.tsv
echo; echo "##### SUMMARY: cheapest first-item shipping to DE per blueprint (any provider, any variant)"
for F in scan/s*-*.json; do
  N=$(basename "$F" .json); N=${N#s}; BP=${N%%-*}; PID=${N##*-}
  M=$(jq -r "$JQ_PROF"' prof("DE") | [.[].first_item.cost] | if length == 0 then empty else min end' "$F" 2>/dev/null)
  [ -n "$M" ] && echo "$M	bp=$BP	provider=$PID"
done | sort -n | head -25
