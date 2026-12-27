FROM busybox:stable
WORKDIR /app
COPY server.sh ./
COPY site ./site
USER 65532
EXPOSE 8080
ENTRYPOINT ["sh", "server.sh"]
