FROM node:22-alpine

WORKDIR /app
COPY server.mjs ./server.mjs

ENV PORT=8790
ENV DATA_DIR=/data
EXPOSE 8790

CMD ["node", "server.mjs"]
