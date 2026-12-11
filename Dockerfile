FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

FROM node:22-bookworm-slim
ENV NODE_ENV=production PORT=4173 HOST=0.0.0.0
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package.json server.mjs media-service.mjs library-service.mjs youtube.mjs ./
COPY public ./public
COPY scripts/separate.py ./scripts/separate.py
USER 10001:10001
EXPOSE 4173
CMD ["node", "server.mjs"]
