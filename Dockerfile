FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM deps AS build
WORKDIR /app
COPY tsconfig.json drizzle.config.ts ./
COPY src ./src
COPY scripts ./scripts
RUN npm run build

FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
RUN apk add --no-cache postgresql-client \
  && addgroup -S poonji \
  && adduser -S poonji -G poonji

COPY --from=deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json drizzle.config.ts tsconfig.json ./
COPY src/db/schema ./src/db/schema
COPY scripts ./scripts
COPY docker/api-entrypoint.sh /usr/local/bin/api-entrypoint.sh
RUN chmod +x /usr/local/bin/api-entrypoint.sh \
  && chown -R poonji:poonji /app

USER poonji
EXPOSE 3000
ENTRYPOINT ["/usr/local/bin/api-entrypoint.sh"]
