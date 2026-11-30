# Se construye en el servidor con el binario ya compilado (GOOS=linux GOARCH=amd64 CGO_ENABLED=0).
FROM alpine:3.22
COPY sorteo-cartas /sorteo-cartas
USER 65534:65534
ENV CARTAS_DATOS=/datos PORT=18780
EXPOSE 18780
ENTRYPOINT ["/sorteo-cartas"]
