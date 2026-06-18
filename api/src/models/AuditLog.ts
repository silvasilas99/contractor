import { Schema, model } from 'mongoose';

const AuditLogSchema = new Schema({
    operation: { type: String, required: true },
    entityId: { type: String },
    user: { type: String, default: 'admin' },
    details: { type: Schema.Types.Mixed },
    timestamp: { type: Date, default: Date.now },
    status: { type: String, enum: ['SUCCESS', 'FAILURE'], required: true },
    error: { type: String }
});

export const AuditLog = model('AuditLog', AuditLogSchema);
