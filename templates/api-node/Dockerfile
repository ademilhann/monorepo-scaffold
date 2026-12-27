FROM node:26-alpine
WORKDIR /app
COPY package.json ./
COPY src ./src
USER 1000
EXPOSE 8080
CMD ["node", "src/main.ts"]
