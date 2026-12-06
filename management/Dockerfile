FROM docker.io/library/node:22-alpine AS build
WORKDIR /src
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY backend/package.json backend/
COPY frontend/package.json frontend/
RUN npm ci
COPY . .
RUN npm run build

FROM docker.io/library/node:22-alpine
WORKDIR /app
COPY --from=build /src/backend/dist/server.mjs ./server.mjs
COPY --from=build /src/frontend/dist ./public
USER node
ENV PORT=3001 \
    DATABASE_PATH=/data/pakadle-management.db \
    STATIC_DIR=public \
    NODE_NO_WARNINGS=1
EXPOSE 3001
CMD ["node", "server.mjs"]
