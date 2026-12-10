import assert from 'node:assert/strict';
import test from 'node:test';
import { profileDisplayName, profileInitials } from '../display';

test('profile initials match the header avatar (first two name parts)', () => {
  assert.equal(profileInitials({ fullName: 'Luiz Andrei', email: 'x@y.com' }), 'LA');
  assert.equal(profileInitials({ fullName: 'Luiz Andrei Copetti', email: 'x@y.com' }), 'LA');
  assert.equal(profileDisplayName({ fullName: '  Luiz Andrei  ', email: 'x@y.com' }), 'Luiz Andrei');
});

test('profile initials fall back to email local part or a placeholder', () => {
  assert.equal(profileInitials({ fullName: null, email: 'la@x.com' }), 'L');
  assert.equal(profileInitials({ fullName: '   ', email: '  ' }), 'U');
  assert.equal(profileInitials(null), '?');
});
