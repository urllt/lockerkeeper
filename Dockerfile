# ---- 1. Build the frontend (SvelteKit → static files) ---------------------------
# Runs on the build machine's own platform: the result is plain HTML/JS/CSS, the same for every
# NAS model – so a multi-platform build (GitHub Actions) does this only once and without emulation.
FROM --platform=$BUILDPLATFORM node:22-alpine AS web
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

# ---- 2. PocketBase serving API + frontend ---------------------------------------
FROM alpine:3.22
ARG PB_VERSION=0.40.6
# Set automatically by Docker (amd64 for Intel/AMD Synology models, arm64 for ARM models).
ARG TARGETARCH

# The download is checked against these checksums (from the release's checksums.txt).
# When updating PB_VERSION, update them too.
RUN apk add --no-cache ca-certificates tzdata su-exec \
 && case "${TARGETARCH:-amd64}" in \
      amd64) PB_ARCH=amd64; PB_SHA=0e1f609158ed945f809f8a02ae012aa0427129c66ebb63c1aee76f2c0309373f ;; \
      arm64) PB_ARCH=arm64; PB_SHA=d22c66ceb67ca92b7d767f36d826e848a276bcfa3c197ead20bf87c42208984f ;; \
      arm)   PB_ARCH=armv7; PB_SHA=33f1145b80531df8ecca8f6d90387f6f661e1169e313689fbb070d5ee21621c0 ;; \
      *) echo "unsupported architecture: ${TARGETARCH}" && exit 1 ;; \
    esac \
 && wget -q "https://github.com/pocketbase/pocketbase/releases/download/v${PB_VERSION}/pocketbase_${PB_VERSION}_linux_${PB_ARCH}.zip" -O /tmp/pb.zip \
 && echo "${PB_SHA}  /tmp/pb.zip" | sha256sum -c - \
 && unzip -q /tmp/pb.zip pocketbase -d /pb \
 && rm /tmp/pb.zip \
 && addgroup -S -g 1000 pocketbase && adduser -S -D -H -u 1000 -G pocketbase pocketbase

WORKDIR /pb
COPY backend/pb_migrations ./pb_migrations
COPY backend/pb_hooks ./pb_hooks
COPY --from=web /web/build ./pb_public
COPY scripts/docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh

ENV TZ=Europe/Berlin
EXPOSE 8090
VOLUME /pb/pb_data

# The entrypoint hands the data folder to the "pocketbase" user and starts PocketBase as that
# user – the server never runs as root.
ENTRYPOINT ["/bin/sh", "/usr/local/bin/docker-entrypoint.sh"]
CMD ["/pb/pocketbase", "serve", "--http=0.0.0.0:8090", "--dir=/pb/pb_data", \
     "--hooksDir=/pb/pb_hooks", "--migrationsDir=/pb/pb_migrations", "--publicDir=/pb/pb_public", \
     "--hooksWatch=false"]
