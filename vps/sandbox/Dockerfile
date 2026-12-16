FROM node:22-alpine

RUN apk add --no-cache docker-cli

WORKDIR /app
COPY server.mjs ./server.mjs

EXPOSE 8787
CMD ["node", "server.mjs"]
