#!/usr/bin/env bash
set -euo pipefail

APP="pakadle-management"
APP_USER="pakadle"
APP_HOME="/srv/$APP"
DOMAIN="management.pakadle.fun"
SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

say() { printf '\033[1;32m==>\033[0m %s\n' "$*"; }

[ "$(id -u)" = 0 ] || { echo "run this as root"; exit 1; }
for needed in hooks/post-receive "$APP.service" "nginx-$APP.conf"; do
    [ -f "$SRC/$needed" ] || { echo "cannot find $needed beside this script; send the whole deploy/ directory"; exit 1; }
done
id "$APP_USER" >/dev/null 2>&1 || { echo "the $APP_USER user does not exist; this box is expected to run Pakadle already"; exit 1; }
systemctl is-active --quiet pakadle-registry || { echo "pakadle-registry is not running; this deploy shares it"; exit 1; }

say "directories under $APP_HOME"
install -d -o "$APP_USER" -g "$APP_USER" "$APP_HOME" "$APP_HOME/data" "$APP_HOME/deploy"

say "bare repository and deploy hook"
[ -d "$APP_HOME/repo.git" ] || sudo -u "$APP_USER" git init --bare --quiet --initial-branch=main "$APP_HOME/repo.git"
install -m 0755 -o "$APP_USER" -g "$APP_USER" "$SRC/hooks/post-receive" "$APP_HOME/repo.git/hooks/post-receive"

say "service unit"
install -m 0644 "$SRC/$APP.service" "/etc/systemd/system/$APP.service"
if [ ! -f "$APP_HOME/deploy/current.env" ]; then
    printf 'IMAGE=\nBUILD=none\n' > "$APP_HOME/deploy/current.env"
    chown "$APP_USER:$APP_USER" "$APP_HOME/deploy/current.env"
fi

if [ ! -f "$APP_HOME/deploy/secrets.env" ]; then
    TOKEN="$(openssl rand -hex 24)"
    ( umask 077; printf 'ADMIN_TOKEN=%s\n' "$TOKEN" > "$APP_HOME/deploy/secrets.env" )
    say "generated the owner access token (stored in $APP_HOME/deploy/secrets.env, shown only now):"
    printf '\n    %s\n\n' "$TOKEN"
fi

say "sudo rule: $APP_USER may restart $APP and nothing else new"
RULE="/etc/sudoers.d/$APP"
printf '%s ALL=(root) NOPASSWD: /usr/bin/systemctl restart %s, /bin/systemctl restart %s\n' "$APP_USER" "$APP" "$APP" > "$RULE.tmp"
visudo -cf "$RULE.tmp" >/dev/null
install -m 0440 "$RULE.tmp" "$RULE"
rm -f "$RULE.tmp"

say "nginx site for $DOMAIN"
if [ ! -f "/etc/nginx/conf.d/$APP.conf" ]; then
    install -m 0644 "$SRC/nginx-$APP.conf" "/etc/nginx/conf.d/$APP.conf"
fi
nginx -t
systemctl reload nginx

systemctl daemon-reload
systemctl enable "$APP" >/dev/null 2>&1

say "done. Remaining, in order:"
echo "    1. point $DOMAIN at this server (A record)"
echo "    2. certbot --nginx -d $DOMAIN"
echo "    3. on the workstation: git remote add production ssh://$APP_USER@<this host>$APP_HOME/repo.git"
echo "    4. on the workstation: ./deploy/ship.sh"
