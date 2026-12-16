#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

# Set to an empty string to skip the public Caddy smoke check, for example on
# an isolated staging host. Production should keep the HTTPS default.
PUBLIC_SMOKE_BASE_URL="${PUBLIC_SMOKE_BASE_URL-https://lutaai.com}"
PUBLIC_SMOKE_BASE_URL="${PUBLIC_SMOKE_BASE_URL%/}"
LUTA_API_BASE_URL="${LUTA_API_BASE_URL-https://api.lutaai.com}"
LUTA_API_BASE_URL="${LUTA_API_BASE_URL%/}"
CORS_SMOKE_ORIGIN="${CORS_SMOKE_ORIGIN-${PUBLIC_SMOKE_BASE_URL:-https://lutaai.com}}"
ADMIN_CORS_SMOKE_ORIGIN="${ADMIN_CORS_SMOKE_ORIGIN:-https://admin.lutaai.com}"
CADDY_NETWORK_NAME="${CADDY_NETWORK_NAME:-caddy_default}"
smart_link_surface_state_file=".smart-link-homepage-surface.local"
meta_pixel_state_file=".meta-pixel.local"

# Ignore ambient shell settings. Scheduled builds pin this optional file.
path_setting=".posthog-download-path.local"
VITE_POSTHOG_DOWNLOAD_PATH=false
if [[ -e "$path_setting" || -L "$path_setting" ]]; then
  if [[ ! -f "$path_setting" || -L "$path_setting" ]]; then
    echo "[error] Invalid download path setting file" >&2
    exit 1
  fi
  if cmp -s "$path_setting" <(printf 'true\n') || cmp -s "$path_setting" <(printf true); then
    VITE_POSTHOG_DOWNLOAD_PATH=true
  elif ! cmp -s "$path_setting" <(printf 'false\n') && ! cmp -s "$path_setting" <(printf false); then
    echo "[error] Expected true or false in $path_setting" >&2
    exit 1
  fi
fi
export VITE_POSTHOG_DOWNLOAD_PATH

if [[ -z "${VITE_SMART_LINK_HOMEPAGE_SURFACE+x}" \
  && -f "$smart_link_surface_state_file" ]]; then
  VITE_SMART_LINK_HOMEPAGE_SURFACE="$(tr -d '[:space:]' < "$smart_link_surface_state_file")"
fi
VITE_SMART_LINK_HOMEPAGE_SURFACE="${VITE_SMART_LINK_HOMEPAGE_SURFACE:-false}"
if [[ "$VITE_SMART_LINK_HOMEPAGE_SURFACE" != "true" \
  && "$VITE_SMART_LINK_HOMEPAGE_SURFACE" != "false" ]]; then
  echo "[error] VITE_SMART_LINK_HOMEPAGE_SURFACE 只能是 true 或 false"
  exit 1
fi
export VITE_SMART_LINK_HOMEPAGE_SURFACE

# Deliberately opt-in on every release until the device acceptance gate closes.
VITE_GLOBAL_MOBILE_HANDOFF="${VITE_GLOBAL_MOBILE_HANDOFF:-false}"
if [[ "$VITE_GLOBAL_MOBILE_HANDOFF" != "true" && "$VITE_GLOBAL_MOBILE_HANDOFF" != "false" ]]; then
  echo "[error] VITE_GLOBAL_MOBILE_HANDOFF 只能是 true 或 false"
  exit 1
fi
export VITE_GLOBAL_MOBILE_HANDOFF

if [[ -z "${VITE_META_PIXEL_ENABLED+x}" && -f "$meta_pixel_state_file" ]]; then
  VITE_META_PIXEL_ENABLED="$(awk -F= '$1 == "enabled" {print $2}' "$meta_pixel_state_file" | tail -1 | tr -d '[:space:]')"
fi
if [[ -z "${VITE_META_PIXEL_ID+x}" && -f "$meta_pixel_state_file" ]]; then
  VITE_META_PIXEL_ID="$(awk -F= '$1 == "pixel_id" {print $2}' "$meta_pixel_state_file" | tail -1 | tr -d '[:space:]')"
fi
VITE_META_PIXEL_ENABLED="${VITE_META_PIXEL_ENABLED:-false}"
VITE_META_PIXEL_ID="${VITE_META_PIXEL_ID:-}"
if [[ "$VITE_META_PIXEL_ENABLED" != "true" && "$VITE_META_PIXEL_ENABLED" != "false" ]]; then
  echo "[error] VITE_META_PIXEL_ENABLED 只能是 true 或 false"
  exit 1
fi
if [[ "$VITE_META_PIXEL_ENABLED" == "true" && ! "$VITE_META_PIXEL_ID" =~ ^[0-9]{5,32}$ ]]; then
  echo "[error] Meta Pixel 启用时 VITE_META_PIXEL_ID 必须是 5-32 位数字"
  exit 1
fi
export VITE_META_PIXEL_ENABLED VITE_META_PIXEL_ID

# Private reading builds use the same production flags. Never launch a
# container or change the public image from this build-only invocation.
if [[ "${1:-}" == --reading-build ]]; then
  [[ $# == 3 && "$3" =~ ^luta-reading:[a-z0-9-]+$ ]] || exit 2
  docker build --target dependencies -f "$2/dockerfile" -t "$3-deps" \
    --build-arg VITE_SMART_LINK_HOMEPAGE_SURFACE \
    --build-arg VITE_POSTHOG_DOWNLOAD_PATH \
    --build-arg VITE_GLOBAL_MOBILE_HANDOFF \
    --build-arg VITE_META_PIXEL_ENABLED --build-arg VITE_META_PIXEL_ID "$2"
  # Do not retain a full build layer for every prefix. Only export the
  # tested public dist, never the private source tree or approval receipts.
  mkdir "$2/output"
  docker run --rm --memory=2g --cpus=1.5 --pull=never \
    -v "$2:/input:ro" -v "$2/output:/output" "$3-deps" \
    sh -ec 'cp -R /input/. .; npm run build; cp -a dist/. /output/; chmod -R a+rX /output'
  sed -n '/^FROM nginx:/,$p' "$2/dockerfile" | \
    sed 's|COPY --from=builder /app/dist|COPY output|' > "$2/reading.dockerfile"
  printf '*\n!output/\n!output/**\n!src/lib/chineseLocale.js\n!nginx.conf\n!ops/qa/nginx.conf\n' > "$2/reading.dockerfile.dockerignore"
  exec docker build --build-arg VITE_DEPLOYMENT_ENV=production -f "$2/reading.dockerfile" -t "$3" "$2"
fi

# An unexpanded public checkout would remove the privately scheduled books.
if [[ -e /var/lib/luta-reading/install.json ]]; then
  echo "[error] Scheduled readings installed. Preserve the released prefix per ops/reading/README.md." >&2
  exit 1
fi

if [[ -n "$(git status --porcelain --untracked-files=all)" ]]; then
  echo "[error] 发布目录存在未提交或未跟踪文件；请从干净的 release commit 发布"
  exit 1
fi

echo "[info] release commit：$(git rev-parse HEAD)"
echo "[info] Smart Link 官网承接：${VITE_SMART_LINK_HOMEPAGE_SURFACE}"
echo "[info] 海外手机官网自动承接：${VITE_GLOBAL_MOBILE_HANDOFF}"
echo "[info] Meta Pixel：${VITE_META_PIXEL_ENABLED}（ID 仅校验格式，不打印）"

if ! docker compose version >/dev/null 2>&1; then
  echo "[error] docker compose 不可用，请安装 Docker Desktop 或 Compose v2"
  exit 1
fi

if ! command -v curl >/dev/null 2>&1; then
  echo "[error] curl 不可用，无法执行发布后 smoke check"
  exit 1
fi

if ! docker network inspect "$CADDY_NETWORK_NAME" >/dev/null 2>&1; then
  echo "[error] Caddy 共享网络不存在：${CADDY_NETWORK_NAME}"
  exit 1
fi

if [[ -n "$PUBLIC_SMOKE_BASE_URL" && ! "$PUBLIC_SMOKE_BASE_URL" =~ ^https:// ]]; then
  echo "[error] PUBLIC_SMOKE_BASE_URL 必须是 HTTPS URL，或显式设为空以跳过公网检查"
  exit 1
fi

if [[ ! "$LUTA_API_BASE_URL" =~ ^https:// \
  || ! "$CORS_SMOKE_ORIGIN" =~ ^https:// \
  || ! "$ADMIN_CORS_SMOKE_ORIGIN" =~ ^https:// ]]; then
  echo "[error] LUTA_API_BASE_URL、CORS_SMOKE_ORIGIN 和 ADMIN_CORS_SMOKE_ORIGIN 必须是 HTTPS URL"
  exit 1
fi

echo "[step] 验证 Docker Compose 配置..."
docker compose config --quiet

echo "[step] 构建并更新 luta-web（不主动停掉现有容器）..."
docker compose up -d --build app

container_id="$(docker compose ps -q app)"
if [[ -z "$container_id" ]]; then
  echo "[error] luta-web 容器未创建"
  docker compose logs --tail=100 app || true
  exit 1
fi

echo "[step] 等待容器健康检查..."
health_status="starting"
for _ in $(seq 1 30); do
  health_status="$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}missing{{end}}' "$container_id")"
  if [[ "$health_status" == "healthy" ]]; then
    break
  fi
  if [[ "$health_status" == "unhealthy" || "$health_status" == "missing" ]]; then
    break
  fi
  sleep 2
done

if [[ "$health_status" != "healthy" ]]; then
  echo "[error] luta-web 健康检查失败：${health_status}"
  docker compose logs --tail=100 app || true
  exit 1
fi

if ! docker inspect --format '{{json .NetworkSettings.Networks}}' "$container_id" \
  | grep -q "\"${CADDY_NETWORK_NAME}\""; then
  echo "[error] luta-web 未接入 Caddy 共享网络：${CADDY_NETWORK_NAME}"
  exit 1
fi

echo "[step] 执行本机 Nginx smoke check..."
curl --fail --silent --show-error --max-time 10 http://127.0.0.1:8000/healthz >/dev/null
if ! curl --fail --silent --show-error --max-time 10 http://127.0.0.1:8000/ \
  | grep 'name="luta-homepage-experience" content="marketing-v1"' >/dev/null; then
  echo "[error] / 未返回新版官网构建标记"
  exit 1
fi
if ! curl --fail --silent --show-error --max-time 10 http://127.0.0.1:8000/install \
  | grep 'id="root"' >/dev/null; then
  echo "[error] /install 未返回预期的 SPA 入口"
  exit 1
fi

if [[ -n "$PUBLIC_SMOKE_BASE_URL" ]]; then
  echo "[step] 执行公网 Caddy smoke check：${PUBLIC_SMOKE_BASE_URL}"
  curl --fail --silent --show-error --max-time 15 "${PUBLIC_SMOKE_BASE_URL}/healthz" >/dev/null
  if ! curl --fail --silent --show-error --max-time 15 "${PUBLIC_SMOKE_BASE_URL}/" \
    | grep 'name="luta-homepage-experience" content="marketing-v1"' >/dev/null; then
    echo "[error] 公网 / 未返回新版官网构建标记"
    exit 1
  fi
  if ! curl --fail --silent --show-error --max-time 15 "${PUBLIC_SMOKE_BASE_URL}/install" \
    | grep 'id="root"' >/dev/null; then
    echo "[error] 公网 /install 未返回预期的 SPA 入口"
    exit 1
  fi

  echo "[step] 验证限时 Admin 旧缓存兼容路由..."
  legacy_admin_body="$(mktemp)"
  legacy_admin_headers="$(mktemp)"
  trap 'rm -f "$legacy_admin_body" "$legacy_admin_headers"' EXIT
  legacy_admin_status="$(curl --silent --show-error --max-time 15 \
    --dump-header "$legacy_admin_headers" \
    --output "$legacy_admin_body" --write-out '%{http_code}' \
    "${PUBLIC_SMOKE_BASE_URL}/api/v1/admin/auth/me")"
  legacy_admin_content_type="$(awk '
    tolower($0) ~ /^content-type:/ {
      sub(/^[^:]*:[[:space:]]*/, "")
      sub(/\r$/, "")
      print
      exit
    }
  ' "$legacy_admin_headers")"
  if [[ "$legacy_admin_status" != "401" \
    || "$legacy_admin_content_type" != application/json* ]] \
    || grep -Fq '<div id="root"></div>' "$legacy_admin_body"; then
    echo "[error] 限时 Admin 兼容路由未返回预期的 API JSON 401：${legacy_admin_status}|${legacy_admin_content_type}"
    exit 1
  fi
  rm -f "$legacy_admin_body" "$legacy_admin_headers"
  trap - EXIT
fi

echo "[step] 验证 Luta API 与官网 CORS..."
api_smoke_url="${LUTA_API_BASE_URL}/api/v1/public/attribution/install-context?state=release-smoke-invalid"
api_headers="$(curl --fail --silent --show-error --max-time 15 \
  --header "Origin: ${CORS_SMOKE_ORIGIN}" \
  --dump-header - --output /dev/null \
  "$api_smoke_url")"
cors_allow_origin="$(awk '
  tolower($0) ~ /^access-control-allow-origin:/ {
    sub(/^[^:]*:[[:space:]]*/, "")
    sub(/\r$/, "")
    print
    exit
  }
' <<<"$api_headers")"
if [[ "$cors_allow_origin" != "*" && "$cors_allow_origin" != "$CORS_SMOKE_ORIGIN" ]]; then
  echo "[error] Luta API 未返回允许 ${CORS_SMOKE_ORIGIN} 的 CORS header"
  exit 1
fi

api_body="$(curl --fail --silent --show-error --max-time 15 \
  --header "Origin: ${CORS_SMOKE_ORIGIN}" \
  "$api_smoke_url")"
if ! grep -Eq '"options"[[:space:]]*:[[:space:]]*\[\]' <<<"$api_body" \
  || ! grep -Eq '"decision_reason"[[:space:]]*:' <<<"$api_body"; then
  echo "[error] Smart Link install-context 未返回受控的安全恢复结果"
  exit 1
fi

echo "[step] 验证 Admin 对规范 API 的 CORS 预检..."
admin_preflight_url="${LUTA_API_BASE_URL}/api/v1/admin/auth/login"
admin_preflight_headers="$(curl --fail --silent --show-error --max-time 15 \
  --request OPTIONS \
  --header "Origin: ${ADMIN_CORS_SMOKE_ORIGIN}" \
  --header 'Access-Control-Request-Method: POST' \
  --header 'Access-Control-Request-Headers: content-type' \
  --dump-header - --output /dev/null \
  "$admin_preflight_url")"
admin_cors_allow_origin="$(awk '
  tolower($0) ~ /^access-control-allow-origin:/ {
    sub(/^[^:]*:[[:space:]]*/, "")
    sub(/\r$/, "")
    print
    exit
  }
' <<<"$admin_preflight_headers")"
if [[ "$admin_cors_allow_origin" != "$ADMIN_CORS_SMOKE_ORIGIN" ]]; then
  echo "[error] Luta API 未返回允许 ${ADMIN_CORS_SMOKE_ORIGIN} 的 CORS header"
  exit 1
fi

echo "[ok] luta-web 已更新，官网构建标记、容器健康、限时 Admin 兼容路由与 smoke check 均通过"
echo "[next] 必须再用真实浏览器验证 / 的新版 DOM、语言分流、CTA 与 console"
echo "[info] TLS 和域名路由宿主机 Caddy 管理；本脚本不会修改或 reload Caddy"
