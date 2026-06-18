import { Wallets, X509Identity } from 'fabric-network';
import * as fs from 'fs';
import * as path from 'path';

async function main() {
    try {
        const walletPath = path.join(process.cwd(), 'wallet');
        const wallet = await Wallets.newFileSystemWallet(walletPath);

        const networkPath = process.env.NETWORK_PATH || path.resolve(__dirname, '..', '..', '..', 'network');
        const mspPath = path.join(networkPath, 'organizations', 'peerOrganizations', 'org1.example.com', 'users', 'Admin@org1.example.com', 'msp');
        
        const certPath = path.join(mspPath, 'signcerts', 'Admin@org1.example.com-cert.pem');
        const cert = fs.readFileSync(certPath).toString();
        
        const keyPath = path.join(mspPath, 'keystore', 'priv_sk');
        const key = fs.readFileSync(keyPath).toString();

        const identity: X509Identity = {
            credentials: {
                certificate: cert,
                privateKey: key,
            },
            mspId: 'Org1MSP',
            type: 'X.509',
        };

        await wallet.put('admin', identity);
        console.log('Successfully imported admin identity into the wallet');

    } catch (error) {
        console.error(`Failed to import admin identity: ${error}`);
        process.exit(1);
    }
}

main();
