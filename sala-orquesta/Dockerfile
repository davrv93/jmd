# Se construye en el servidor con el binario ya compilado (GOOS=linux GOARCH=amd64 CGO_ENABLED=0).
FROM alpine:3.22
COPY sala /sala
USER 65534:65534
ENV PORT=18797
EXPOSE 18797
ENTRYPOINT ["/sala"]
