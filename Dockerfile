FROM node:24-bookworm-slim
ENV NODE_ENV=production HOST=0.0.0.0 MEDIA_STORAGE_PATH=/data/media
WORKDIR /app
COPY --chown=node:node package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg gosu && rm -rf /var/lib/apt/lists/*
RUN npm install --global pnpm@11.25.0 && pnpm install --prod --frozen-lockfile
COPY --chown=node:node server/ ./server/
COPY --chown=node:node public/ ./public/
COPY scripts/restore-release-videos.mjs scripts/release-videos.json ./scripts/
COPY scripts/optimize-site-videos.mjs ./scripts/
RUN node scripts/restore-release-videos.mjs && node scripts/optimize-site-videos.mjs && chown -R node:node public/assets
COPY scripts/docker-entrypoint.sh /usr/local/bin/serra-entrypoint
RUN sed -i 's/\r$//' /usr/local/bin/serra-entrypoint && chmod +x /usr/local/bin/serra-entrypoint
ENTRYPOINT ["serra-entrypoint"]
EXPOSE 3000
CMD ["node", "server/index.mjs"]
