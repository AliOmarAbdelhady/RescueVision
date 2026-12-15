# Test database image for the backend tests (roadmap step 1.2, rule T3).
# PostGIS 18 with pgRouting and pgvector installed at build time, so a test run
# needs no network. The schema is not baked in: each test session builds it from
# the working tree with database/build.sh --no-demo.
#
# The base image is published for linux/amd64 only; Apple silicon runs it emulated.
# Pinned by digest so every run starts from the same bytes.
FROM postgis/postgis:18-3.6@sha256:4a43e3c3e5d55b9208240fc71db543b79c638766280c625a425bd0a2390989c4

RUN apt-get update \
 && apt-get install -y --no-install-recommends postgresql-18-pgrouting postgresql-18-pgvector \
 && rm -rf /var/lib/apt/lists/*

# Migration tools (roadmap step 1.3, rule D1), pinned by version and SHA-256
# (the digests GitHub publishes for these release assets).
ARG DBMATE_VERSION=2.39.0
ARG DBMATE_SHA256=a11ed8783821c7b43bb00b5e9a25ff01114826576077c496907830d691ed7b5c
ARG SQUAWK_VERSION=2.75.0
ARG SQUAWK_SHA256=def514307e277cb4cd3a9de2c5c7b8eb1b600d02466afe45266b55737a2d6cc0
RUN apt-get update \
 && apt-get install -y --no-install-recommends curl ca-certificates \
 && curl -fsSL -o /usr/local/bin/dbmate \
      "https://github.com/amacneil/dbmate/releases/download/v${DBMATE_VERSION}/dbmate-linux-amd64" \
 && echo "${DBMATE_SHA256}  /usr/local/bin/dbmate" | sha256sum -c - \
 && curl -fsSL -o /usr/local/bin/squawk \
      "https://github.com/sbdchd/squawk/releases/download/v${SQUAWK_VERSION}/squawk-linux-x64" \
 && echo "${SQUAWK_SHA256}  /usr/local/bin/squawk" | sha256sum -c - \
 && chmod 0755 /usr/local/bin/dbmate /usr/local/bin/squawk \
 && apt-get purge -y --auto-remove curl \
 && rm -rf /var/lib/apt/lists/*

# Faster, throwaway test databases. Never use these settings for real data.
CMD ["postgres", "-c", "fsync=off", "-c", "synchronous_commit=off", "-c", "full_page_writes=off"]
