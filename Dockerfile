# The server and the website in one small image, for Railway.
FROM rust:1.93-bookworm AS build
RUN rustup target add wasm32-unknown-unknown \
 && cargo install wasm-bindgen-cli --version 0.2.130 --locked
COPY --from=node:22-bookworm-slim /usr/local /usr/local/node
ENV PATH="/usr/local/node/bin:${PATH}"
WORKDIR /src
COPY . .
RUN cargo build --release --locked -p prfc-server
RUN cd web && npm ci && VITE_PRFC_API=self npm run build

FROM debian:bookworm-slim
RUN useradd --system --uid 10001 prfc
COPY --from=build /src/target/release/prfc-server /usr/local/bin/prfc-server
COPY --from=build /src/web/dist /srv/web
ENV PRFC_WEB_DIR=/srv/web
USER prfc
CMD ["prfc-server"]
