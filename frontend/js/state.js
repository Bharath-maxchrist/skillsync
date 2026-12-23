// One shared object for everything the screens need to remember.
export const S = {
  cfg: null,            // {mode: 'demo' | 'firebase', firebase: {...}}
  user: null,           // signed-in user profile
  page: 'Dashboard',
  groupId: null,        // group currently open in Chat / Project Board
  matches: null,        // cached /matches result
  peerFilter: { q: '', min: 0, avail: '' },
  unread: 0,
  chatTimer: null,
  chatSig: '',
};
