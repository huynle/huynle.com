# syntax=docker/dockerfile:1

# ---- build: pure-Blood static site into /app/dist ----
FROM ubuntu:24.04 AS build
ARG TARGETARCH
ARG BLOOD_VERSION=0.0.26

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates clang curl git libc6-dev lld \
    && rm -rf /var/lib/apt/lists/*

RUN set -eu; \
    case "${TARGETARCH}" in \
      amd64) host=linux-x86_64; sha=48d8559540831112ae35d5699db990eec5176566eee8e3ac29505fd34e62c1e6 ;; \
      arm64) host=linux-arm64; sha=5dfb7513c951b806aa32caf6c2bfedefd07e509571634624f5f27062ad219870 ;; \
      *) echo "unsupported TARGETARCH=${TARGETARCH}" >&2; exit 1 ;; \
    esac; \
    archive="blood-${BLOOD_VERSION}-${host}.tar.gz"; \
    curl -fsSL "https://github.com/anomalyco/blood/releases/download/v${BLOOD_VERSION}/${archive}" -o "/tmp/${archive}"; \
    echo "${sha}  /tmp/${archive}" | sha256sum -c -; \
    mkdir -p /opt/blood; \
    tar -xzf "/tmp/${archive}" -C /opt/blood; \
    rm -f "/tmp/${archive}"

ENV PATH="/opt/blood:${PATH}"
ENV BLOOD_CC="clang"

WORKDIR /app
COPY package.blood package.lock ./
COPY site ./site
COPY public ./public
COPY src/styles ./src/styles
COPY src/content ./src/content
COPY src/assets ./src/assets

RUN set -eu; \
    if [ "${TARGETARCH}" = "arm64" ]; then export BLOOD_CPU=generic; fi; \
    blood build -o target/huynle-site && ./target/huynle-site dist

# ---- runtime: unprivileged nginx on :8080 ----
FROM nginxinc/nginx-unprivileged:1.29-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
