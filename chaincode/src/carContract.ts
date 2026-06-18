import { Context, Contract, Info, Returns, Transaction } from 'fabric-contract-api';

@Info({ title: 'CarContract', description: 'Smart contract for managing cars' })
export class CarContract extends Contract {

    private getTxIsoTimestamp(ctx: Context): string {
        const timestamp = ctx.stub.getTxTimestamp();
        const seconds = timestamp.seconds?.low ?? timestamp.seconds;
        const nanos = timestamp.nanos ?? 0;
        const millis = Number(seconds) * 1000 + Math.floor(Number(nanos) / 1e6);
        return new Date(millis).toISOString();
    }

    private async readCar(ctx: Context, id: string) {
        const buffer = await ctx.stub.getState(id);
        if (!buffer || buffer.length === 0) {
            throw new Error(`The car ${id} does not exist`);
        }
        return JSON.parse(buffer.toString());
    }

    private async queryCars(ctx: Context, startDate?: string, endDate?: string): Promise<string> {
        const iterator = await ctx.stub.getStateByRange('', '');
        const allResults = [];
        while (true) {
            const res = await iterator.next();
            if (res.value && res.value.value.toString()) {
                const record = JSON.parse(res.value.value.toString());
                if (record.docType !== 'car') {
                    continue;
                }
                if (startDate && endDate) {
                    if (record.createdAt < startDate || record.createdAt > endDate) {
                        continue;
                    }
                }
                allResults.push(record);
            }
            if (res.done) {
                await iterator.close();
                return JSON.stringify(allResults);
            }
        }
    }

    @Transaction(false)
    public async carExists(ctx: Context, id: string): Promise<boolean> {
        const buffer = await ctx.stub.getState(id);
        return (!!buffer && buffer.length > 0);
    }

    @Transaction()
    public async createCar(ctx: Context, id: string, make: string, model: string, color: string, owner: string): Promise<void> {
        const exists = await this.carExists(ctx, id);
        if (exists) {
            throw new Error(`The car ${id} already exists`);
        }

        const now = this.getTxIsoTimestamp(ctx);
        const car = {
            id,
            make,
            model,
            color,
            owner,
            createdAt: now,
            updatedAt: now,
            docType: 'car'
        };

        await ctx.stub.putState(id, Buffer.from(JSON.stringify(car)));
    }

    @Transaction()
    public async updateCar(ctx: Context, id: string, make: string, model: string, color: string, owner: string): Promise<void> {
        const exists = await this.carExists(ctx, id);
        if (!exists) {
            throw new Error(`The car ${id} does not exist`);
        }

        const buffer = await ctx.stub.getState(id);
        const car = JSON.parse(buffer.toString());

        car.make = make;
        car.model = model;
        car.color = color;
        car.owner = owner;
        car.updatedAt = this.getTxIsoTimestamp(ctx);

        await ctx.stub.putState(id, Buffer.from(JSON.stringify(car)));
    }

    @Transaction()
    public async deleteCar(ctx: Context, id: string): Promise<void> {
        const exists = await this.carExists(ctx, id);
        if (!exists) {
            throw new Error(`The car ${id} does not exist`);
        }
        await ctx.stub.deleteState(id);
    }

    @Transaction(false)
    public async queryCarsByDate(ctx: Context, startDate: string, endDate: string): Promise<string> {
        return this.queryCars(ctx, startDate, endDate);
    }

    @Transaction(false)
    public async getCarHistory(ctx: Context, id: string): Promise<string> {
        const iterator = await ctx.stub.getHistoryForKey(id);
        const allResults = [];
        while (true) {
            const res = await iterator.next();
            if (res.value && res.value.value.toString()) {
                const record = {
                    txId: res.value.txId,
                    timestamp: res.value.timestamp,
                    isDelete: res.value.isDelete,
                    value: res.value.value.toString() ? JSON.parse(res.value.value.toString()) : null
                };
                allResults.push(record);
            }
            if (res.done) {
                await iterator.close();
                return JSON.stringify(allResults);
            }
        }
    }

    @Transaction(false)
    public async queryAllCars(ctx: Context): Promise<string> {
        return this.queryCars(ctx);
    }
}
