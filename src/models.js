const mongoose = require('mongoose');

const guildSchema = new mongoose.Schema({
  guildId: { type: String, required: true, unique: true },
  ownerId: String,
  storeChannelId: String,
  logChannelId: String,
  verifiedRoleId: String,
  staffRoleIds: { type: [String], default: [] },
  currencyLabel: { type: String, default: 'Robux' },
  accentColor: { type: String, default: '#5865F2' },
  storeTitle: { type: String, default: 'Crystal Hub Store' },
  storeDescription: { type: String, default: 'Browse our digital products.' },
  supportUrl: { type: String, default: '' },
  welcomeMessage: { type: String, default: 'Thanks for your purchase!' },
  reviewChannelId: { type: String, default: '' },
  maintenanceMode: { type: Boolean, default: false }
}, { timestamps: true });

const productSchema = new mongoose.Schema({
  guildId: { type: String, required: true, index: true },
  name: { type: String, required: true, maxlength: 100 },
  description: { type: String, default: '', maxlength: 1000 },
  category: { type: String, default: 'General', maxlength: 60 },
  type: { type: String, enum: ['zip', 'image', 'text'], required: true },
  gamepassId: { type: String, required: true },
  priceRobux: { type: Number, required: true, min: 1 },
  deliveryText: { type: String, default: '' },
  attachmentUrl: { type: String, default: '' },
  attachmentName: { type: String, default: '' },
  imageUrl: { type: String, default: '' },
  linkUrl: { type: String, default: '' },
  linkLabel: { type: String, default: 'More Info', maxlength: 80 },
  active: { type: Boolean, default: true },
  featured: { type: Boolean, default: false },
  stock: { type: Number, default: -1 },
  salesCount: { type: Number, default: 0 },
  createdBy: String,
  updatedBy: String
}, { timestamps: true });

productSchema.index({ guildId: 1, active: 1, category: 1, createdAt: -1 });

const purchaseSchema = new mongoose.Schema({
  guildId: { type: String, required: true, index: true },
  discordUserId: { type: String, required: true, index: true },
  robloxUserId: { type: String, required: true },
  robloxUsername: { type: String, default: '' },
  productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
  gamepassId: { type: String, required: true },
  priceRobux: { type: Number, min: 0 },
  status: { type: String, enum: ['pending', 'verifying', 'completed', 'failed'], default: 'pending' },
  failureReason: { type: String, default: '' },
  deliveredAt: Date,
  claimAttempts: { type: Number, default: 0 },
  reviewRating: { type: Number, min: 1, max: 5 },
  reviewText: { type: String, maxlength: 500, default: '' }
}, { timestamps: true });

purchaseSchema.index({ guildId: 1, discordUserId: 1, createdAt: -1 });
purchaseSchema.index({ guildId: 1, productId: 1, status: 1 });

const discountSchema = new mongoose.Schema({
  guildId: { type: String, required: true, index: true },
  code: { type: String, required: true, uppercase: true, trim: true },
  percent: { type: Number, required: true, min: 1, max: 90 },
  maxUses: { type: Number, default: 0 },
  uses: { type: Number, default: 0 },
  expiresAt: Date,
  active: { type: Boolean, default: true },
  createdBy: String
}, { timestamps: true });
discountSchema.index({ guildId: 1, code: 1 }, { unique: true });

module.exports = {
  Guild: mongoose.model('Guild', guildSchema),
  Product: mongoose.model('Product', productSchema),
  Purchase: mongoose.model('Purchase', purchaseSchema),
  Discount: mongoose.model('Discount', discountSchema)
};
