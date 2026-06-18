import { Gateway, Wallets, Network, Contract } from 'fabric-network';
import * as path from 'path';
import * as fs from 'fs';

export class FabricService {
    private gateway: Gateway | null = null;
    private network: Network | null = null;
    private contract: Contract | null = null;

    private async connect() {
        if (this.contract) return;

        const networkPath = process.env.NETWORK_PATH || path.resolve(__dirname, '..', '..', '..', 'network');
        const ccpPath = path.join(networkPath, 'organizations', 'peerOrganizations', 'org1.example.com', 'connection-org1.json');
        
        if (!fs.existsSync(ccpPath)) {
            throw new Error(`Connection profile not found at ${ccpPath}`);
        }
        
        const ccp = JSON.parse(fs.readFileSync(ccpPath, 'utf8'));

        const walletPath = path.join(process.cwd(), 'wallet');
        const wallet = await Wallets.newFileSystemWallet(walletPath);

        this.gateway = new Gateway();
        await this.gateway.connect(ccp, {
            wallet,
            identity: 'admin',
            discovery: { enabled: true, asLocalhost: false }
        });

        this.network = await this.gateway.getNetwork('contractor-channel');
        this.contract = this.network.getContract('contractor-chaincode');
    }

    public async submitTransaction(name: string, ...args: string[]) {
        await this.connect();
        return await this.contract!.submitTransaction(name, ...args);
    }

    public async evaluateTransaction(name: string, ...args: string[]) {
        await this.connect();
        return await this.contract!.evaluateTransaction(name, ...args);
    }

    public async disconnect() {
        if (this.gateway) {
            await this.gateway.disconnect();
        }
    }
}

export const fabricService = new FabricService();
