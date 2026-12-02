# syntax=docker/dockerfile:1.7
# The public, read-only HTTP server. Base images are pinned by digest (reproducible builds);
# Dependabot (docker) proposes updates.
FROM node:26-slim@sha256:abe7e5a82b61a8ef67b315b85497c9e65173387ccf2f4a029248184b8e020be5 AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build
RUN npm prune --omit=dev

FROM gcr.io/distroless/nodejs24-debian12:nonroot@sha256:14d42e2511532589a7c7e01a753667a74fcc96266e137e8125006b87b0c32d0a
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/public ./public
EXPOSE 3000
# Required at runtime: PUBLIC_URL (https://…). The server takes no secrets: it is public and
# read-only, and a MAKERWORLD_TOKEN in the environment is ignored in HTTP mode.
CMD ["dist/index.js", "--http"]
