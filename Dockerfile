FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY tsconfig.json tsconfig.build.json ./
COPY apps ./apps
COPY scripts ./scripts
COPY db ./db
# the build commit for the shell page meta tag (scripts/copy-web.mjs); unset = "unbuilt"
ARG HUB_BUILD_COMMIT
RUN HUB_BUILD_COMMIT="$HUB_BUILD_COMMIT" npm run build

FROM node:22-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY --from=build /app/db ./db
USER node
EXPOSE 8080
CMD ["npm", "start"]
