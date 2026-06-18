#!/bin/bash

# Use fabric-tools image to generate artifacts
docker run --rm -v $(pwd):/workspace -w /workspace hyperledger/fabric-tools:2.4 /bin/bash -c "
    export FABRIC_CFG_PATH=\$PWD/configtx
    rm -rf organizations system-genesis-block channel-artifacts
    cryptogen generate --config=./crypto-config.yaml --output='organizations'
    
    mkdir -p system-genesis-block
    configtxgen -profile TwoOrgsOrdererGenesis -channelID system-channel -outputBlock ./system-genesis-block/genesis.block
    
    mkdir -p channel-artifacts
    configtxgen -profile TwoOrgsChannel -outputCreateChannelTx ./channel-artifacts/contractor-channel.tx -channelID contractor-channel
"

# Change ownership of generated files (optional, depends on host OS)
# sudo chown -R $USER:$USER organizations system-genesis-block channel-artifacts
