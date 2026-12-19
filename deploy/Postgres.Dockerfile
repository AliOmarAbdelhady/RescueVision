FROM postgis/postgis:18-3.6@sha256:4a43e3c3e5d55b9208240fc71db543b79c638766280c625a425bd0a2390989c4
RUN apt-get update \
 && apt-get upgrade -y --no-install-recommends \
 && apt-get install -y --no-install-recommends postgresql-18-pgrouting postgresql-18-pgvector \
 && rm -rf /var/lib/apt/lists/*
USER postgres
CMD ["postgres"]
