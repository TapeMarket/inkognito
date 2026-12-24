#!/bin/bash
# stack.sh start|stop : preview stack on loopback only (fork of Ink, relay, site). Stops only what it started.
cd "$(dirname "$0")/.."; export DATA_DIR=$PWD/data FORK_PORT=18650 PORT=8795 RELAY_PORT=8795 WEB_PORT=4395 RPC=http://127.0.0.1:18650
export RAILGUN_HELPERS="$PWD/.cache/railgun-contract/helpers"
case $1 in
 relay) kill $(cat run/relay.pid) 2>/dev/null; sleep 1; setsid node relay/server.cjs >logs/relay.log 2>&1 </dev/null & echo $! >run/relay.pid; for i in $(seq 40); do curl -s http://127.0.0.1:8795/healthz | grep -q '"coins":[1-9]' && break; sleep .5; done; cat logs/relay.log;;
 stop) for f in run/*.pid; do [ -f $f ] && kill $(cat $f) 2>/dev/null; rm -f $f; done;;
 build) npm run build:fork;;
 start) mkdir -p run logs; if [ -e data ]; then echo "Archive data/ before starting another fork"; exit 1; fi
  setsid anvil --chain-id 57073 --host 127.0.0.1 --port $FORK_PORT --fork-url ${INK_RPC:-https://rpc-gel.inkonchain.com} --block-time 1 --prune-history 200 --silent >logs/fork.log 2>&1 & echo $! >run/fork.pid
  for i in $(seq 60); do curl -s -o /dev/null -X POST -H 'content-type: application/json' --data '{"jsonrpc":"2.0","id":1,"method":"eth_chainId","params":[]}' $RPC && break; sleep .5; done
  node chain/deploy-fork.cjs || exit 1
  setsid node relay/server.cjs >logs/relay.log 2>&1 & echo $! >run/relay.pid
  setsid node node_modules/vite/bin/vite.js preview >logs/web.log 2>&1 & echo $! >run/web.pid
  for i in $(seq 40); do curl -s http://127.0.0.1:4395/api/healthz | grep -q '"coins":[1-9]' && break; sleep .5; done; curl -s http://127.0.0.1:4395/api/healthz; echo;;
esac
