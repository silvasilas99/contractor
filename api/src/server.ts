import Koa from 'koa';
import bodyParser from 'koa-bodyparser';
import cors from '@koa/cors';
import mongoose from 'mongoose';
import router from './routes';
import { koaSwagger } from 'koa2-swagger-ui';
import yamljs from 'yamljs';
import * as path from 'path';
import * as dotenv from 'dotenv';

dotenv.config();

const app = new Koa();

// MongoDB Connection
const mongoUri = process.env.MONGO_URI || 'mongodb://localhost:27017/contractor';
mongoose.connect(mongoUri)
    .then(() => console.log('Connected to MongoDB'))
    .catch(err => console.error('MongoDB connection error:', err));

app.use(cors());
app.use(bodyParser());

// Swagger
const spec = yamljs.load(path.join(__dirname, 'swagger.yaml'));
app.use(koaSwagger({
    routePrefix: '/docs',
    swaggerOptions: { spec }
}));

app.use(router.routes()).use(router.allowedMethods());

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
    console.log(`Swagger docs available on http://localhost:${PORT}/docs`);
});
