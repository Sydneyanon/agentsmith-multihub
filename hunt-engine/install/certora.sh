#!/usr/bin/env bash
# Local, free build of the open-source Certora Prover (GPL-3.0). No cloud key used.
set -euo pipefail
OPT=/home/box/hunt-engine/opt
cd "$OPT"
if [ ! -x "$OPT/jdk/bin/java" ]; then
  curl -sL -o jdk.tgz "https://api.adoptium.net/v3/binary/latest/21/ga/linux/x64/jdk/hotspot/normal/eclipse"
  mkdir -p jdk && tar xzf jdk.tgz -C jdk --strip-components=1 && rm jdk.tgz
fi
export JAVA_HOME="$OPT/jdk"; export PATH="$JAVA_HOME/bin:$PATH"
java -version
if [ ! -x "$OPT/solvers/cvc5" ]; then
  mkdir -p solvers
  url=$(curl -s https://api.github.com/repos/cvc5/cvc5/releases/latest | python3 -c "import sys,json;print([a['browser_download_url'] for a in json.load(sys.stdin)['assets'] if 'Linux-x86_64-static' in a['name'] and a['name'].endswith('.zip')][0])")
  curl -sL -o cvc5.zip "$url" && python3 -c "import zipfile;zipfile.ZipFile('cvc5.zip').extractall('cvc5x')" && cp "$(find cvc5x -name cvc5 -type f | head -1)" solvers/cvc5 && chmod +x solvers/cvc5 && rm -rf cvc5.zip cvc5x
fi
ln -sf /home/box/.local/share/uv/tools/halmos/bin/z3 solvers/z3
export PATH="$OPT/solvers:$PATH"
[ -d CertoraProver ] || git clone -q --depth 1 --recurse-submodules --shallow-submodules https://github.com/Certora/CertoraProver.git
export CERTORA="$OPT/certora-out"; mkdir -p "$CERTORA"; export PATH="$CERTORA:$PATH"
cd CertoraProver
python3 -m venv .venv && . .venv/bin/activate && pip -q install -r scripts/certora_cli_requirements.txt
./gradlew assemble --no-daemon -q
ls "$CERTORA"
echo CERTORA_BUILD_OK
