'use strict';
const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    username: { type: String, required: true, unique: true, lowercase: true, trim: true },
    email: { type: String, lowercase: true, trim: true, unique: true, sparse: true },
    phone: { type: String, trim: true, unique: true, sparse: true }, // normalised; a login identifier ONLY, never proof of identity
    passwordHash: { type: String, required: true, select: false },
    tokenVersion: { type: Number, default: 0 }, // bump to invalidate every access token (password change)
    settings: {
      proximity: {
        beep: { type: Boolean, default: true },
        vibrate: { type: Boolean, default: true },
        volume: { type: Number, default: 0.8, min: 0, max: 1 },
      },
      locationHistory: { type: Boolean, default: true },
      push: {
        commands: { type: Boolean, default: true }, // notify when a ring/vibrate finishes, fails or expires
        offline: { type: Boolean, default: false }, // notify when a phone stops contacting the server
      },
    },
  },
  { timestamps: true }
);

userSchema.methods.toPublic = function toPublic() {
  return { id: String(this._id), name: this.name, username: this.username, email: this.email || null, phone: this.phone || null, createdAt: this.createdAt };
};

module.exports = mongoose.model('User', userSchema);
