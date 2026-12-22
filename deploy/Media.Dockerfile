# Turns the film, the slides and the report into files a phone can open (deploy/scripts/media.py).
FROM debian:trixie-slim@sha256:faa19aad47c2bab02ff384beff2e98af8a452d6a089015a639b502e123d48979
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg libreoffice-impress libreoffice-writer poppler-utils webp python3 \
      fontconfig fonts-liberation fonts-crosextra-carlito fonts-crosextra-caladea fonts-noto-core \
 && rm -rf /var/lib/apt/lists/*
ENV HOME=/tmp LANG=C.UTF-8
