# Project Brain - Contractor POC

## Visão Geral

Este arquivo documenta decisões técnicas, aprendizados e o **passo a passo completo** para subir a rede Hyperledger Fabric, fazer deploy do chaincode e executar a API REST.

## Decisões Arquiteturais

1. **Hyperledger Fabric v2.4**: Smart contracts com Contract API (TypeScript).
2. **Gateway SDK**: A API usa `fabric-network` para se comunicar com o peer da Org1.
3. **Logs/Auditoria**: Operações são registradas no MongoDB; o estado mestre fica no ledger do Fabric.
4. **Exportação CSV**: Processada de forma síncrona pela API (sem Redis/BullMQ).
5. **Orderer**: etcd/Raft (1 nó na POC).

## Estrutura da Rede Fabric

| Componente | Identificador |
|------------|---------------|
| Canal | `contractor-channel` |
| Chaincode | `contractor-chaincode` v1.0 |
| Org1 peer | `peer0.org1.example.com:7051` |
| Org2 peer | `peer0.org2.example.com:9051` |
| Orderer | `orderer.example.com:7050` |
| MSP Org1 | `Org1MSP` |
| MSP Org2 | `Org2MSP` |

---

## Passo a Passo Completo

### 0. Pré-requisitos

Instale no host (WSL2/Linux):

- **Docker** e **Docker Compose** (v2)
- **Node.js** >= 18 e **npm** >= 8
- **Git** (opcional)

Verifique:

```bash
docker --version
docker compose version
node --version
npm --version
```

> Os binários do Fabric (`cryptogen`, `configtxgen`, `peer`) rodam via imagem `hyperledger/fabric-tools:2.4` — não é necessário instalar o Fabric SDK no host para a rede.

---

### 1. Clonar / entrar no projeto

```bash
cd contractor   # raiz do repositório
```

---

### 2. Instalar dependências do chaincode

```bash
cd chaincode
npm install
npm run build
cd ..
```

---

### 3. Instalar dependências da API

```bash
cd api
npm install
npm run build
cd ..
```

---

### 4. Gerar identidades e artefatos da rede

O script `generate.sh` apaga artefatos antigos antes de regenerar (evita mismatch de certificados entre MSP do orderer e `genesis.block`).

```bash
cd network
chmod +x generate.sh
./generate.sh
cd ..
```

Artefatos gerados:

- `network/organizations/` — certificados MSP (peers, orderer, usuários)
- `network/system-genesis-block/genesis.block` — bloco gênese
- `network/channel-artifacts/contractor-channel.tx` — transação de criação do canal

> **Importante:** sempre que regenerar certificados, execute `./generate.sh` por completo e reinicie os containers (`docker compose down && docker compose up -d`). Não rode `cryptogen` isoladamente sem apagar `organizations/`.

---

### 5. Connection profile (`connection-org1.json`)

O arquivo já está versionado em:

`network/organizations/peerOrganizations/org1.example.com/connection-org1.json`

Se regenerar certificados (passo 4), atualize o campo `tlsCACerts.pem` com o novo conteúdo de `peers/peer0.org1.example.com/tls/ca.crt`:

```bash
awk 'NF {sub(/\r/, ""); printf "%s\\n",$0;}' \
  network/organizations/peerOrganizations/org1.example.com/peers/peer0.org1.example.com/tls/ca.crt
```

---

### 6. Subir a infraestrutura Docker

Na raiz do projeto:

```bash
docker compose up -d
docker compose ps
```

Confirme que estão **Up**: `orderer.example.com`, `peer0.org1.example.com`, `peer0.org2.example.com`, `cli`, `contractor-mongodb`.

Se o orderer cair, verifique os logs:

```bash
docker logs orderer.example.com --tail 30
```

Erro típico: `certificate signed by unknown authority` → regenere artefatos (passo 4) e reinicie.

---

### 7. Criar o canal e fazer join dos peers

Entre no container CLI:

```bash
docker exec -it cli bash
```

Dentro do container, exporte variáveis e crie o canal:

```bash
export ORDERER_CA=/opt/gopath/src/github.com/hyperledger/fabric/peer/organizations/ordererOrganizations/example.com/orderers/orderer.example.com/msp/tlscacerts/tlsca.example.com-cert.pem

peer channel create \
  -o orderer.example.com:7050 \
  -c contractor-channel \
  -f ./channel-artifacts/contractor-channel.tx \
  --tls \
  --cafile $ORDERER_CA
```

Join do peer da **Org1** (variáveis padrão do container):

```bash
peer channel join -b contractor-channel.block
```

Join do peer da **Org2**:

```bash
export CORE_PEER_LOCALMSPID=Org2MSP
export CORE_PEER_ADDRESS=peer0.org2.example.com:9051
export CORE_PEER_TLS_ROOTCERT_FILE=/opt/gopath/src/github.com/hyperledger/fabric/peer/organizations/peerOrganizations/org2.example.com/peers/peer0.org2.example.com/tls/ca.crt
export CORE_PEER_MSPCONFIGPATH=/opt/gopath/src/github.com/hyperledger/fabric/peer/organizations/peerOrganizations/org2.example.com/users/Admin@org2.example.com/msp

peer channel join -b contractor-channel.block
```

Verificar:

```bash
# Org2 (com variáveis acima ainda exportadas)
peer channel list

# Voltar para Org1
export CORE_PEER_LOCALMSPID=Org1MSP
export CORE_PEER_ADDRESS=peer0.org1.example.com:7051
export CORE_PEER_TLS_ROOTCERT_FILE=/opt/gopath/src/github.com/hyperledger/fabric/peer/organizations/peerOrganizations/org1.example.com/peers/peer0.org1.example.com/tls/ca.crt
export CORE_PEER_MSPCONFIGPATH=/opt/gopath/src/github.com/hyperledger/fabric/peer/organizations/peerOrganizations/org1.example.com/users/Admin@org1.example.com/msp

peer channel list
```

Ambos devem listar `contractor-channel`.

---

### 8. Deploy do chaincode (CCAAS — Chaincode as a Service)

Usamos **CCAAS** em vez do builder Docker padrão (`fabric-nodeenv`), pois o pull da imagem do Docker Hub costuma falhar/timeout neste ambiente. O chaincode roda como container `contractor-chaincode` na rede Docker.

#### 8.1 Empacotar chaincode CCAAS (no `cli`)

```bash
docker exec -it cli bash

mkdir -p /tmp/ccaas
cat > /tmp/ccaas/metadata.json <<EOF
{
  "type": "ccaas",
  "label": "contractor-chaincode_1.0"
}
EOF

cat > /tmp/ccaas/connection.json <<EOF
{
  "address": "contractor-chaincode:9999",
  "dial_timeout": "10s",
  "tls_required": false
}
EOF

tar czf /tmp/ccaas/code.tar.gz -C /tmp/ccaas connection.json
tar czf /tmp/ccaas/contractor-chaincode.tar.gz -C /tmp/ccaas metadata.json code.tar.gz

export CC_PACKAGE_ID=$(peer lifecycle chaincode calculatepackageid /tmp/ccaas/contractor-chaincode.tar.gz)
echo "PACKAGE_ID=$CC_PACKAGE_ID"
```

#### 8.2 Subir o servidor do chaincode

Na raiz do projeto (fora do `cli`), use o Package ID obtido acima:

```bash
export CHAINCODE_ID=contractor-chaincode_1.0:<hash>
docker compose up -d contractor-chaincode
docker logs contractor-chaincode --tail 10
```

Deve aparecer `Bootstrap process completed`.

#### 8.3 Install, approve e commit (no `cli`)

```bash
export ORDERER_CA=/opt/gopath/src/github.com/hyperledger/fabric/peer/organizations/ordererOrganizations/example.com/orderers/orderer.example.com/msp/tlscacerts/tlsca.example.com-cert.pem
ORG1_TLS=/opt/gopath/src/github.com/hyperledger/fabric/peer/organizations/peerOrganizations/org1.example.com/peers/peer0.org1.example.com/tls/ca.crt
ORG2_TLS=/opt/gopath/src/github.com/hyperledger/fabric/peer/organizations/peerOrganizations/org2.example.com/peers/peer0.org2.example.com/tls/ca.crt
ORG1_MSP=/opt/gopath/src/github.com/hyperledger/fabric/peer/organizations/peerOrganizations/org1.example.com/users/Admin@org1.example.com/msp
ORG2_MSP=/opt/gopath/src/github.com/hyperledger/fabric/peer/organizations/peerOrganizations/org2.example.com/users/Admin@org2.example.com/msp
PKG=/tmp/ccaas/contractor-chaincode.tar.gz
CC_PACKAGE_ID=<hash>    # hash gerado no passo 8.1

# Install Org1
export CORE_PEER_LOCALMSPID=Org1MSP
export CORE_PEER_ADDRESS=peer0.org1.example.com:7051
export CORE_PEER_TLS_ROOTCERT_FILE=$ORG1_TLS
export CORE_PEER_MSPCONFIGPATH=$ORG1_MSP
peer lifecycle chaincode install $PKG

# Install Org2
export CORE_PEER_LOCALMSPID=Org2MSP
export CORE_PEER_ADDRESS=peer0.org2.example.com:9051
export CORE_PEER_TLS_ROOTCERT_FILE=$ORG2_TLS
export CORE_PEER_MSPCONFIGPATH=$ORG2_MSP
peer lifecycle chaincode install $PKG

# Approve Org1 (sequence 1)
export CORE_PEER_LOCALMSPID=Org1MSP
export CORE_PEER_ADDRESS=peer0.org1.example.com:7051
export CORE_PEER_TLS_ROOTCERT_FILE=$ORG1_TLS
export CORE_PEER_MSPCONFIGPATH=$ORG1_MSP
peer lifecycle chaincode approveformyorg \
  -o orderer.example.com:7050 --channelID contractor-channel \
  --name contractor-chaincode --version 1.0 --package-id $CC_PACKAGE_ID \
  --sequence 1 --tls --cafile $ORDERER_CA

# Approve Org2 (sequence 1)
export CORE_PEER_LOCALMSPID=Org2MSP
export CORE_PEER_ADDRESS=peer0.org2.example.com:9051
export CORE_PEER_TLS_ROOTCERT_FILE=$ORG2_TLS
export CORE_PEER_MSPCONFIGPATH=$ORG2_MSP
peer lifecycle chaincode approveformyorg \
  -o orderer.example.com:7050 --channelID contractor-channel \
  --name contractor-chaincode --version 1.0 --package-id $CC_PACKAGE_ID \
  --sequence 1 --tls --cafile $ORDERER_CA

# Commit (sequence 1)
export CORE_PEER_LOCALMSPID=Org1MSP
export CORE_PEER_ADDRESS=peer0.org1.example.com:7051
export CORE_PEER_TLS_ROOTCERT_FILE=$ORG1_TLS
export CORE_PEER_MSPCONFIGPATH=$ORG1_MSP
peer lifecycle chaincode commit \
  -o orderer.example.com:7050 --channelID contractor-channel \
  --name contractor-chaincode --version 1.0 --sequence 1 \
  --tls --cafile $ORDERER_CA \
  --peerAddresses peer0.org1.example.com:7051 --tlsRootCertFiles $ORG1_TLS \
  --peerAddresses peer0.org2.example.com:9051 --tlsRootCertFiles $ORG2_TLS
```

#### 8.4 Política de endosso para a API (sequence 2)

A API conecta apenas à Org1. Para escritas funcionarem sem discovery multi-org, aplique endosso somente da Org1:

```bash
POLICY="OR('Org1MSP.peer')"

# Approve sequence 2 em ambas as orgs (mesmo $CC_PACKAGE_ID)
peer lifecycle chaincode approveformyorg ... --sequence 2 --signature-policy $POLICY
# (repetir para Org2)

peer lifecycle chaincode commit ... --sequence 2 --signature-policy $POLICY
```

Verificar:

```bash
peer lifecycle chaincode querycommitted --channelID contractor-channel --name contractor-chaincode
```

> **Após reiniciar `contractor-chaincode`**, faça um invoke de teste pelo `cli` para os peers reconectarem ao servidor CCAAS antes de usar a API.

#### Alternativa: deploy clássico (Node + Docker builder)

Se `hyperledger/fabric-nodeenv:2.4` estiver disponível:

```bash
docker build -t hyperledger/fabric-nodeenv:2.4 network/docker/fabric-nodeenv
```

Depois use `peer lifecycle chaincode package --path . --lang node` (exclua `node_modules` do pacote para evitar timeout).

---

### 9. Configurar wallet da API (identidade admin)

A API usa a identidade `admin` da Org1. Importe para a wallet:

**Opção A — API rodando no host:**

```bash
cd api
export NETWORK_PATH=../network
npm run enroll-admin
```

**Opção B — API no container Docker** (recomendado após `docker compose build api`):

```bash
docker compose exec api npm run enroll-admin
```

Isso cria `api/wallet/admin.id`. A wallet é copiada para a imagem no build; rode `enroll-admin` de novo sempre que regenerar certificados.

> A API usa **service discovery** (`discovery.enabled: true`, `asLocalhost: false` em `FabricService.ts`) — necessário para TLS funcionar corretamente na rede Docker.

---

### 10. Iniciar a API

**Via Docker Compose** (recomendado — já conecta na rede interna):

```bash
docker compose up -d api
docker compose logs -f api
```

Variáveis no `docker-compose.yaml` da API:

- `MONGO_URI=mongodb://mongodb:27017/contractor`
- `NETWORK_PATH=/usr/src/app/network`
- `AS_LOCALHOST=false` (usa hostnames Docker, não `localhost`)

**Via host (desenvolvimento):**

```bash
cd api
export NETWORK_PATH=../network
export MONGO_URI=mongodb://localhost:27017/contractor
export AS_LOCALHOST=false
npm run dev
```

> Para rodar a API no host, os peers precisam estar acessíveis. O `docker-compose.yaml` raiz não expõe as portas dos peers; use a API dentro do Docker ou exponha as portas manualmente.

Acesse:

- API: http://localhost:3000
- Swagger: http://localhost:3000/docs

---

### 11. Executar métodos da API

Exemplos com `curl` (ajuste datas conforme necessário):

#### Criar carro

```bash
curl -X POST http://localhost:3000/cars \
  -H "Content-Type: application/json" \
  -d '{
    "id": "CAR1",
    "make": "Toyota",
    "model": "Corolla",
    "color": "blue",
    "owner": "Alice"
  }'
```

#### Listar todos os carros

```bash
curl http://localhost:3000/cars
```

#### Listar por intervalo de datas (ISO 8601)

```bash
curl "http://localhost:3000/cars?startDate=2026-01-01T00:00:00.000Z&endDate=2026-12-31T23:59:59.999Z"
```

#### Atualizar carro

```bash
curl -X PUT http://localhost:3000/cars/CAR1 \
  -H "Content-Type: application/json" \
  -d '{
    "make": "Toyota",
    "model": "Corolla",
    "color": "red",
    "owner": "Bob"
  }'
```

#### Remover carro

```bash
curl -X DELETE http://localhost:3000/cars/CAR1
```

#### Exportar CSV (por período ou histórico de um carro)

```bash
# Por período
curl -X POST http://localhost:3000/cars/export \
  -H "Content-Type: application/json" \
  -d '{
    "startDate": "2026-01-01T00:00:00.000Z",
    "endDate": "2026-12-31T23:59:59.999Z"
  }'

# Histórico de um carro específico
curl -X POST http://localhost:3000/cars/export \
  -H "Content-Type: application/json" \
  -d '{ "carId": "CAR1" }'
```

Arquivo gerado em `api/exports/`.

#### Consultar logs de auditoria (MongoDB)

```bash
curl http://localhost:3000/audit
```

---

## Mapeamento API → Chaincode

| Endpoint API | Método HTTP | Transação Fabric |
|--------------|-------------|------------------|
| `/cars` | POST | `createCar(id, make, model, color, owner)` |
| `/cars/:id` | PUT | `updateCar(id, make, model, color, owner)` |
| `/cars/:id` | DELETE | `deleteCar(id)` |
| `/cars` | GET | `queryAllCars()` ou `queryCarsByDate(start, end)` |
| `/cars/export` | POST | `queryCarsByDate` ou `getCarHistory(carId)` |
| `/audit` | GET | MongoDB apenas (off-chain) |

---

## Troubleshooting

| Sintoma | Causa provável | Solução |
|---------|----------------|---------|
| `lookup orderer.example.com: no such host` | Orderer parado | `docker compose ps`; ver logs do orderer |
| `certificate signed by unknown authority` | Certs desatualizados vs `genesis.block` | Rodar `network/generate.sh` + `docker compose down && docker compose up -d` |
| `Connection profile not found` | Falta `connection-org1.json` | Ver passo 5 |
| `Identity not found in wallet` | Wallet vazia | `docker compose exec api npm run enroll-admin` |
| Chaincode approval failed (`chaincode definition not agreed to by this org`) | Org2 não aprovou definição | Executar `approveformyorg` para Org2 e realizar `commit` da sequência correspondente (ver passo 8.4) |
| `fabric-nodeenv` pull timeout | Docker Hub indisponível | Usar CCAAS (passo 8) ou `docker build -t hyperledger/fabric-nodeenv:2.4 network/docker/fabric-nodeenv` |
| `No valid responses from any peers` | Discovery desabilitado ou chaincode CCAAS parado | Habilitar discovery na API; reiniciar `contractor-chaincode` e testar invoke pelo `cli` |
| `ProposalResponsePayloads do not match` | Timestamp não determinístico no chaincode | Chaincode usa `ctx.stub.getTxTimestamp()` (já corrigido) |
| `ExecuteQuery not supported for leveldb` | Rich queries no LevelDB | Chaincode usa `getStateByRange` (já corrigido) |
| API cai com `swagger.yaml` ENOENT | YAML não copiado para `dist/` | `Dockerfile` da API já copia `src/swagger.yaml` → `dist/` no build |

---

## Ciclo de Vida do Chaincode (resumo)

1. **Package** — empacota fonte Node em `.tar.gz`
2. **Install** — instala nos peers de cada org
3. **Approve** — cada org aprova a definição
4. **Commit** — definição entra no canal após maioria


---

## Aprendizados desta Sessão

1. **Deployment de Chaincode (CCAAS)**:
   - O método `CCAAS` (Chaincode as a Service) é preferencial neste ambiente para evitar timeouts de pull de imagem.
   - O pacote deve conter estritamente `metadata.json` (com label) e `code.tar.gz` (contendo `connection.json`).
   - O `PACKAGE_ID` deve ser recalculado sempre que o pacote for alterado.

2. **Ciclo de Vida (Sequence)**:
   - Se uma sequência já foi aprovada/commitada (ex: seq 1 e 2), uma nova proposta deve usar uma sequência estritamente superior (ex: seq 3).
   - Erros de "chaincode not installed" ou "access denied" na Discovery podem ocorrer se o estado do peer estiver inconsistente. Em caso de falha persistente, o reset total da rede (`docker compose down`, `generate.sh`, `up -d`) é a solução mais segura.

3. **Conectividade da API (Discovery & TLS)**:
   - A API falhará na descoberta de peers ("access denied") se o arquivo `connection-org1.json` não estiver presente no caminho definido (`NETWORK_PATH`).
   - O arquivo `connection-org1.json` deve conter os certificados TLS corretos do peer (`ca.crt`) e da CA da organização (`ca.org1.example.com-cert.pem`).
   - **Formatação de TLS no JSON**: Certifique-se de que os certificados PEM no perfil de conexão (`connection-org1.json`) usem quebras de linha com escape de barra simples (`\n`) no arquivo JSON, em vez de barras duplas literais (`\\n`), pois os parsers TLS do gRPC SDK podem falhar silenciosamente ao tentar interpretar os certificados, causando erros de handshake de TLS (`EOF` nos logs dos peers).
   - **Atualização da Wallet**: Sempre que os certificados da rede forem regenerados (via `./generate.sh`), execute a importação das novas credenciais no contêiner da API com `docker exec contractor-api npm run enroll-admin`. Do contrário, a API continuará usando credenciais de admin antigas em cache no volume não persistido da carteira, falhando com erros de acesso negado.

4. **Configuração de CCAAS nos Peers (Docker)**:
   - **External Builders**: Os peers (`peer0.org1` e `peer0.org2`) exigem a configuração explícita de external builders para aceitar a conexão do chaincode. Isso é habilitado passando a variável `CORE_CHAINCODE_EXTERNALBUILDERS=[{"name":"ccaas_builder","path":"/opt/hyperledger/ccaas_builder/bin","propagateEnvironment":["CHAINCODE_AS_A_SERVICE_BUILDER_CONFIG"]}]` no ambiente do Docker Compose.
   - **Compatibilidade do Nome do Builder**: O nome do construtor no array (`ccaas_builder` com underscore) precisa coincidir exatamente com o nome persistido no estado de compilação da rede do peer. Utilizar nomes divergentes (como `ccaasbuilder`) causará erros de simulação de transação relatando que o construtor prévio não está mais disponível.
   - **Alinhamento do CHAINCODE_ID**: Garanta que o contêiner `contractor-chaincode` seja recriado/reiniciado sempre com o valor atualizado da variável `CHAINCODE_ID` correspondendo ao Package ID da definição atualmente instalada e ativa no canal.


