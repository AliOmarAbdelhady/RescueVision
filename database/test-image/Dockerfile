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

# Faster, throwaway test databases. Never use these settings for real data.
CMD ["postgres", "-c", "fsync=off", "-c", "synchronous_commit=off", "-c", "full_page_writes=off"]
