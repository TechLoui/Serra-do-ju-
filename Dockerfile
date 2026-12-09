FROM node:24-bookworm-slim
ENV NODE_ENV=production HOST=0.0.0.0
WORKDIR /app
COPY --chown=node:node package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN npm install --global pnpm@11.25.0 && pnpm install --prod --frozen-lockfile
COPY --chown=node:node server/ ./server/
COPY --chown=node:node public/ ./public/
USER node
EXPOSE 3000
CMD ["node", "server/index.mjs"]
