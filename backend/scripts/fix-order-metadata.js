/**
 * One-off: fix order description (remove e.g. "Cs 23-26") and shorten memberRollNumber
 * to the last two numeric digits. Updates member.id when it matched the old roll.
 *
 * Usage (from backend folder):
 *   node scripts/fix-order-metadata.js ORD-1775891642176
 * Or set CLIENT_ORDER_ID in env.
 */
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import Order from '../models/orderModel.js';

dotenv.config();

function rollToLastTwoDigits(raw) {
  if (raw == null) return '';
  const s = String(raw).trim();
  const digits = s.replace(/\D/g, '');
  if (digits.length >= 2) return digits.slice(-2);
  if (digits.length === 1) return digits.padStart(2, '0');
  return s.slice(-2);
}

/** Remove class/year tokens like "Cs 23-26", "CS 23–26", case-insensitive */
function fixDescription(desc) {
  if (!desc || typeof desc !== 'string') return desc;
  let d = desc
    .replace(/\b[Cc][Ss]\s*23\s*[-–]\s*26\b/gi, '')
    .replace(/\b[Cc][Ss]\s*23\s*26\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  d = d.replace(/Group Order:\s+/i, 'Group Order: ');
  return d;
}

const run = async () => {
  const clientOrderId = process.argv[2] || process.env.CLIENT_ORDER_ID;
  if (!clientOrderId) {
    console.error('Usage: node scripts/fix-order-metadata.js <CLIENT_ORDER_ID>');
    process.exit(1);
  }

  try {
    const uri = process.env.MONGODB_URI || 'mongodb://localhost:27017/signatureday';
    await mongoose.connect(uri);
    console.log('Connected to MongoDB');

    const order = await Order.findOne({ clientOrderId });
    if (!order) {
      console.error(`No order found with clientOrderId=${clientOrderId}`);
      process.exit(1);
    }

    const newDescription = fixDescription(order.description);
    const preview = [];

    for (const m of order.members || []) {
      const oldRoll = m.memberRollNumber;
      const newRoll = rollToLastTwoDigits(oldRoll);
      const idStr = String(m.id ?? '');
      const oldRollStr = String(oldRoll ?? '');
      m.memberRollNumber = newRoll;
      if (idStr === oldRollStr) {
        m.id = newRoll;
      }
      if (preview.length < 8) {
        preview.push({ name: m.name, before: oldRoll, after: newRoll });
      }
    }

    order.description = newDescription;
    order.markModified('members');
    await order.save();

    console.log('Updated order:', clientOrderId);
    console.log('Description:', JSON.stringify(order.description));
    console.log('Roll changes (up to 8):', preview);
    console.log(
      'Note: Already-rendered center variant PNGs still show old text until you re-run rendering from admin.'
    );
  } catch (err) {
    console.error('Error:', err.message);
    process.exit(1);
  } finally {
    await mongoose.disconnect();
    console.log('Disconnected.');
    process.exit(0);
  }
};

run();
