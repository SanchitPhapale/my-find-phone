'use strict';
/**
 * Command lifecycle (pure logic, no database).
 *
 * A state may only be shown to the user when the system has EVIDENCE for it:
 *   requested    - exists only in the browser/app UI before the server answers (never stored)
 *   accepted     - server validated ownership + permissions and stored the command
 *   queued       - stored, waiting for the device to fetch it
 *   delivered    - server handed the command to the device in an HTTP response (device may not have processed it)
 *   acknowledged - the device itself confirmed it received the command
 *   executed     - the device reported the action started (e.g. alarm playing)
 *   failed       - the device reported failure
 *   expired      - the expiry time passed before the lifecycle completed
 */
const STATES = ['accepted', 'queued', 'delivered', 'acknowledged', 'executed', 'failed', 'expired'];
const TERMINAL = new Set(['executed', 'failed', 'expired']);

const ALLOWED = {
  accepted: ['queued', 'expired'],
  queued: ['delivered', 'expired'],
  delivered: ['acknowledged', 'failed', 'expired'],
  acknowledged: ['executed', 'failed', 'expired'],
  executed: [],
  failed: [],
  expired: [],
};

const TYPES = ['ring', 'stop_ring', 'vibrate'];

const canTransition = (from, to) => Boolean(ALLOWED[from] && ALLOWED[from].includes(to));
const isTerminal = (status) => TERMINAL.has(status);
const allowedFrom = (to) => STATES.filter((s) => canTransition(s, to)); // legal source states for a transition

const MEANING = {
  accepted: 'The server accepted the command.',
  queued: 'Waiting for the phone to fetch it. Nothing has reached the phone yet.',
  delivered: 'Sent to the phone, but the phone has not confirmed receiving it.',
  acknowledged: 'The phone confirmed it received the command.',
  executed: 'The phone reported that it carried out the action.',
  failed: 'The phone reported that it could not carry out the action.',
  expired: 'The command expired before the phone completed it. Nothing is known to have happened.',
};
const describe = (status) => MEANING[status] || 'Unknown state';

module.exports = { STATES, TERMINAL, TYPES, canTransition, isTerminal, allowedFrom, describe };
