import Order from '../models/orderModel.js';
import OrderRenderStatus from '../models/OrderRenderStatus.js';
import VariationTemplate from '../models/VariationTemplate.js';
import { upsertReward } from '../services/rewardService.js';
import { queueOrderRender } from '../services/sharpRenderService.js';
import Group from '../models/groupModel.js';
import { sendMail } from '../utils/email.js';
import path from 'path';
import fs from 'fs';
import fetch from 'node-fetch';
import { sendPaymentConfirmationEmail } from './paymentController.js';

export const createOrder = async (req, res) => {
  try {
    const payload = req.body || {};
    const clientOrderId = payload.id || payload.clientOrderId || `ORD-${Date.now()}`;

    // Extract groupId from payload (may be in notes or directly in payload)
    let groupId = payload.groupId || payload.notes?.groupId || null;

    // If not found, try to extract from description or find by members
    if (!groupId && payload.description) {
      const descMatch = payload.description.match(/group[_-]?id[:\s]+([a-f0-9]{24})/i);
      if (descMatch) {
        groupId = descMatch[1];
      }
    }

    // If still not found, try to find by member roll numbers
    if (!groupId && payload.members && payload.members.length > 0) {
      const firstMemberRoll = payload.members[0]?.memberRollNumber;
      if (firstMemberRoll) {
        const group = await Group.findOne({
          'members.memberRollNumber': firstMemberRoll
        }).select('_id ambassadorId').lean();

        if (group) {
          groupId = group._id.toString();
        }
      }
    }

    const order = await Order.create({
      clientOrderId,
      status: payload.status || 'new',
      paid: !!payload.paid,
      paymentId: payload.paymentId,
      paidAt: payload.paidAt ? new Date(payload.paidAt) : undefined,
      description: payload.description,
      gridTemplate: payload.gridTemplate,
      members: (payload.members || []).map((m, i) => ({
        id: m.id || m.memberRollNumber || `member-${i}-${Date.now()}`,
        name: m.name,
        memberRollNumber: m.memberRollNumber,
        photo: m.photo,
        vote: m.vote,
        joinedAt: m.joinedAt ? new Date(m.joinedAt) : new Date(),
        size: m.size,
        phone: m.phone || undefined,
        zoomLevel: typeof m.zoomLevel === 'number' ? m.zoomLevel : 0.5,
        crop: m.crop || undefined,
        cropVersion: m.cropVersion || null,
      })),
      shipping: payload.shipping,
      settings: payload.settings,
      groupId: groupId || undefined,
      eventDate: payload.eventDate ? new Date(payload.eventDate) : undefined
    });

    // Create ambassador reward if order is paid and group has ambassador
    if (payload.paid && groupId) {
      try {
        // Verify group exists and has ambassador
        const group = await Group.findById(groupId).select('ambassadorId members').lean();

        if (group && group.ambassadorId) {
          // Calculate order value (total amount in rupees)
          const orderValue = payload.settings?.total ? payload.settings.total / 100 : null;

          await upsertReward({ groupId, orderValue });
          console.log(`[Order] Created reward for group ${groupId}`);
        }
      } catch (rewardError) {
        // Non-blocking: reward creation failure shouldn't break order creation
        console.error('[Order] Failed to create ambassador reward:', rewardError.message);
      }
    }

    return res.status(201).json(order.toJSON());
  } catch (err) {
    console.error('createOrder error:', err);
    return res.status(400).json({ message: err.message || 'Failed to create order' });
  }
};

export const getOrders = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 10,
      status,
      paid,
      search,
      sortBy = 'createdAt',
      sortOrder = 'desc',
    } = req.query;

    const query = {};
    if (status) query.status = status;
    if (paid !== undefined) {
      if (paid === 'true' || paid === true) query.paid = true;
      if (paid === 'false' || paid === false) query.paid = false;
    }
    if (search) {
      const s = String(search);
      query.$or = [
        { clientOrderId: { $regex: s, $options: 'i' } },
        { 'shipping.name': { $regex: s, $options: 'i' } },
        { 'shipping.email': { $regex: s, $options: 'i' } },
      ];
    }

    const sort = { [sortBy]: sortOrder === 'asc' ? 1 : -1 };

    const pageNum = Math.max(1, parseInt(page));
    const limitNum = Math.max(1, Math.min(100, parseInt(limit)));
    const skip = (pageNum - 1) * limitNum;

    const [data, total] = await Promise.all([
      // List endpoint: avoid huge payloads (member photos can be base64 and slow to serialize).
      // Order detail endpoint (`getOrderById`) still returns full data when needed.
      Order.find(query)
        .sort(sort)
        .skip(skip)
        .limit(limitNum)
        .select('-members.photo')
        .populate('groupId', 'name layoutMode gridTemplate pricePerMember yearOfPassing')
        .lean({ virtuals: true }),
      Order.countDocuments(query),
    ]);

    // Get render status for all orders
    const orderIds = data.map((o) => o.clientOrderId || String(o._id));
    const renderStatuses = await OrderRenderStatus.find({ orderId: { $in: orderIds } }).lean();
    const renderMap = Object.fromEntries(renderStatuses.map((r) => [r.orderId, r]));

    const orders = data.map((o) => {
      const g = o.groupId;
      const groupName = g?.name ?? undefined;
      const yearOfPassing = g?.yearOfPassing ?? undefined;
      const layoutMode = g?.layoutMode ?? 'square'; // Default to square if group missing
      const gridTemplate = g?.gridTemplate ?? o.gridTemplate ?? 'square';
      const pricePerMember = g?.pricePerMember ?? 139;
      const groupIdStr = g ? (typeof g === 'object' && g._id ? String(g._id) : String(g)) : undefined;
      const oid = o.clientOrderId || String(o._id);
      const rs = renderMap[oid];
      
      // Filter variants by the relevant gridTemplate for this order, defaulting missing gridType to 'square'
      const relevantVariants = rs?.variants?.filter(v => (v.gridType || 'square') === gridTemplate) || [];
      
      let done = 0;
      let total = 0;
      
      if (rs) {
        // If we have detailed variants matching the template, use those. 
        // Otherwise fall back to the top-level counts (likely from an older order or single-template run)
        if (relevantVariants.length > 0) {
          done = relevantVariants.filter(v => v.status === 'completed').length;
          total = relevantVariants.length;
        } else {
          done = rs.completedVariants || 0;
          total = rs.totalVariants || 0;
        }
      } else {
        // Fallback to stored images and member count if no render status document exists
        done = o.centerVariantImages?.filter(img => (img.gridType || 'square') === gridTemplate).length ?? 0;
        const membersWithPhotos = (o.members || []).filter(m => m?.photo && m.photo.trim() !== '').length;
        total = membersWithPhotos >= 2 ? membersWithPhotos : 0;
      }
      
      const status = rs ? rs.status : (done > 0 ? 'completed' : null);
      
      return {
        ...o,
        id: oid,
        groupId: groupIdStr,
        groupName,
        yearOfPassing,
        layoutMode,
        gridTemplate,
        pricePerMember,
        centerVariantsDone: done,
        centerVariantsTotal: total,
        centerVariantsStatus: status,
      };
    });

    // Avoid crashing the server on BigInt serialization (JSON.stringify throws on BigInt).
    // Also stringify before setting headers so we can return a clean 500 on failure.
    const payload = { orders, total };
    try {
      const body = JSON.stringify(payload, (_k, v) => (typeof v === 'bigint' ? v.toString() : v));
      return res.type('json').send(body);
    } catch (serr) {
      console.error('getOrders serialization error:', serr);
      return res.status(500).json({ message: 'Failed to serialize orders response' });
    }
  } catch (err) {
    console.error('getOrders error:', err);
    if (res.headersSent) return;
    return res.status(500).json({ message: 'Failed to fetch orders' });
  }
};

export const getOrderById = async (req, res) => {
  try {
    const { id } = req.params;

    // Check if id is a valid ObjectId
    const isValidObjectId = /^[0-9a-fA-F]{24}$/.test(id);

    // Build query based on id format
    let query;
    if (isValidObjectId) {
      query = { $or: [{ clientOrderId: id }, { _id: id }] };
    } else {
      // If not a valid ObjectId, only search by clientOrderId
      query = { clientOrderId: id };
    }

    const order = await Order.findOne(query).populate('groupId', 'name layoutMode gridTemplate pricePerMember yearOfPassing').lean({ virtuals: true });
    if (!order) return res.status(404).json({ message: 'Order not found' });
    const g = order.groupId;
    const groupName = g?.name ?? undefined;
    const yearOfPassing = g?.yearOfPassing ?? undefined;
    const layoutMode = g?.layoutMode ?? 'square';
    const gridTemplate = g?.gridTemplate ?? order.gridTemplate ?? 'square';
    const pricePerMember = g?.pricePerMember ?? 139;
    const groupIdStr = g ? (typeof g === 'object' && g._id ? String(g._id) : String(g)) : undefined;
    return res.json({
      ...order,
      id: order.clientOrderId || String(order._id),
      groupId: groupIdStr,
      groupName,
      yearOfPassing,
      layoutMode,
      gridTemplate,
      pricePerMember,
    });
  } catch (err) {
    console.error('getOrderById error:', err);
    return res.status(500).json({ message: 'Failed to fetch order' });
  }
};

export const updateOrder = async (req, res) => {
  try {
    const { id } = req.params;
    const updates = req.body || {};
    if (updates.id) delete updates.id;
    if (updates.clientOrderId) delete updates.clientOrderId;

    // Normalize nested fields if provided
    if (updates.members) {
      updates.members = updates.members.map((m) => ({
        id: m.id,
        name: m.name,
        memberRollNumber: m.memberRollNumber,
        photo: m.photo,
        vote: m.vote,
        joinedAt: m.joinedAt ? new Date(m.joinedAt) : new Date(),
        size: m.size,
      }));
    }

    if (updates.paidAt) updates.paidAt = new Date(updates.paidAt);

    // Check if id is a valid ObjectId
    const isValidObjectId = /^[0-9a-fA-F]{24}$/.test(id);

    // Build query based on id format
    let query;
    if (isValidObjectId) {
      query = { $or: [{ clientOrderId: id }, { _id: id }] };
    } else {
      // If not a valid ObjectId, only search by clientOrderId
      query = { clientOrderId: id };
    }

    const updated = await Order.findOneAndUpdate(
      query,
      { $set: updates },
      { new: true, lean: true }
    );

    if (!updated) return res.status(404).json({ message: 'Order not found' });
    return res.json({ ...updated, id: updated.clientOrderId || String(updated._id) });
  } catch (err) {
    console.error('updateOrder error:', err);
    return res.status(400).json({ message: err.message || 'Failed to update order' });
  }
};

export const exportOrdersCsv = async (req, res) => {
  try {
    const ids = (req.query.ids || '').toString().split(',').filter(Boolean);
    if (!ids.length) return res.status(400).json({ message: 'No order ids provided' });

    const orders = await Order.find({ $or: [{ clientOrderId: { $in: ids } }, { _id: { $in: ids } }] })
      .sort({ createdAt: -1 })
      .lean({ virtuals: true });

    const header = ['Order ID', 'Customer Name', 'Status', 'Paid', 'Created At', 'Member Count'];
    const csvEscape = (val) => {
      if (val === null || val === undefined) return '';
      const str = String(val);
      if (/[",\n]/.test(str)) {
        return '"' + str.replace(/"/g, '""') + '"';
      }
      return str;
    };
    const lines = [header.join(',')];
    for (const o of orders) {
      const row = [
        o.clientOrderId || String(o._id),
        o.shipping?.name || '',
        o.status || '',
        o.paid ? 'true' : 'false',
        o.createdAt ? new Date(o.createdAt).toISOString() : '',
        Array.isArray(o.members) ? o.members.length : 0,
      ].map(csvEscape);
      lines.push(row.join(','));
    }
    const csv = lines.join('\n');

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="orders-export-${Date.now()}.csv"`);
    return res.status(200).send(csv);
  } catch (err) {
    console.error('exportOrdersCsv error:', err);
    return res.status(500).json({ message: 'Failed to export orders' });
  }
};

function buildVariantsFromStored(centerVariantImages, orderMembers) {
  if (!Array.isArray(centerVariantImages) || centerVariantImages.length === 0) return [];
  return centerVariantImages.map((item) => {
    const memberId = (item.variantId || '').replace(/^variant-/, '') || item.variantId;
    const member = (orderMembers || []).find((m) => m.id === memberId || m.memberRollNumber === memberId) || null;
    const centerMember = member
      ? { ...member, id: member.id || memberId, name: member.name || item.centerMemberName || 'Unknown' }
      : { id: memberId, name: item.centerMemberName || 'Unknown', memberRollNumber: memberId, photo: '', joinedAt: new Date().toISOString() };
    return {
      id: item.variantId,
      centerMember,
      members: orderMembers || [],
      centerIndex: 0,
    };
  });
}

export const getCenterVariants = async (req, res) => {
  try {
    const { id } = req.params;
    const isValidObjectId = /^[0-9a-fA-F]{24}$/.test(id);
    const query = isValidObjectId ? { $or: [{ clientOrderId: id }, { _id: id }] } : { clientOrderId: id };

    const order = await Order.findOne(query).lean();
    if (!order) return res.status(404).json({ message: 'Order not found' });

    const orderId = order.clientOrderId || String(order._id);

    // First try to get from VariationTemplates collection
    const templates = await VariationTemplate.find({ 
      orderId, 
      status: 'completed' 
    }).lean();

    if (templates.length > 0) {
      // Separate square and hexagonal templates
      const squareTemplates = templates.filter(t => !t.gridType || t.gridType === 'square');
      const hexTemplates = templates.filter(t => t.gridType === 'hexagonal');

      // Build variants helper
      const buildVariantFromTemplate = (t) => {
        const member = (order.members || []).find((m) => 
          m.id === t.centerMemberId || m.memberRollNumber === t.centerMemberId
        );
        const centerMember = member
          ? { ...member, id: member.id || t.centerMemberId, name: member.name || t.centerMemberName || 'Unknown' }
          : { id: t.centerMemberId, name: t.centerMemberName || 'Unknown', memberRollNumber: t.centerMemberId, photo: '', joinedAt: new Date().toISOString() };
        return {
          id: t.variantId,
          centerMember,
          members: order.members || [],
          centerIndex: 0,
          gridType: t.gridType || 'square',
        };
      };

      // Build square variants and images
      const squareVariants = squareTemplates.map(buildVariantFromTemplate);
      const squareRenderedImages = {};
      for (const t of squareTemplates) {
        if (t.variantId && t.imageUrl) squareRenderedImages[t.variantId] = t.imageUrl;
      }

      // Build hexagonal variants and images
      const hexVariants = hexTemplates.map(buildVariantFromTemplate);
      const hexRenderedImages = {};
      for (const t of hexTemplates) {
        if (t.variantId && t.imageUrl) hexRenderedImages[t.variantId] = t.imageUrl;
      }

      // Return both grid types
      return res.json({
        variants: squareVariants,
        renderedImages: squareRenderedImages,
        hexagonalVariants: hexVariants,
        hexagonalRenderedImages: hexRenderedImages,
        totalSquare: squareVariants.length,
        totalHexagonal: hexVariants.length,
      });
    }

    // Fallback to order.centerVariantImages for backward compatibility
    const stored = order.centerVariantImages || [];
    if (stored.length === 0) {
      return res.json({ variants: [], renderedImages: {}, hexagonalVariants: [], hexagonalRenderedImages: {} });
    }

    // Separate by gridType for backward compat data
    const squareStored = stored.filter(s => !s.gridType || s.gridType === 'square');
    const hexStored = stored.filter(s => s.gridType === 'hexagonal');

    const variants = buildVariantsFromStored(squareStored, order.members);
    const renderedImages = {};
    for (const item of squareStored) {
      if (item.variantId && item.imageUrl) renderedImages[item.variantId] = item.imageUrl;
    }

    const hexagonalVariants = buildVariantsFromStored(hexStored, order.members);
    const hexagonalRenderedImages = {};
    for (const item of hexStored) {
      if (item.variantId && item.imageUrl) hexagonalRenderedImages[item.variantId] = item.imageUrl;
    }

    return res.json({
      variants,
      renderedImages,
      hexagonalVariants,
      hexagonalRenderedImages,
      totalSquare: variants.length,
      totalHexagonal: hexagonalVariants.length,
    });
  } catch (err) {
    console.error('getCenterVariants error:', err);
    return res.status(500).json({ message: err.message || 'Failed to fetch center variants' });
  }
};

export const patchCenterVariants = async (req, res) => {
  try {
    const { id } = req.params;
    const body = req.body || {};
    const isValidObjectId = /^[0-9a-fA-F]{24}$/.test(id);
    const query = isValidObjectId ? { $or: [{ clientOrderId: id }, { _id: id }] } : { clientOrderId: id };

    const order = await Order.findOne(query).lean();
    if (!order) return res.status(404).json({ message: 'Order not found' });

    let centerVariantImages = body.centerVariantImages;
    if (!centerVariantImages && body.variants && body.renderedImages) {
      // IMPORTANT: For storage we NEVER persist data URLs (lossy + bloats DB).
      // Instead, store the original member photo URL (already uploaded to S3).
      centerVariantImages = (body.variants || []).map((v) => ({
        variantId: v.id,
        imageUrl: v.centerMember?.photo || '',
        centerMemberName: v.centerMember?.name,
      })).filter((item) => item.imageUrl);
    }
    if (!Array.isArray(centerVariantImages)) {
      return res.status(400).json({ message: 'Invalid payload: centerVariantImages or variants+renderedImages required' });
    }

    // Final safety net: if any client sends a data URL, replace it with the member's original photo URL when possible.
    // This ensures centerVariantImages[].imageUrl is always an https URL (S3/Cloudinary/etc), never "data:image/...".
    const memberPhotoById = new Map(
      (order.members || [])
        .filter((m) => m && (m.id || m.memberRollNumber) && m.photo)
        .flatMap((m) => {
          const out = [];
          if (m.id) out.push([String(m.id), m.photo]);
          if (m.memberRollNumber) out.push([String(m.memberRollNumber), m.photo]);
          return out;
        })
    );

    centerVariantImages = centerVariantImages
      .map((item) => {
        const imageUrl = String(item?.imageUrl || '');
        if (imageUrl.startsWith('data:image/')) {
          const variantId = String(item?.variantId || '');
          // variant ids are like:
          // - variant-<memberId>
          // - square-variant-<memberId>
          // - hexagonal-variant-<memberId>
          const memberIdGuess =
            variantId.replace(/^(?:square|hexagonal)-variant-/, '').replace(/^variant-/, '') || variantId;
          const fallbackPhoto = memberPhotoById.get(memberIdGuess);
          return {
            ...item,
            imageUrl: fallbackPhoto || '',
          };
        }
        return item;
      })
      .filter((item) => item?.imageUrl && !String(item.imageUrl).startsWith('data:image/'));

    const updated = await Order.findOneAndUpdate(
      query,
      { $set: { centerVariantImages } },
      { new: true, lean: true }
    );
    return res.json({
      ...updated,
      id: updated.clientOrderId || String(updated._id),
      variants: buildVariantsFromStored(updated.centerVariantImages || [], updated.members),
      renderedImages: Object.fromEntries((updated.centerVariantImages || []).map((i) => [i.variantId, i.imageUrl]).filter(([, url]) => url)),
    });
  } catch (err) {
    console.error('patchCenterVariants error:', err);
    return res.status(400).json({ message: err.message || 'Failed to update center variants' });
  }
};

export const downloadCenterVariant = async (req, res) => {
  try {
    const { id, variantId } = req.params;
    const isValidObjectId = /^[0-9a-fA-F]{24}$/.test(id);
    const query = isValidObjectId ? { $or: [{ clientOrderId: id }, { _id: id }] } : { clientOrderId: id };

    const order = await Order.findOne(query).lean();
    if (!order) return res.status(404).json({ message: 'Order not found' });

    const orderId = order.clientOrderId || String(order._id);
    const t = await VariationTemplate.findOne({ orderId, variantId, status: 'completed' }).lean();
    if (!t || !t.imageUrl) return res.status(404).json({ message: 'Variant image not found' });

    const filenameBase = String(t.centerMemberName || variantId || 'variant')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, '-')
      .replace(/[^a-z0-9_-]+/g, '');
    const filename = `grid-variant-${filenameBase || 'variant'}.png`;

    // Local uploads fallback (same process as centerVariantStorage)
    if (String(t.imageUrl).startsWith('/uploads/')) {
      const rel = String(t.imageUrl).replace(/^\/uploads\//, '');
      const full = path.join(process.cwd(), 'uploads', rel);
      if (!fs.existsSync(full)) return res.status(404).json({ message: 'File not found' });
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      return fs.createReadStream(full).pipe(res);
    }

    // Remote URL (S3). Fetch server-side to avoid browser CORS issues.
    const upstream = await fetch(String(t.imageUrl));
    if (!upstream.ok) {
      return res.status(502).json({ message: `Upstream fetch failed: ${upstream.status}` });
    }

    const contentType = upstream.headers.get('content-type') || 'image/png';
    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

    if (upstream.body) {
      upstream.body.pipe(res);
      return;
    }

    const buf = Buffer.from(await upstream.arrayBuffer());
    return res.status(200).send(buf);
  } catch (err) {
    console.error('downloadCenterVariant error:', err);
    return res.status(500).json({ message: err.message || 'Failed to download variant' });
  }
};

export const deleteOrder = async (req, res) => {
  try {
    const { id } = req.params;

    // Check if id is a valid ObjectId
    const isValidObjectId = /^[0-9a-fA-F]{24}$/.test(id);

    // Build query based on id format
    let query;
    if (isValidObjectId) {
      query = { $or: [{ clientOrderId: id }, { _id: id }] };
    } else {
      // If not a valid ObjectId, only search by clientOrderId
      query = { clientOrderId: id };
    }

    // Find the order first to get its clientOrderId for cleanup
    const order = await Order.findOne(query);
    if (!order) return res.status(404).json({ message: 'Order not found' });

    const orderId = order.clientOrderId || String(order._id);

    // Perform the deletion
    await order.deleteOne();

    // Clean up associated records
    try {
      await Promise.all([
        OrderRenderStatus.deleteMany({ orderId }),
        VariationTemplate.deleteMany({ orderId })
      ]);
      console.log(`[Order] Cleaned up associated records for ${orderId}`);
    } catch (cleanupErr) {
      // Non-blocking cleanup failure
      console.error(`[Order] Cleanup failed for ${orderId}:`, cleanupErr.message);
    }

    return res.status(204).send();
  } catch (err) {
    console.error('deleteOrder error:', err);
    return res.status(500).json({ message: 'Failed to delete order' });
  }
};

/**
 * @desc    Create order directly without payment (for Editor checkout)
 * @route   POST /api/orders/create-direct
 * @access  Private (Leader)
 */
export const createOrderDirect = async (req, res) => {
  try {
    const payload = req.body || {};
    const { invoicePdfBase64, invoiceFileName } = payload;

    // Get user info for shipping if not provided
    const user = req.user;
    const clientOrderId = payload.id || payload.clientOrderId || `ORD-${Date.now()}`;

    // Extract groupId from payload
    let groupId = payload.groupId || payload.notes?.groupId || null;

    // If not found, try to extract from description or find by members
    if (!groupId && payload.description) {
      const descMatch = payload.description.match(/group[_-]?id[:\s]+([a-f0-9]{24})/i);
      if (descMatch) {
        groupId = descMatch[1];
      }
    }

    // If still not found, try to find by member roll numbers
    if (!groupId && payload.members && payload.members.length > 0) {
      const firstMemberRoll = payload.members[0]?.memberRollNumber;
      if (firstMemberRoll) {
        const group = await Group.findOne({
          'members.memberRollNumber': firstMemberRoll
        }).select('_id ambassadorId').lean();

        if (group) {
          groupId = group._id.toString();
        }
      }
    }

    // Use user info for shipping if not provided, and ensure required fields have defaults
    const shipping = payload.shipping || {
      name: user.name || 'Customer',
      phone: user.phone || '',
      email: user.email || '',
      line1: 'Address to be updated',
      line2: '',
      city: 'City to be updated',
      state: '',
      postalCode: '000000',
      country: 'India',
    };

    // Ensure required fields are not empty (use defaults if empty)
    if (!shipping.line1 || shipping.line1.trim() === '') {
      shipping.line1 = 'Address to be updated';
    }
    if (!shipping.city || shipping.city.trim() === '') {
      shipping.city = 'City to be updated';
    }
    if (!shipping.postalCode || shipping.postalCode.trim() === '') {
      shipping.postalCode = '000000';
    }
    if (!shipping.country || shipping.country.trim() === '') {
      shipping.country = 'India';
    }
    if (!shipping.name || shipping.name.trim() === '') {
      shipping.name = user.name || 'Customer';
    }

    const orderData = {
      clientOrderId,
      status: payload.status || 'new',
      paid: true, // Mark as paid since there's no payment step
      paymentId: `DIRECT-${Date.now()}`, // Use a direct payment ID
      paidAt: new Date(),
      description: payload.description,
      gridTemplate: payload.gridTemplate,
      members: (payload.members || []).map((m, i) => ({
        id: m.id || m.memberRollNumber || `member-${i}-${Date.now()}`,
        name: m.name,
        memberRollNumber: m.memberRollNumber,
        photo: m.photo,
        vote: m.vote,
        joinedAt: m.joinedAt ? new Date(m.joinedAt) : new Date(),
        size: m.size,
        phone: m.phone || undefined,
        zoomLevel: typeof m.zoomLevel === 'number' ? m.zoomLevel : 0.5,
        crop: m.crop || undefined,
        cropVersion: m.cropVersion || null,
      })),
      shipping,
      settings: payload.settings || {
        widthPx: 2550,
        heightPx: 3300,
        keepAspect: true,
        gapPx: 4,
        cellScale: 1.0,
        dpi: 300,
      },
      groupId: groupId || undefined,
      eventDate: payload.eventDate ? new Date(payload.eventDate) : undefined
    };

    let order;
    if (groupId) {
      // Try to find an existing order for this group to update instead of duplicating
      // We only update if it's still in 'new' status (not yet in production)
      order = await Order.findOneAndUpdate(
        { groupId, status: 'new' },
        { $set: orderData },
        { new: true }
      );
    }

    if (!order) {
      order = await Order.create(orderData);
      console.log(`[Order] Created new order for group ${groupId || 'unknown'}`);
    } else {
      console.log(`[Order] Updated existing order for group ${groupId}`);
    }

    // Mark all group members as paid if groupId is provided
    if (groupId) {
      try {
        const group = await Group.findById(groupId);
        if (group) {
          // Mark all members as paid
          group.members.forEach(m => {
            if (!m.paidDeposit) {
              m.paidDeposit = true;
              m.depositOrderId = clientOrderId;
              m.depositPaymentId = `DIRECT-${Date.now()}`;
              m.depositPaidAt = new Date();
              m.depositAmountPaise = (group.pricePerMember || (group.ambassadorId ? 139 : 149)) * 100;
            }
          });
          const initialStatus = group.status;
          group.status = 'paid';
          await group.save();
          console.log(`[Order] ${initialStatus === 'paid' ? 'RE-ORDER/INCREMENTAL' : 'INITIAL'} payment: Marked all members as paid for group ${groupId}`);

          // Create ambassador reward if group has ambassador
          if (group.ambassadorId) {
            try {
              // Calculate order value from group's price or fallback
              const memberCount = group.members?.length || 0;
              const perItemTotal = group.pricePerMember || (group.ambassadorId ? 139 : 149);
              const orderValue = perItemTotal * memberCount;

              await upsertReward({ groupId, orderValue });
              console.log(`[Order] Created reward for group ${groupId}`);
            } catch (rewardError) {
              console.error('[Order] Failed to create ambassador reward:', rewardError.message);
            }
          }
        }
      } catch (groupError) {
        console.error('[Order] Failed to update group members status:', groupError.message);
      }
    }

    // Queue center variant generation (triggered on Place Order)
    setImmediate(() => {
      queueOrderRender(order.clientOrderId || order._id.toString()).catch((err) => {
        console.error('[Order] Failed to queue center variants render:', err.message);
      });
    });

    // Send confirmation email with invoice
    if (invoicePdfBase64 && invoiceFileName && shipping.email) {
      sendPaymentConfirmationEmail({
        email: shipping.email,
        name: shipping.name,
        amount: undefined, // Price info not readily available here without more lookups
        razorpay_payment_id: order.paymentId,
        displayOrderId: order.clientOrderId,
        invoicePdfBase64,
        invoiceFileName
      }).catch(e => console.error('[Order] Email confirmation failed:', e));
    }

    return res.status(201).json({
      success: true,
      order: order.toJSON(),
      message: 'Order created successfully'
    });
  } catch (err) {
    console.error('createOrderDirect error:', err);
    return res.status(400).json({ message: err.message || 'Failed to create order' });
  }
};

/**
 * @desc    Get latest shipping info for a group (for seamless checkout)
 * @route   GET /api/orders/group/:groupId/latest-shipping
 * @access  Private (Leader/Admin)
 */
export const getLatestGroupShipping = async (req, res) => {
  try {
    const { groupId } = req.params;
    
    // Find the most recent paid order for this group
    const order = await Order.findOne({ groupId, paid: true })
      .sort({ createdAt: -1 })
      .select('shipping')
      .lean();

    if (!order) {
      return res.status(404).json({ message: 'No previous orders found' });
    }

    res.json(order.shipping);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

