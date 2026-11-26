# The image a hosted session runs `lienzo sandbox` in. Build it from the
# repository's root:
#
#   docker build -f packages/lienzo/Dockerfile -t lienzo .

FROM oven/bun:1.4.5 AS bun

FROM bun AS build
WORKDIR /lienzo
COPY package.json bun.lock ./
COPY packages/lienzo/package.json packages/lienzo/
RUN bun install --frozen-lockfile
COPY packages/lienzo packages/lienzo
RUN bun run --cwd packages/lienzo build

# Node runs Next's server, so the image starts from Node's and adds Bun's
# binary, which keeps both on one glibc.
FROM node:26-trixie-slim
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates gh git \
  && rm -rf /var/lib/apt/lists/*
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
RUN ln -s bun /usr/local/bin/bunx

WORKDIR /lienzo
COPY package.json bun.lock ./
COPY packages/lienzo/package.json packages/lienzo/
RUN bun install --frozen-lockfile --production
COPY packages/lienzo/src packages/lienzo/src
COPY --from=build /lienzo/packages/lienzo/dist/shell packages/lienzo/dist/shell
RUN ln -s /lienzo/packages/lienzo/src/cli.ts /usr/local/bin/lienzo

RUN install -d -o node /work
USER node
WORKDIR /work
