import Group from '../models/groupModel.js';
import User from '../models/userModel.js';
import Order from '../models/orderModel.js';
import OTPVerification from '../models/OTPVerification.js';
import crypto from 'crypto';
import { validationResult } from 'express-validator';
import { standardizePhoneNumber } from '../utils/otpUtils.js';
import { getReferralCode, resolveReferralCode, clearReferralCookie } from '../services/referralService.js';
import { buildMemberPhotoKey, uploadBufferToS3 } from '../services/s3Storage.js';
import { cropBufferToTarget, normalizeCrop } from '../utils/memberImageCrop.js';
import { buildLocalMemberPhotoPath, getLocalUploadUrl, saveBufferLocally } from '../services/localFileStorage.js';
import fetch from 'node-fetch';

/** Groups where join accepts phone only (no OTP / Msg91). Keep in sync with frontend JoinGroup otpBypass. */
const JOIN_GROUP_OTP_BYPASS_IDS = new Set([
  '69f43aefac0f64212dddbcd6',
  '69f38585ac0f64212ddda4a4'
]);

const normalizeIncomingCrop = (crop) => {
  if (!crop || typeof crop !== 'object') return undefined;
  return normalizeCrop(crop);
};

/**
 * @desc    Create a new group
 * @route   POST /api/groups
 * @access  Private
 */
export const createGroup = async (req, res) => {
  try {
    // Check for validation errors
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { name, yearOfPassing, totalMembers, gridTemplate, layoutMode, phone } = req.body;
    console.log('[DEBUG] createGroup req.body:', JSON.stringify(req.body, null, 2));

    // Resolve referral based on (in order of priority):
    // 1) User profile (user.referredBy) – sticky across sessions
    // 2) Referral cookie/body (current session)
    const currentUser = req.user ? await User.findById(req.user._id).lean() : null;
    const userReferral = currentUser?.referredBy ? String(currentUser.referredBy).trim().toUpperCase() : null;
    const cookieReferral = getReferralCode(req);

    const effectiveReferralCode = userReferral || cookieReferral || null;

    let ambassadorId = null;
    let resolvedReferralCode = null;
    let referredAt = null;

    if (effectiveReferralCode) {
      const ambassador = await resolveReferralCode(effectiveReferralCode);
      if (ambassador) {
        ambassadorId = ambassador._id;
        resolvedReferralCode = ambassador.referralCode; // normalized from DB
        referredAt = new Date();
        console.log(`[Group Creation] Group created with ambassador referral: ${resolvedReferralCode}, ambassadorId: ${ambassadorId}`);

        // Persist referral on user profile so all future groups use referral pricing
        if (currentUser && !currentUser.referredBy) {
          await User.findByIdAndUpdate(currentUser._id, { referredBy: resolvedReferralCode });
          console.log(`[Group Creation] Persisted referredBy=${resolvedReferralCode} on user ${currentUser._id}`);
        }
      } else {
        console.log(`[Group Creation] Referral code found but invalid: ${effectiveReferralCode}`);
      }
    } else {
      console.log(`[Group Creation] No referral code found on user or cookie - group will be created without ambassador (price: ₹139)`);
    }

    // Apply referral-based pricing:
    // - If user has referredBy OR we resolved an ambassador from referral → ₹149
    // - Otherwise → ₹129
    const hasReferral = !!(currentUser?.referredBy || ambassadorId);
    const pricePerMember = hasReferral ? 149 : 139;

    const group = await Group.create({
      name,
      yearOfPassing,
      totalMembers,
      gridTemplate: gridTemplate || 'square',
      layoutMode: layoutMode || 'voting',
      phone,
      members: [],
      ambassadorId: ambassadorId || null, // Explicitly set to null if no ambassador
      referralCode: resolvedReferralCode || currentUser?.referredBy || null, // Persist referral used for this group
      referredAt: referredAt || null, // Explicitly set to null if no referral
      createdByUserId: req.user?._id || null,
      pricePerMember
    });

    if (group) {
      // Update user to be a leader and associate with group
      // Update user to be a leader and associate with group
      const leaderPhone = phone != null && String(phone).trim() !== '' ? String(phone).trim() : undefined;
      await User.findByIdAndUpdate(req.user._id, {
        isLeader: true,
        groupId: group._id.toString(), // Ensure stored as string
        ...(leaderPhone !== undefined ? { phone: leaderPhone } : {})
      });

      // Clear referral cookie after group creation to prevent reuse
      // This ensures the cookie is only used once per group creation
      if (cookieReferral) {
        clearReferralCookie(res);
      }

      res.status(201).json({
        id: group._id,
        name: group.name,
        yearOfPassing: group.yearOfPassing,
        totalMembers: group.totalMembers,
        gridTemplate: group.gridTemplate,
        layoutMode: group.layoutMode,
        shareLink: `/join/${group._id}`,
        createdAt: group.createdAt,
        leaderId: group.createdByUserId, // Return leaderId for frontend filtering
        ambassadorId: group.ambassadorId ? group.ambassadorId.toString() : null,
        referralCode: group.referralCode || null,
        referredAt: group.referredAt || null,
        members: group.members.map(member => ({
          ...member,
          id: member._id || member.id // Include id field for frontend compatibility
        })),
        votes: group.votes
      });
    } else {
      res.status(400).json({ message: 'Invalid group data' });
    }
  } catch (error) {
    console.error('Create group error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

/**
 * @desc    Upload a member photo before join
 * @route   POST /api/groups/:id/member-photo
 * @access  Public
 */
export const uploadMemberPhoto = async (req, res) => {
  try {
    const group = await Group.findById(req.params.id).select('_id');
    if (!group) {
      return res.status(404).json({ message: 'Group not found' });
    }

    const file = req.file;
    if (!file) {
      return res.status(400).json({ message: 'Photo file is required' });
    }

    if (!file.mimetype?.startsWith('image/')) {
      return res.status(400).json({ message: 'Only image uploads are allowed' });
    }

    const key = buildMemberPhotoKey({
      groupId: req.params.id,
      originalName: file.originalname,
    });

    let result;
    try {
      result = await uploadBufferToS3({
        key,
        buffer: file.buffer,
        contentType: file.mimetype || 'image/png',
      });
    } catch (error) {
      const isAccessDenied = error?.Code === 'AccessDenied' || error?.name === 'AccessDenied';
      const shouldFallbackToLocal = process.env.NODE_ENV !== 'production' && isAccessDenied;

      if (!shouldFallbackToLocal) {
        throw error;
      }

      console.warn('[UploadMemberPhoto] S3 PutObject denied, falling back to local uploads for development.');
      const relativePath = buildLocalMemberPhotoPath({
        groupId: req.params.id,
        originalName: file.originalname,
      });
      await saveBufferLocally({
        relativePath,
        buffer: file.buffer,
      });
      result = {
        key: relativePath.replace(/\\/g, '/'),
        bucket: 'local',
        url: getLocalUploadUrl(req, relativePath),
      };
    }

    return res.status(201).json({
      key: result.key,
      url: result.url,
      bucket: result.bucket,
      contentType: file.mimetype,
      size: file.size,
    });
  } catch (error) {
    console.error('Upload member photo error:', error);
    return res.status(500).json({ message: 'Failed to upload member photo', error: error.message });
  }
};

/**
 * @desc    Generate cropped preview image for remote member photos
 * @route   GET /api/groups/preview-image
 * @access  Public
 */
export const previewMemberPhoto = async (req, res) => {
  try {
    const src = String(req.query.src || '').trim();
    const width = Math.max(32, Math.min(1024, Number(req.query.w) || 256));
    const height = Math.max(32, Math.min(1024, Number(req.query.h) || 256));
    const crop = normalizeIncomingCrop({
      x: req.query.x,
      y: req.query.y,
      scale: req.query.scale,
    });

    if (!src || !/^https?:\/\//i.test(src)) {
      return res.status(400).json({ message: 'Valid remote image URL is required' });
    }

    const response = await fetch(src, {
      headers: {
        'User-Agent': 'SignatureDay-Preview/1.0'
      }
    });

    if (!response.ok) {
      return res.status(400).json({ message: `Failed to fetch source image: ${response.status}` });
    }

    const baseBuffer = Buffer.from(await response.arrayBuffer());
    const outputBuffer = crop
      ? await cropBufferToTarget(baseBuffer, width, height, crop)
      : await sharp(baseBuffer).rotate().png().toBuffer();

    // Always serve lossless PNG for final preview fidelity.
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, max-age=300');
    return res.send(outputBuffer);
  } catch (error) {
    console.error('Preview member photo error:', error);
    return res.status(500).json({ message: 'Failed to generate preview image', error: error.message });
  }
};

/**
 * @desc    Join a group after successful payment (deposit)
 * @route   POST /api/groups/:id/join-paid
 * @access  Private (JWT)
 */
export const joinGroupPaid = async (req, res) => {
  try {
    const groupId = req.params.id;
    const { member, payment } = req.body || {};
    if (!member || !payment) {
      return res.status(400).json({ message: 'Missing member or payment payload' });
    }

    const { name, email, memberRollNumber, photo, vote, size, phone, zoomLevel, crop, cropVersion } = member;
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = payment;

    if (!name || !memberRollNumber || !photo || !vote) {
      return res.status(400).json({ message: 'Invalid member payload' });
    }
    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return res.status(400).json({ message: 'Missing payment verification fields' });
    }

    const keySecret = process.env.RAZORPAY_KEY_SECRET;
    if (!keySecret) return res.status(500).json({ message: 'Razorpay secret not configured' });

    const payload = `${razorpay_order_id}|${razorpay_payment_id}`;
    const expectedSignature = crypto
      .createHmac('sha256', keySecret)
      .update(payload)
      .digest('hex');
    if (expectedSignature !== razorpay_signature) {
      return res.status(400).json({ message: 'Invalid payment signature' });
    }

    const group = await Group.findById(groupId);
    if (!group) return res.status(404).json({ message: 'Group not found' });

    // Idempotency: prevent duplicate paid joins by same roll or phone
    const dupe = group.members.find(m => m.memberRollNumber === memberRollNumber || (phone && m.phone === phone));
    if (dupe && dupe.paidDeposit) {
      return res.status(200).json({ message: 'Already joined with deposit', groupId: group._id, member: dupe });
    }

    // Capacity check using actual member count
    const currentMembersCount = group.members.length;
    if (currentMembersCount >= group.totalMembers) {
      return res.status(409).json({ message: 'Group is already full' });
    }

    // Compute server-authoritative deposit amount (keep in paise)
    const tshirt = Number(process.env.TSHIRT_PRICE || 1);
    const print = Number(process.env.PRINT_PRICE || 1);
    const depositAmountPaise = (tshirt + print) * 100;

    const newMember = {
      name,
      email,
      memberRollNumber,
      photo,
      vote,
      size: size || 'm',
      zoomLevel: typeof zoomLevel === 'number' ? zoomLevel : 0.4,
      crop: normalizeIncomingCrop(crop),
      cropVersion: crop ? Number(cropVersion) || 1 : null,
      phone: phone || undefined,
      paidDeposit: true,
      depositAmountPaise,
      depositOrderId: razorpay_order_id,
      depositPaymentId: razorpay_payment_id,
      depositPaidAt: new Date(),
      joinedAt: new Date(),
    };

    // Atomic push via update with capacity constraint
    // Note: This constraint is tricky with the leader exclusion.
    // For simplicity, we rely on the pre-check above since concurrent paid joins are rare
    // or we'd need a complex aggregation pipeline in the update query.
    // We'll relax the strict atomic check slightly or assume the pre-check covers 99% cases.
    const updated = await Group.findByIdAndUpdate(
      groupId,
      { $push: { members: newMember }, $inc: { [`votes.${vote}`]: 1 } },
      { new: true }
    );

    if (!updated) {
      return res.status(409).json({ message: 'Group became full. Please contact support for refund.' });
    }

    return res.status(201).json({ groupId: updated._id, member: newMember, message: 'Joined with deposit' });
  } catch (err) {
    console.error('joinGroupPaid error:', err);
    return res.status(500).json({ message: 'Server error', error: err.message });
  }
};

/**
 * @desc    Get all groups
 * @route   GET /api/groups
 * @access  Private/Admin
 */
export const getGroups = async (req, res) => {
  try {
    // Extract pagination parameters
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const skip = (page - 1) * limit;

    // Extract sorting parameters
    const sortField = req.query.sortBy || 'createdAt';
    const sortOrder = req.query.sortOrder === 'asc' ? 1 : -1;
    const sort = { [sortField]: sortOrder };

    // Extract filtering parameters
    const filter = {};
    if (req.query.yearOfPassing) {
      filter.yearOfPassing = req.query.yearOfPassing;
    }
    if (req.query.search) {
      filter.name = { $regex: req.query.search, $options: 'i' };
    }

    // Use lean() for better performance and select() to exclude large photo data
    const groups = await Group.find(filter)
      .select('-members.photo')
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean();

    // Get total count for pagination
    const total = await Group.countDocuments(filter);

    res.json({
      groups,
      pagination: {
        total,
        page,
        limit,
        pages: Math.ceil(total / limit)
      }
    });
  } catch (error) {
    console.error('Get groups error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

/**
 * @desc    Get group by ID
 * @route   GET /api/groups/:id
 * @access  Public (for joining via link)
 */
export const getGroupById = async (req, res) => {
  try {
    const group = await Group.findById(req.params.id).lean();

    if (group) {
      // Do not truncate photos; return full data for proper rendering/face detection
      const compressedMembers = group.members;

      // Effective price: use stored pricePerMember, or derive from ambassador (149 vs 129)
      const pricePerMember = group.pricePerMember ?? (group.ambassadorId ? 149 : 139);

      res.json({
        id: group._id,
        name: group.name,
        yearOfPassing: group.yearOfPassing,
        totalMembers: group.totalMembers,
        gridTemplate: group.gridTemplate,
        layoutMode: group.layoutMode,
        status: group.status || 'created',
        shareLink: `/join/${group._id}`,
        createdAt: group.createdAt,
        leaderId: group.createdByUserId, // Return leaderId for frontend filtering
        ambassadorId: (group.ambassadorId && group.ambassadorId.toString()) || null, // Include ambassadorId for pricing logic (convert to string or null)
        referralCode: group.referralCode || null,
        referredAt: group.referredAt || null,
        pricePerMember,
        members: group.members.map(member => ({
          ...member,
          id: member._id || member.id // Include id field for frontend compatibility
        })),
        votes: group.votes
      });
    } else {
      res.status(404).json({ message: 'Group not found' });
    }
  } catch (error) {
    console.error('Get group error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

/**
 * @desc    Phone used at group creation (creator only) — for join-page auto-verify across tabs/sessions
 * @route   GET /api/groups/:id/leader-self-phone
 * @access  Private
 */
export const getLeaderSelfJoinPhone = async (req, res) => {
  try {
    const group = await Group.findById(req.params.id).select('phone createdByUserId').lean();

    if (!group) {
      return res.status(404).json({ message: 'Group not found' });
    }

    if (!group.createdByUserId || String(group.createdByUserId) !== String(req.user._id)) {
      return res.status(403).json({ message: 'Not authorized' });
    }

    const raw = group.phone != null ? String(group.phone).trim() : '';
    res.json({ phone: raw || null });
  } catch (error) {
    console.error('Get leader self phone error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

/**
 * @desc    Get group members with pagination
 * @route   GET /api/groups/:id/members
 * @access  Public
 */
export const getGroupMembers = async (req, res) => {
  try {
    const group = await Group.findById(req.params.id).lean();

    if (!group) {
      return res.status(404).json({ message: 'Group not found' });
    }

    // Extract pagination parameters
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const skip = (page - 1) * limit;

    // Extract sorting parameters
    const sortField = req.query.sortBy || 'joinedAt';
    const sortOrder = req.query.sortOrder === 'asc' ? 1 : -1;

    // Extract search parameter
    const search = req.query.search || '';

    // Filter and sort members
    let members = [...group.members];

    // Apply search filter if provided
    if (search) {
      members = members.filter(member =>
        member.name.toLowerCase().includes(search.toLowerCase()) ||
        member.memberRollNumber.toLowerCase().includes(search.toLowerCase())
      );
    }

    // Sort members
    members.sort((a, b) => {
      if (sortField === 'joinedAt') {
        return sortOrder === 1
          ? new Date(a.joinedAt).getTime() - new Date(b.joinedAt).getTime()
          : new Date(b.joinedAt).getTime() - new Date(a.joinedAt).getTime();
      }

      if (sortField === 'name') {
        return sortOrder === 1
          ? a.name.localeCompare(b.name)
          : b.name.localeCompare(a.name);
      }

      if (sortField === 'memberRollNumber') {
        return sortOrder === 1
          ? a.memberRollNumber.localeCompare(b.memberRollNumber)
          : b.memberRollNumber.localeCompare(a.memberRollNumber);
      }

      return 0;
    });

    // Apply pagination
    const total = members.length;
    const paginatedMembers = members.slice(skip, skip + limit);

    // Do not truncate photos for members list
    const resultMembers = paginatedMembers.map(member => ({
      ...member,
      id: member._id || member.id // Include id field for frontend compatibility
    }));

    res.json({
      members: resultMembers,
      pagination: {
        total,
        page,
        limit,
        pages: Math.ceil(total / limit)
      }
    });
  } catch (error) {
    console.error('Get group members error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

/**
 * @desc    Join a group
 * @route   POST /api/groups/:id/join
 * @access  Private
 */
export const joinGroup = async (req, res) => {
  try {
    // Check for validation errors
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { name, email, memberRollNumber, photo, vote, size, phone, zoomLevel, crop, cropVersion } = req.body;
    const normalizedPhone = standardizePhoneNumber(phone);
    if (!normalizedPhone) {
      return res.status(400).json({ message: 'Valid phone number is required' });
    }

    const group = await Group.findById(req.params.id);
    if (!group) {
      return res.status(404).json({ message: 'Group not found' });
    }

    // Bypass phone verification for the group leader/creator
    const isLeader = req.user && (
      req.user.isLeader || 
      req.user.isAdmin || 
      (group.createdByUserId && group.createdByUserId.toString() === req.user._id.toString())
    ) && (
      req.user.groupId === req.params.id || 
      (group.createdByUserId && group.createdByUserId.toString() === req.user._id.toString())
    );

    const joinOtpBypass = JOIN_GROUP_OTP_BYPASS_IDS.has(String(req.params.id));

    if (!isLeader && !joinOtpBypass) {
      const otpRecord = await OTPVerification.findOne({ phone: normalizedPhone, verified: true })
        .sort({ verifiedAt: -1 });

      const verifiedWindowMs = Number(process.env.OTP_VERIFIED_MAX_AGE_MINUTES || 30) * 60 * 1000;
      const now = Date.now();

      if (!otpRecord || !otpRecord.verifiedAt || (now - otpRecord.verifiedAt.getTime()) > verifiedWindowMs || otpRecord.usedAt) {
        return res.status(400).json({ message: 'Phone number has not been verified. Please complete OTP verification.' });
      }

      // Mark OTP as used only for non-leaders
      if (otpRecord) {
        otpRecord.usedAt = new Date();
        otpRecord.verified = false;
        await otpRecord.save();
      }
    }

    console.log('Join group request body:', req.body);
    console.log('Phone from join request (normalized):', normalizedPhone);
    console.log('Joiner is leader?', isLeader);


    // Check if group is full using actual member count
    const currentMembersCount = group.members.length;
    if (currentMembersCount >= group.totalMembers) {
      return res.status(400).json({ message: 'Group is already full' });
    }

    // Check if user is already a member
    const existingMember = group.members.find(
      member => member.memberRollNumber === memberRollNumber
    );

    if (existingMember) {
      return res.status(400).json({ message: 'Member with this roll number already exists' });
    }

    // Add member to group
    const newMember = {
      name,
      email,
      memberRollNumber,
      photo,
      vote,
      size: size || 'm',
      zoomLevel: typeof zoomLevel === 'number' ? zoomLevel : 0.4,
      crop: normalizeIncomingCrop(crop),
      cropVersion: crop ? Number(cropVersion) || 1 : null,
      phone: normalizedPhone,
      paidDeposit: false, // Explicitly false for new free joins
      joinedAt: new Date()
    };

    console.log('Creating new member with data:', newMember);

    group.members.push(newMember);
    group.votes[vote] = (group.votes[vote] || 0) + 1;

    // Update user's group association
    // Preserve leader status if user is already the leader of this group
    if (req.user) {
      const user = await User.findById(req.user._id);
      const isCurrentLeader = user?.isLeader && user?.groupId === group._id.toString();

      await User.findByIdAndUpdate(req.user._id, {
        groupId: group._id,
        // Preserve leader status if already a leader, or set it if they are the creator
        isLeader: user?.isLeader || (group.createdByUserId && group.createdByUserId.toString() === user._id.toString()) ? true : false
      });
    }

    // Save group
    const updatedGroup = await group.save();



    console.log('Group saved. Last member added:', updatedGroup.members[updatedGroup.members.length - 1]);
    console.log('Last member phone:', updatedGroup.members[updatedGroup.members.length - 1]?.phone);

    res.status(201).json({
      groupId: updatedGroup._id,
      member: newMember,
      message: 'Successfully joined group'
    });
  } catch (error) {
    console.error('Join group error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

/**
 * @desc    Update group template
 * @route   PUT /api/groups/:id/template
 * @access  Private/Leader
 */
export const updateGroupTemplate = async (req, res) => {
  try {
    // Use lean() for better performance since we're not using Mongoose methods
    const group = await Group.findById(req.params.id).lean();

    if (!group) {
      return res.status(404).json({ message: 'Group not found' });
    }

    // Skip auth check for public access to improve performance
    // Only perform auth check if it's not a public request
    if (req.headers.authorization) {
      // Check if user is the leader of this group
      if (!req.user || !req.user.isLeader || req.user.groupId !== group._id.toString()) {
        return res.status(403).json({ message: 'Not authorized to update this group' });
      }
    }

    // Calculate winning template based on votes
    const votes = group.votes;
    let maxVotes = 0;
    let winningTemplate = group.gridTemplate;

    for (const [template, count] of Object.entries(votes)) {
      if (template === 'any') continue;
      if (count > maxVotes) {
        maxVotes = count;
        winningTemplate = template;
      }
    }

    // Only update if template has changed
    if (winningTemplate !== group.gridTemplate || (req.body && req.body.gridTemplate)) {
      const templateToUse = (req.body && req.body.gridTemplate) ? req.body.gridTemplate : winningTemplate;

      // Update the document directly without loading the entire object
      await Group.updateOne(
        { _id: req.params.id },
        { $set: { gridTemplate: templateToUse } }
      );

      res.json({
        id: group._id,
        gridTemplate: templateToUse,
        message: 'Group template updated successfully'
      });
    } else {
      // No change needed
      res.json({
        id: group._id,
        gridTemplate: group.gridTemplate,
        message: 'Group template is already up to date'
      });
    }
  } catch (error) {
    console.error('Update template error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

/**
 * @desc    Update group
 * @route   PUT /api/groups/:id
 * @access  Private/Leader
 */
export const updateGroup = async (req, res) => {
  try {
    const group = await Group.findById(req.params.id);

    if (!group) {
      return res.status(404).json({ message: 'Group not found' });
    }

    // Check if user is the leader of this group
    if (!req.user.isLeader || req.user.groupId !== group._id.toString()) {
      return res.status(403).json({ message: 'Not authorized to update this group' });
    }

    console.log('[DEBUG] updateGroup req.body:', JSON.stringify(req.body, null, 2));

    // Update group fields
    if (req.body.name) group.name = req.body.name;
    if (req.body.yearOfPassing) group.yearOfPassing = req.body.yearOfPassing;
    if (req.body.totalMembers) group.totalMembers = req.body.totalMembers;
    if (req.body.gridTemplate) group.gridTemplate = req.body.gridTemplate;
    if (req.body.layoutMode) group.layoutMode = req.body.layoutMode;
    if (Array.isArray(req.body.members)) group.members = req.body.members;
    if (req.body.votes && typeof req.body.votes === 'object') {
      if (typeof req.body.votes.square === 'number') group.votes.square = req.body.votes.square;
      if (typeof req.body.votes.hexagonal === 'number') group.votes.hexagonal = req.body.votes.hexagonal;
      if (typeof req.body.votes.circle === 'number') group.votes.circle = req.body.votes.circle;
      if (typeof req.body.votes.any === 'number') group.votes.any = req.body.votes.any;
    }

    const updatedGroup = await group.save();

    res.json({
      id: updatedGroup._id,
      name: updatedGroup.name,
      yearOfPassing: updatedGroup.yearOfPassing,
      totalMembers: updatedGroup.totalMembers,
      gridTemplate: updatedGroup.gridTemplate,
      layoutMode: updatedGroup.layoutMode,
      message: 'Group updated successfully'
    });
  } catch (error) {
    console.error('Update group error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

/**
 * @desc    Delete group
 * @route   DELETE /api/groups/:id
 * @access  Private/Leader
 */
export const deleteGroup = async (req, res) => {
  console.log(`[Backend] DELETE request received for group: ${req.params.id}`);
  try {
    const group = await Group.findById(req.params.id);

    if (!group) {
      return res.status(404).json({ message: 'Group not found' });
    }

    // Authorization: only the group owner (createdByUserId) or an admin can delete.
    const isOwner =
      group.createdByUserId &&
      group.createdByUserId.toString() === req.user._id.toString();
    const isAdmin = !!req.user.isAdmin;

    if (!isOwner && !isAdmin) {
      console.warn(
        `Delete blocked: user ${req.user._id} is not owner/admin for group ${group._id}`
      );
      return res.status(403).json({ message: 'Not authorized to delete this group' });
    }

    // Remove group association from all users in this group.
    // Do NOT flip isLeader here; that flag is used for route-level auth
    // (a user can still be a leader for other groups).
    await User.updateMany({ groupId: group._id }, { groupId: null });
    console.log(`Detached users from group ${group._id} (groupId cleared)`);

    // Delete the group using findByIdAndDelete to ensure it is removed and return the doc
    const deletedGroup = await Group.findByIdAndDelete(group._id);

    if (!deletedGroup) {
      console.error('Delete failed: Group not found during delete operation');
      return res.status(500).json({ message: 'Failed to delete group' });
    }

    console.log(`Group ${group._id} deleted successfully`);
    res.json({ message: 'Group removed successfully', deletedId: group._id });
  } catch (error) {
    console.error('Delete group error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};