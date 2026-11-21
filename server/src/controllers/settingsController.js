'use strict';
const asyncHandler = require('../utils/asyncHandler');
const v = require('../utils/validate');

const dto = (u) => ({
  proximity: { beep: u.settings.proximity.beep, vibrate: u.settings.proximity.vibrate, volume: u.settings.proximity.volume },
  locationHistory: u.settings.locationHistory,
  notifyCommands: u.settings.push ? u.settings.push.commands !== false : true,
  notifyOffline: u.settings.push ? u.settings.push.offline === true : false,
});

exports.get = asyncHandler(async (req, res) => res.json({ settings: dto(req.user) }));

exports.update = asyncHandler(async (req, res) => {
  const b = v.object(req.body, {
    beep: v.optional(v.boolean()),
    vibrate: v.optional(v.boolean()),
    volume: v.optional(v.number({ min: 0, max: 1 })),
    locationHistory: v.optional(v.boolean()),
    notifyCommands: v.optional(v.boolean()),
    notifyOffline: v.optional(v.boolean()),
  });
  const s = req.user.settings;
  if (b.beep !== undefined) s.proximity.beep = b.beep;
  if (b.vibrate !== undefined) s.proximity.vibrate = b.vibrate;
  if (b.volume !== undefined) s.proximity.volume = b.volume;
  if (b.locationHistory !== undefined) s.locationHistory = b.locationHistory;
  if (b.notifyCommands !== undefined) s.push.commands = b.notifyCommands;
  if (b.notifyOffline !== undefined) s.push.offline = b.notifyOffline;
  await req.user.save();
  res.json({ settings: dto(req.user) });
});
