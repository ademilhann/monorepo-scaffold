FROM node:26-alpine AS build
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
ARG APP_TYPE
ARG VERSION
# Every VITE_* value the build reads needs a line here. The release takes them from the secret BUILD_ENV_<UNIT>.
ARG VITE_API_URL
RUN npx vite build && mv "dist/${APP_TYPE}" /site

FROM nginxinc/nginx-unprivileged:alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /site /usr/share/nginx/html
EXPOSE 8080
