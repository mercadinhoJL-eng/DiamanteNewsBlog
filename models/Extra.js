const mongoose = require('mongoose');

// Guarda textos e configurações extras do site (ex.: mensagem de liberação)
const schema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  data: { type: mongoose.Schema.Types.Mixed, default: {} }
});

const Extra = mongoose.model('Extra', schema);

async function getExtra(key, defaults) {
  const doc = await Extra.findOne({ key }).lean();
  return Object.assign({}, defaults || {}, (doc && doc.data) || {});
}

async function setExtra(key, data) {
  await Extra.findOneAndUpdate({ key }, { $set: { data } }, { upsert: true });
}

module.exports = { Extra, getExtra, setExtra };
