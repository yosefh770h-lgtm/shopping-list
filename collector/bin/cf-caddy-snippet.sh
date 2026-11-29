#!/usr/bin/env bash
# 🛡️ הכנה להדלקת הענן הכתום של Cloudflare (מגן מהצפה מאלפי כתובות).
# מדפיס את מה שצריך להוסיף ידנית לבלוק ההגדרות הכללי שבראש /etc/caddy/Caddyfile,
# כדי ש-Caddy, ה-API ו-Supabase ימשיכו לראות את הכתובת האמיתית של כל גולש (ולא של Cloudflare).
# לא נוגע באף קובץ. הרשימות נלקחות מהאתר הרשמי של Cloudflare.
# שימוש: bash /opt/yamshopping/repo/collector/bin/cf-caddy-snippet.sh
set -euo pipefail
v4=$(curl -fsS --max-time 15 https://www.cloudflare.com/ips-v4)
v6=$(curl -fsS --max-time 15 https://www.cloudflare.com/ips-v6)
ranges=$(printf '%s\n%s\n' "$v4" "$v6" | grep -E '^[0-9a-fA-F:.]+/[0-9]+$' | tr '\n' ' ')
[ -n "$ranges" ] || { echo "לא הצלחתי לקרוא את הרשימות של Cloudflare" >&2; exit 1; }
cat <<EOF
# ---- להדביק בתוך הבלוק { ... } שבראש /etc/caddy/Caddyfile (אם אין בלוק כזה — ליצור אותו בשורה הראשונה) ----
	servers {
		trusted_proxies static $ranges
		client_ip_headers CF-Connecting-IP X-Forwarded-For
	}
# ---- סוף ----
# אחר כך: sudo caddy validate --config /etc/caddy/Caddyfile && sudo systemctl reload caddy
EOF
