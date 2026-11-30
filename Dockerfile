# syntax=docker/dockerfile:1

# --- deps: install exactly what package-lock.json pins ---
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

# --- build: needs devDependencies (TypeScript, Tailwind/PostCSS) ---
FROM node:22-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

# --- runner: standalone server, non-root ---
FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production \
    HOSTNAME=0.0.0.0 \
    PORT=3456

RUN addgroup -S nodejs && adduser -S nextjs -G nodejs

# server.js, traced node_modules and package.json live at the app root.
COPY --from=build /app/.next/standalone ./
# The minimal server does not copy these; it serves them once present.
COPY --from=build /app/public ./public
COPY --from=build /app/.next/static ./.next/static

USER nextjs
EXPOSE 3456

CMD ["node", "server.js"]
