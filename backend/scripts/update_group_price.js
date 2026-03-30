import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.join(__dirname, '../.env') });

const GroupSchema = new mongoose.Schema({
  pricePerMember: Number
}, { strict: false });

const Group = mongoose.model('Group', GroupSchema);

async function updateGroup() {
  const groupId = '69c7ca1b746bf97f714868a4';
  const newPrice = 129;

  try {
    await mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/signatureday');
    console.log('Connected to MongoDB');

    const result = await Group.findByIdAndUpdate(groupId, { pricePerMember: newPrice }, { new: true });
    
    if (result) {
      console.log(`Successfully updated group ${groupId} to pricePerMember: ${newPrice}`);
      console.log('Updated Group Data:', JSON.stringify(result, null, 2));
    } else {
      console.log(`Group ${groupId} not found`);
    }
  } catch (error) {
    console.error('Error updating group:', error);
  } finally {
    await mongoose.disconnect();
    console.log('Disconnected from MongoDB');
  }
}

updateGroup();
