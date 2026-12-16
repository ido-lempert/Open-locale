# Build stage
FROM node:22-alpine AS build
# Prisma detects the OpenSSL variant when it generates the native client.
RUN apk add --no-cache openssl
WORKDIR /app
COPY package.json package-lock.json nx.json tsconfig.base.json ./
COPY apps/api ./apps/api
COPY prisma ./prisma
RUN npm ci && npx prisma generate && npx nx build api

# Runtime stage
FROM node:22-alpine
RUN apk add --no-cache openssl
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist/apps/api ./dist
COPY prisma ./prisma
COPY apps/api/package.json ./package.json
COPY apps/api/docker-database-url.cjs ./docker-database-url.cjs
EXPOSE 3000
# Replace the migration shell so the running API receives stop signals.
CMD ["sh", "-c", "DATABASE_URL=$(node docker-database-url.cjs) && export DATABASE_URL && npx prisma migrate deploy && exec node dist/main.js"]
