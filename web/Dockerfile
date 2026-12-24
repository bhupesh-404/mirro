# Builds the static web client and serves it with Caddy.
# The Caddyfile is not part of this image: the infra mounts or copies infra/Caddyfile to /etc/caddy/Caddyfile.
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM caddy:2
COPY --from=build /app/dist /srv
