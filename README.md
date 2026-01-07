# Extraction pipeline for MoKu

Imports modules from the ZHAW MoKu API.

## Configuration

The following can be configured by providing a JSON file at `/etc/app/config.json`.
An additional JSON file is read from `/etc/app/secrets.json` that can be used for sensitive information.

- `mokuApiHost` - MoKu API Host address. Defaults to `moku-api-ext-test.azurewebsites.net`.
- `dbHost` - GraphQL host. Defaults to `localhost:8080`.
- `importInterval` - Time in seconds to wait before running the import. Defualts to `86400` (24h).
- `mqHost` - RabbitMQ host. Defaults to `mq`.
- `mqUser` - RabbitMQ user. Defaults to `guest`.
- `mqPass` - RabbitMQ password. Defaults to `guest`.
- `mqExchange` - RabbitMQ exchange name, Defaults to `zhaw-km`.
- `logLevel` - Log level for tracing and debugging. Defaults to `error`.
