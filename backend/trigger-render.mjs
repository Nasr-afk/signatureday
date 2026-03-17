import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import VariationTemplate from './models/VariationTemplate.js';
import Order from './models/orderModel.js';
import { queueOrderRender } from './services/sharpRenderService.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '.env') });

async function triggerHexRender() {
  try {
    await mongoose.connect(process.env.MONGO_URI);
    console.log('Connected to MongoDB');

    // Find custom order with 21 members
    const order = await Order.findOne({ gridTemplate: 'hexagonal', 'members.20': { $exists: true } });
    
    if (!order) {
      console.log('No order found with hexagonal grid and >= 21 members');
      process.exit(1);
    }
    
    const orderId = order.clientOrderId || order._id.toString();
    console.log(`Found order ${orderId} with ${order.members.length} members`);
    
    // Delete old hex templates
    const deleteRes = await VariationTemplate.deleteMany({ orderId, gridType: 'hexagonal' });
    console.log(`Deleted ${deleteRes.deletedCount} old hexagonal templates`);
    
    // Queue render
    console.log('Queueing order render...');
    await queueOrderRender(orderId);
    console.log('Render queued. Waiting 10 seconds...');
    
    await new Promise(resolve => setTimeout(resolve, 10000));
    console.log('Checking status...');
    
    const templates = await VariationTemplate.find({ orderId, gridType: 'hexagonal' }).select('variantId status imageUrl error');
    console.log(`Found ${templates.length} new hex templates:`);
    templates.forEach(t => {
      console.log(`  ${t.variantId}: ${t.status} - ${t.imageUrl}`);
    });
    
    process.exit(0);
  } catch (err) {
    console.error('Error:', err);
    process.exit(1);
  }
}

triggerHexRender();
