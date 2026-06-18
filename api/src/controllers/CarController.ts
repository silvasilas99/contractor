import { Context } from 'koa';
import { fabricService } from '../services/FabricService';
import { AuditLog } from '../models/AuditLog';
import { Parser } from 'json2csv';
import * as fs from 'fs';
import * as path from 'path';

export class CarController {
    public static async create(ctx: Context) {
        const { id, make, model, color, owner } = ctx.request.body as any;
        try {
            await fabricService.submitTransaction('createCar', id, make, model, color, owner);
            await AuditLog.create({ operation: 'CREATE_CAR', entityId: id, status: 'SUCCESS', details: ctx.request.body });
            ctx.status = 201;
            ctx.body = { message: 'Car created successfully' };
        } catch (error: any) {
            await AuditLog.create({ operation: 'CREATE_CAR', entityId: id, status: 'FAILURE', error: error.message });
            ctx.status = 500;
            ctx.body = { error: error.message };
        }
    }

    public static async update(ctx: Context) {
        const { id } = ctx.params;
        const { make, model, color, owner } = ctx.request.body as any;
        try {
            await fabricService.submitTransaction('updateCar', id, make, model, color, owner);
            await AuditLog.create({ operation: 'UPDATE_CAR', entityId: id, status: 'SUCCESS', details: ctx.request.body });
            ctx.body = { message: 'Car updated successfully' };
        } catch (error: any) {
            await AuditLog.create({ operation: 'UPDATE_CAR', entityId: id, status: 'FAILURE', error: error.message });
            ctx.status = 500;
            ctx.body = { error: error.message };
        }
    }

    public static async delete(ctx: Context) {
        const { id } = ctx.params;
        try {
            await fabricService.submitTransaction('deleteCar', id);
            await AuditLog.create({ operation: 'DELETE_CAR', entityId: id, status: 'SUCCESS' });
            ctx.body = { message: 'Car deleted successfully' };
        } catch (error: any) {
            await AuditLog.create({ operation: 'DELETE_CAR', entityId: id, status: 'FAILURE', error: error.message });
            ctx.status = 500;
            ctx.body = { error: error.message };
        }
    }

    public static async list(ctx: Context) {
        const { startDate, endDate } = ctx.query;
        try {
            let result;
            if (startDate && endDate) {
                result = await fabricService.evaluateTransaction('queryCarsByDate', startDate as string, endDate as string);
            } else {
                result = await fabricService.evaluateTransaction('queryAllCars');
            }
            await AuditLog.create({ operation: 'LIST_CARS', status: 'SUCCESS', details: ctx.query });
            ctx.body = JSON.parse(result.toString());
        } catch (error: any) {
            await AuditLog.create({ operation: 'LIST_CARS', status: 'FAILURE', error: error.message });
            ctx.status = 500;
            ctx.body = { error: error.message };
        }
    }

    public static async export(ctx: Context) {
        const { startDate, endDate, carId } = ctx.request.body as any;
        try {
            let carsString;
            if (carId) {
                const history = await fabricService.evaluateTransaction('getCarHistory', carId);
                carsString = history.toString();
            } else {
                const results = await fabricService.evaluateTransaction('queryCarsByDate', startDate, endDate);
                carsString = results.toString();
            }

            const cars = JSON.parse(carsString);
            const json2csvParser = new Parser();
            const csv = json2csvParser.parse(cars);

            const fileName = `export-${Date.now()}.csv`;
            const filePath = path.join(process.cwd(), 'exports', fileName);
            
            if (!fs.existsSync(path.join(process.cwd(), 'exports'))) {
                fs.mkdirSync(path.join(process.cwd(), 'exports'));
            }

            fs.writeFileSync(filePath, csv);

            await AuditLog.create({
                operation: 'EXPORT_CSV',
                status: 'SUCCESS',
                details: { requestBody: ctx.request.body, fileName }
            });

            ctx.body = { message: 'Export completed successfully', fileName };
        } catch (error: any) {
            await AuditLog.create({
                operation: 'EXPORT_CSV',
                status: 'FAILURE',
                error: error.message,
                details: { requestBody: ctx.request.body }
            });
            ctx.status = 500;
            ctx.body = { error: error.message };
        }
    }

    public static async getLogs(ctx: Context) {
        try {
            const logs = await AuditLog.find().sort({ timestamp: -1 }).limit(100);
            ctx.body = logs;
        } catch (error: any) {
            ctx.status = 500;
            ctx.body = { error: error.message };
        }
    }
}
