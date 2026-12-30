# Versija nurodyta tiksliai: kopijų įrankis (postgresql16-client) turi atitikti bazės versiją deploy/docker-compose.yml
FROM node:22-alpine3.22
RUN apk add --no-cache postgresql16-client age rclone
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY migrations ./migrations
COPY src ./src
COPY web ./web
COPY scripts ./scripts
RUN mkdir -p /data/uploads /data/backups && chown -R node:node /data
USER node
ENV NODE_ENV=production UPLOAD_DIR=/data/uploads
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:4000/api/health/ready || exit 1
CMD ["sh", "-c", "node src/migrate.js && exec node src/server.js"]
