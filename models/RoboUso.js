const mongoose = require('mongoose');

// Contador de perguntas à robozinha: um documento por pessoa por dia.
// O MongoDB apaga sozinho depois de 2 dias.
const schema = new mongoose.Schema({
  _id: String, // pessoa + dia
  count: { type: Number, default: 0 },
  createdAt: { type: Date, default: Date.now, expires: 172800 }
});

module.exports = mongoose.model('RoboUso', schema);
