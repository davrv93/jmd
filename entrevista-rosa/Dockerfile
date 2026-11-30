FROM scratch
COPY ca-certificates.crt /etc/ssl/certs/ca-certificates.crt
COPY entrevista-rosa /entrevista-rosa
USER 65534:65534
ENTRYPOINT ["/entrevista-rosa"]
