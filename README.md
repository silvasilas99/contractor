# Contractor POC - Hyperledger Fabric & Node.js

Este projeto é uma Prova de Conceito (POC) para o sistema `contractor`, utilizando Hyperledger Fabric para o ledger distribuído e uma API REST em Node.js (Koa) para interfaceamento.

## Infraestrutura
- **Hyperledger Fabric**: Rede com 2 Organizações, 1 Peer por organização, e 1 Orderer.
- **API Node.js**: Desenvolvida em TypeScript, Koa, Mongoose (para logs/auditoria), BullMQ (processamento em segundo plano) e Swagger.
- **Banco de Dados**: MongoDB para persistência de logs e metadados da aplicação.
- **Redis**: Necessário para o BullMQ.

## Funcionalidades
- CRUD de Carros (Blockchain).
- Listagem com filtros de data.
- Exportação CSV via background jobs.
- Logs e Auditoria persistentes.

## Como Executar

1. **Gerar Artefatos da Rede**:
   ```bash
   cd network
   ./generate.sh
   cd ..
   ```

2. **Subir a Infraestrutura**:
   ```bash
   docker compose up -d
   ```

3. **Configurar Canal e Deploy do Chaincode**:
   (Utilize os comandos no `MEMORY.md` para criar o canal e instalar o chaincode via container `cli`)

4. **Acessar a API**:
   - API: `http://localhost:3000`
   - Swagger: `http://localhost:3000/docs`

## Endpoints Principais
- `POST /cars`: Criação de carro.
- `PUT /cars/:id`: Atualização de carro.
- `DELETE /cars/:id`: Remoção de carro.
- `GET /cars`: Listagem com filtros.
- `POST /cars/export`: Exportação CSV (via BullMQ).
- `GET /audit`: Logs de auditoria.

