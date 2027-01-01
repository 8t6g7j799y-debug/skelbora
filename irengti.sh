#!/bin/bash
# SKELBORA įrengimas naujame „Ubuntu“ serveryje viena komanda:
#   curl -fsSL https://raw.githubusercontent.com/8t6g7j799y-debug/skelbora/main/irengti.sh -o irengti.sh && sudo bash irengti.sh
# Įdiegia „Docker“, užkardą ir automatinius saugumo atnaujinimus, paklausia kelių dalykų ir paleidžia svetainę su HTTPS.
# Paleisti galima kelis kartus: įrašyti atsakymai ir duomenys lieka. Pradėti nustatymus iš naujo: sudo bash irengti.sh --nustatymai
# Be klausimų (NEKLAUSTI=1) atsakymai imami iš aplinkos: DOMAIN, ADMIN_EMAIL, OPERATOR, SMTP_URL arba BREVO_LOGIN ir BREVO_KEY.
set -euo pipefail
KUR=${KUR:-/srv/skelbora}
SALTINIS=${SALTINIS:-https://github.com/8t6g7j799y-debug/skelbora}
TYLIAI=${NEKLAUSTI:-}
zingsnis() { printf '\n\033[1m%s\033[0m\n' "$*"; }
klaida() { printf '\nKLAIDA: %s\n' "$*" >&2; exit 1; }
# Klausimas TEKSTAS NUMATYTA → atsakymas kintamajame A. Skaitoma iš terminalo, kad veiktų ir paleidus per „curl | bash“.
klausk() {
  A=''
  if [ -n "$TYLIAI" ]; then A=${2:-}; return; fi
  printf '%s%s: ' "$1" "${2:+ [$2]}" >/dev/tty; IFS= read -r A </dev/tty || true
  A=$(printf '%s' "${A:-${2:-}}" | tr -d '\r' | sed 's/^[[:space:]]*//; s/[[:space:]]*$//')
}
slaptai() {
  A=''; [ -z "$TYLIAI" ] || return 0
  printf '%s: ' "$1" >/dev/tty; IFS= read -rs A </dev/tty || true; printf '\n' >/dev/tty
  A=$(printf '%s' "$A" | tr -d '\r[:space:]')
}
taip() { [ -n "$TYLIAI" ] && return 0; klausk "$1 (taip/ne)" taip; case $A in [Tt]*) return 0 ;; *) return 1 ;; esac; }
hex() { od -An -N"$1" -tx1 /dev/urandom | tr -d ' \n'; }
# Ženklai, kurie adrese turi ypatingą reikšmę, pakeičiami %XX.
koduok() {
  local LC_ALL=C s=$1 i c; for ((i = 0; i < ${#s}; i++)); do c=${s:i:1}
    case $c in [a-zA-Z0-9._-]) printf '%s' "$c" ;; *) printf '%%%02X' "'$c" ;; esac; done
}
pastas_geras() { [[ $1 =~ ^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$ ]]; }

[ "$(id -u)" = 0 ] || klaida 'Paleiskite su „sudo“: sudo bash irengti.sh'
[ "$(uname -s)" = Linux ] || klaida 'Reikia „Linux“ serverio, geriausia „Ubuntu 24.04“.'
[ -n "$TYLIAI" ] || [ -e /dev/tty ] || klaida 'Nėra terminalo klausimams. Paleiskite komandą prisijungę prie serverio.'

zingsnis '1 iš 6. Serverio paruošimas (kelios minutės)'
if [ -z "${BE_DIEGIMO:-}" ]; then
  export DEBIAN_FRONTEND=noninteractive NEEDRESTART_SUSPEND=1
  command -v apt-get >/dev/null || klaida 'Palaikomi „Ubuntu“ ir „Debian“ serveriai.'
  apt-get update -qq
  apt-get install -y -qq git curl ca-certificates openssl ufw unattended-upgrades >/dev/null
  if ! docker compose version >/dev/null 2>&1; then
    apt-get install -y -qq docker.io docker-compose-v2 docker-buildx >/dev/null 2>&1 || { curl -fsSL https://get.docker.com -o /tmp/docker.sh; sh /tmp/docker.sh >/dev/null; }
  fi
  systemctl enable --now docker >/dev/null 2>&1 || true
  docker compose version >/dev/null 2>&1 || klaida '„Docker“ įdiegti nepavyko. Perkraukite serverį (sudo reboot) ir paleiskite šią komandą dar kartą.'
  printf 'APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\n' > /etc/apt/apt.conf.d/20auto-upgrades
  # Mažame serveryje surenkant programą gali pritrūkti atminties.
  if [ "$(awk '/MemTotal/ {print int($2/1024)}' /proc/meminfo)" -lt 3500 ] && [ -z "$(swapon --noheadings 2>/dev/null)" ] && [ ! -e /swapfile ]; then
    { fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile && echo '/swapfile none swap sw 0 0' >> /etc/fstab; } || rm -f /swapfile
  fi
  # Užkarda: paliekamas dabartinis prisijungimo prievadas, kad neužsirakintumėte lauke.
  SSHP=$(printf '%s' "${SSH_CONNECTION:-}" | awk '{print $4}'); [ -n "$SSHP" ] || SSHP=$(sshd -T 2>/dev/null | awk '/^port /{print $2; exit}' || true)
  for p in 22 "${SSHP:-22}" 80 443; do ufw allow "$p/tcp" >/dev/null; done
  ufw --force enable >/dev/null
fi
echo 'Serveris paruoštas.'

zingsnis '2 iš 6. Programos atsisiuntimas'
if [ -d "$KUR/.git" ]; then echo "Programa jau yra aplanke $KUR."
else git clone -q "$SALTINIS" "$KUR"; echo "Įrašyta į $KUR."; fi
cd "$KUR/deploy"
NAUJAS=; [ -e .env ] || NAUJAS=1
# Slaptažodis ir raktas sukuriami kartą. Juos pakeitus, neatsidarytų jau esanti duomenų bazė.
gauk() { [ -e .env ] && sed -n "s/^$1=//p" .env | head -1 | sed 's/^"//; s/"$//' || true; }
rasyk() {
  local t; t=$(mktemp); { grep -v "^$1=" .env || true; printf '%s=%s\n' "$1" "$2"; } > "$t"
  cat "$t" > .env; rm -f "$t"
}

if [ -n "$NAUJAS" ] || [ "${1:-}" = --nustatymai ] || [ -z "$(gauk SMTP_URL)" ]; then
  zingsnis '3 iš 6. Nustatymai'
  if [ -n "$NAUJAS" ]; then
    (umask 077; sed 's/^SMTP_URL=.*/SMTP_URL=/; s/^DOMAIN=.*/DOMAIN=/; s/^MAIL_FROM=.*/MAIL_FROM=/' .env.example > .env)
    rasyk DB_PASSWORD "$(hex 24)"; rasyk SECRET_KEY "$(hex 32)"
  fi
  chmod 600 .env
  while :; do
    klausk 'Jūsų domenas, pvz., skelbora.lt' "${DOMAIN:-$(gauk DOMAIN)}"
    D=$(printf '%s' "$A" | tr 'A-Z' 'a-z' | sed 's#^https\{0,1\}://##; s#/.*$##; s#^www\.##')
    [ "$D" = localhost ] && [ -n "$TYLIAI" ] && break
    [[ $D =~ ^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$ ]] && break
    [ -z "$TYLIAI" ] || klaida 'Neteisingas DOMAIN.'; echo 'Įrašykite tik domeną, be „https://“.'
  done
  while :; do
    klausk 'Jūsų el. paštas. Šia paskyra valdysite svetainę' "${ADMIN_EMAIL:-$(gauk ADMIN_EMAIL)}"; E=$A
    pastas_geras "$E" && break; [ -z "$TYLIAI" ] || klaida 'Neteisingas ADMIN_EMAIL.'; echo 'Patikrinkite el. pašto adresą.'
  done
  klausk 'Kas valdo svetainę: įmonės pavadinimas arba vardas ir pavardė (matys visi lankytojai)' "${OPERATOR:-$(gauk COMPANY_NAME)}"
  O=$(printf '%s' "$A" | tr -d '"\\$`')
  klausk 'Pagalbos el. paštas, matomas lankytojams' "${SUPPORT_EMAIL:-$(gauk SUPPORT_EMAIL)}"; S=${A:-$E}
  pastas_geras "$S" || klaida 'Neteisingas pagalbos el. paštas.'
  while :; do
    U=${SMTP_URL:-}
    if [ -z "$U" ]; then
      [ -n "$TYLIAI" ] || printf '\nLaiškams siųsti reikia „Brevo“ paskyros (nemokama). Duomenis rasite: „Brevo“ → Settings → SMTP & API.\n' >/dev/tty
      klausk '„Brevo“ laukas „Login“' "${BREVO_LOGIN:-}"; L=$A
      slaptai '„Brevo“ SMTP raktas (rašomas nematomai)'; R=${A:-${BREVO_KEY:-}}
      if [ -z "$L" ] || [ -z "$R" ]; then [ -z "$TYLIAI" ] || klaida 'Trūksta SMTP_URL arba BREVO_LOGIN ir BREVO_KEY.'; echo 'Reikia abiejų laukų.'; continue; fi
      U="smtp://$(koduok "$L"):$(koduok "$R")@smtp-relay.brevo.com:587"
    fi
    break
  done
  rasyk DOMAIN "$D"; rasyk ADMIN_EMAIL "$E"; rasyk COMPANY_NAME "\"$O\""; rasyk SUPPORT_EMAIL "$S"
  rasyk SMTP_URL "$U"; rasyk MAIL_FROM "\"SKELBORA <pranesimai@$D>\""
  for k in HTTP_PORT HTTPS_PORT; do [ -z "${!k:-}" ] || rasyk "$k" "${!k}"; done
  echo 'Nustatymai įrašyti.'
else
  zingsnis '3 iš 6. Nustatymai jau įrašyti'; echo 'Pakeisti: sudo bash irengti.sh --nustatymai'
fi
D=$(gauk DOMAIN); E=$(gauk ADMIN_EMAIL)

zingsnis '4 iš 6. Domeno patikra'
if [ "$D" != localhost ]; then
  MANO=$(hostname -I 2>/dev/null | tr ' ' '\n' | grep -E '^[0-9.]+$' | grep -vE '^(10|127|172\.(1[6-9]|2[0-9]|3[01])|192\.168)\.' | head -1 || true)
  [ -n "$MANO" ] || MANO=$(curl -4fsS --max-time 8 https://api.ipify.org || true)
  while :; do
    RODO=$(getent ahostsv4 "$D" | awk '{print $1}' | sort -u | tr '\n' ' ' || true)
    case " $RODO" in *" $MANO "*) echo "Domenas $D rodo į šį serverį."; break ;; esac
    echo "Domenas $D dar nerodo į šį serverį. Dabar: ${RODO:-niekur}."
    echo "Domeno valdymo puslapyje (DNS) sukurkite A įrašą: vardas @, reikšmė ${MANO:-serverio IP adresas}."
    echo 'Pakeitimas įsigalioja per kelias minutes, kartais per kelias valandas.'
    if [ -n "$TYLIAI" ]; then break; fi
    klausk 'Paspauskite „Enter“, kai sutvarkysite, arba parašykite „toliau“'
    [ "$A" != toliau ] || break
  done
else echo 'Bandomasis adresas, domenas netikrinamas.'; fi

zingsnis '5 iš 6. Svetainės paleidimas (pirmą kartą 3–10 minučių)'
docker compose up -d --build --quiet-pull 2>/tmp/skelbora-diegimas.log || { tail -25 /tmp/skelbora-diegimas.log >&2; klaida 'Nepavyko paleisti. Visas žurnalas: /tmp/skelbora-diegimas.log'; }
i=0; until docker compose exec -T app wget -qO- http://127.0.0.1:4000/api/health/ready >/dev/null 2>&1; do
  i=$((i + 1)); [ $i -lt 60 ] || { docker compose logs --tail 25 app >&2; klaida 'Svetainė nepasileido. Priežastis parašyta aukščiau.'; }; sleep 2
done
echo 'Svetainė veikia serveryje.'
if docker compose exec -T app node scripts/test-mail.js "$E"; then :; else
  PASTAS=blogai
fi

zingsnis '6 iš 6. Saugus ryšys'
if [ "$D" != localhost ]; then
  i=0; until curl -fsS --max-time 10 "https://$D/api/health/live" >/dev/null 2>&1; do i=$((i + 1)); [ $i -lt 30 ] || break; sleep 4; done
  if [ $i -lt 30 ]; then echo "https://$D atsidaro."
  else echo "https://$D dar neatsidaro. Jei domenas ką tik nukreiptas, palaukite: sertifikatas bus gautas pats. Priežastis: cd $KUR/deploy && sudo docker compose logs caddy"; fi
fi
if [ -n "${PASTAS:-}" ]; then
  cat <<EOF

================================================================
DAR NEBAIGTA. Svetainė paleista, bet laiškų siųsti negali, todėl niekas negalėtų užsiregistruoti.
Patikrinkite „Brevo“ duomenis ir paleiskite: sudo bash irengti.sh --nustatymai
Kiti atsakymai jau įrašyti, užteks spausti „Enter“.
================================================================
EOF
  exit 3
fi
cat <<EOF

================================================================
SKELBORA įrengta: https://$D

Ką daryti dabar:
1. Atsidarykite https://$D ir užsiregistruokite su adresu $E.
2. Paspauskite nuorodą laiške. Ši paskyra taps administratoriaus.
3. Paskyroje įjunkite dviejų žingsnių prisijungimą: be jo administravimas neatsidaro.
4. Nusikopijuokite į saugią vietą, ne į šį serverį, failą $KUR/deploy/.env
   (sudo cat $KUR/deploy/.env). Be jo nepavyktų atkurti dalies duomenų.

Svetainė veikia be mokėjimų ir siuntų: pirkėjas su pardavėju susitaria patys.
Atnaujinti vėliau: cd $KUR && sudo sh scripts/update.sh
================================================================
EOF
