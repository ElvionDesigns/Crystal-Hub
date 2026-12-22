const mongoose = require('mongoose');

const guildSchema = new mongoose.Schema({
  guildId: { type: String, required: true, unique: true },
  ownerId: String,
  storeChannelId: String,
  logChannelId: String,
  verifiedRoleId: String,
  currencyLabel: { type: String, default: 'R$' },
  accentColor: { type: String, default: '#5865F2' },
  storeTitle: { type: String, default: 'Digital Store' },
  storeDescription: { type: String, default: 'Browse our digital products.' }
}, { timestamps: true });

const productSchema = new mongoose.Schema({
  guildId: { type: String, required: true, index: true },
  name: { type: String, required: true, maxlength: 100 },
  description: { type: String, default: '', maxlength: 1000 },
  type: { type: String, enum: ['zip', 'image', 'text'], required: true },
  gamepassId: { type: String, required: true },
  priceRobux: { type: Number, required: true, min: 1 },
  deliveryText: { type: String, default: '' },
  attachmentUrl: { type: String, default: '' },
  linkUrl: { type: String, default: '' },
  linkLabel: { type: String, default: 'More Info', maxlength: 80 },
  active: { type: Boolean, default: true },
  createdBy: String
}, { timestamps: true });

const purchaseSchema = new mongoose.Schema({
  guildId: { type: String, required: true, index: true },
  discordUserId: { type: String, required: true, index: true },
  robloxUserId: { type: String, required: true },
  productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
  gamepassId: { type: String, required: true },
  priceRobux: Number,
  status: { type: String, enum: ['pending', 'completed', 'failed'], default: 'pending' },
  deliveredAt: Date
}, { timestamps: true });

module.exports = {
  Guild: mongoose.model('Guild', guildSchema),
  Product: mongoose.model('Product', productSchema),
  Purchase: mongoose.model('Purchase', purchaseSchema)
};