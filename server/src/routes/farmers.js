import express from 'express';
import mongoose from 'mongoose';
import Farmer from '../models/Farmer.js';
import HarvestRecord from '../models/HarvestRecord.js';
import FarmerPayment from '../models/FarmerPayment.js';
import { asyncHandler, HttpError } from '../middleware/auth.js';
import { digitsOnly, recalcFarmer } from '../utils/helpers.js';

const router = express.Router();

const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { search = '', archived = 'false' } = req.query;
    const filter = { owner: req.user._id, isArchived: archived === 'true' };
    if (search) {
      const rx = new RegExp(escapeRegex(search.trim()), 'i');
      filter.$or = [{ name: rx }, { phone: rx }, { village: rx }];
    }
    const farmers = await Farmer.find(filter).sort({ createdAt: -1 });
    res.json(farmers);
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid farmer id.');
    const farmer = await Farmer.findOne({ _id: req.params.id, owner: req.user._id });
    if (!farmer) throw new HttpError(404, 'Farmer not found.');
    const harvestHistory = await HarvestRecord.find({ owner: req.user._id, farmer: farmer._id })
      .populate('machine', 'name ownership type pricingType rate')
      .sort({ harvestDate: -1, createdAt: -1 });
    const payments = await FarmerPayment.find({ owner: req.user._id, farmer: farmer._id })
      .populate('harvestRecord', 'recordCode harvestDate totalFarmerAmount')
      .sort({ paidAt: -1 })
      .limit(25);
    res.json({ farmer, harvestHistory, payments });
  })
);

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const { name = '', phone, village = '' } = req.body || {};
    const cleanPhone = digitsOnly(phone);
    if (!cleanPhone || cleanPhone.length < 10) throw new HttpError(400, 'A valid phone number (at least 10 digits) is required.');
    const duplicate = await Farmer.findOne({ owner: req.user._id, phone: cleanPhone, isArchived: false });
    if (duplicate) throw new HttpError(409, 'An active farmer with this phone number already exists.');
    const farmer = await Farmer.create({
      owner: req.user._id,
      name: String(name).trim(),
      phone: cleanPhone,
      village: String(village).trim(),
    });
    res.status(201).json(farmer);
  })
);

router.put(
  '/:id',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid farmer id.');
    const farmer = await Farmer.findOne({ _id: req.params.id, owner: req.user._id });
    if (!farmer) throw new HttpError(404, 'Farmer not found.');
    const { name, phone, village, isArchived } = req.body || {};
    if (phone !== undefined) {
      const cleanPhone = digitsOnly(phone);
      if (!cleanPhone || cleanPhone.length < 10) throw new HttpError(400, 'A valid phone number (at least 10 digits) is required.');
      const duplicate = await Farmer.findOne({
        owner: req.user._id,
        phone: cleanPhone,
        isArchived: false,
        _id: { $ne: farmer._id },
      });
      if (duplicate) throw new HttpError(409, 'Another active farmer already uses this phone number.');
      farmer.phone = cleanPhone;
    }
    if (name !== undefined) farmer.name = String(name).trim();
    if (village !== undefined) farmer.village = String(village).trim();
    if (isArchived !== undefined) farmer.isArchived = Boolean(isArchived);
    await farmer.save();
    await recalcFarmer(farmer._id);
    res.json(await Farmer.findOne({ _id: farmer._id, owner: req.user._id }));
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid farmer id.');
    const farmer = await Farmer.findOneAndUpdate(
      { _id: req.params.id, owner: req.user._id },
      { isArchived: true },
      { new: true }
    );
    if (!farmer) throw new HttpError(404, 'Farmer not found.');
    res.json({ message: 'Farmer archived. Financial history is kept.', farmer });
  })
);

export default router;
