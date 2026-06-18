ARG NODE_VER=16
FROM node:${NODE_VER}-alpine
RUN apk add --no-cache \
    make \
    python3 \
    g++
RUN mkdir -p /chaincode/input \
    && mkdir -p /chaincode/output \
    && mkdir -p /usr/local/src
ADD build.sh start.sh /chaincode/
