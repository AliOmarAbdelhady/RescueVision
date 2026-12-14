# Tools for the contract gate (rules C1 and C4), used by backend/tests/contract.
# Everything is pinned: the base image by digest, oasdiff by SHA-256, the npm
# packages by package-lock.json integrity hashes. The tag names this folder's
# content, so a change here is rebuilt and never overwrites another branch's image.
FROM node:22-bookworm-slim@sha256:bb1bfa8eeb0ecbb463fc52f1b689d147b73f53cc57ab6cf0d22eb27504e27070

ARG OASDIFF_VERSION=1.44.0
ARG OASDIFF_SHA256_AMD64=d718efa02a133d67b3615a877f606be45ca413707ddc7bd86ea886c32700f680
ARG OASDIFF_SHA256_ARM64=8d22c30f1ada854e6b42b6be493384f478def211819298a9d8961c6929194c12

ADD https://github.com/oasdiff/oasdiff/releases/download/v${OASDIFF_VERSION}/oasdiff_${OASDIFF_VERSION}_linux_amd64.tar.gz /tmp/oasdiff_amd64.tar.gz
ADD https://github.com/oasdiff/oasdiff/releases/download/v${OASDIFF_VERSION}/oasdiff_${OASDIFF_VERSION}_linux_arm64.tar.gz /tmp/oasdiff_arm64.tar.gz

# docker-py builds with the classic builder (no BuildKit, no TARGETARCH), so the
# architecture comes from dpkg.
RUN set -eu; \
    arch="$(dpkg --print-architecture)"; \
    case "${arch}" in \
      amd64) sum="${OASDIFF_SHA256_AMD64}" ;; \
      arm64) sum="${OASDIFF_SHA256_ARM64}" ;; \
      *) echo "unsupported architecture: ${arch}" >&2; exit 1 ;; \
    esac; \
    archive="/tmp/oasdiff_${arch}.tar.gz"; \
    echo "${sum}  ${archive}" | sha256sum -c -; \
    tar -xzf "${archive}" -C /usr/local/bin oasdiff; \
    rm -f /tmp/oasdiff_*.tar.gz; \
    oasdiff --version

WORKDIR /tools
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund && npm cache clean --force
ENV PATH="/tools/node_modules/.bin:${PATH}"

# Each test copies its files into its own folder under /work.
RUN mkdir /work && chown node:node /work
USER node
WORKDIR /work
