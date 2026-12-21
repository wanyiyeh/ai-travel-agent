# osmium-tool for the OpenStreetMap import (PLAN-010, scripts/osm-import.ts).
# Debian's own package: no third-party image, and no Python or native npm
# module in the app.
FROM debian:bookworm-slim
RUN apt-get update \
  && apt-get install -y --no-install-recommends osmium-tool \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /data
ENTRYPOINT ["osmium"]
