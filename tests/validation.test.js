import test from 'node:test';
import assert from 'node:assert/strict';
import {
  registerSchema,
  loginSchema,
  predictionSchema,
  chatMessageSchema,
  askMatchSchema,
} from '../src/validation/schemas.js';
import { sanitizePlainText, sanitizeAiText, stripSensitiveData } from '../src/utils/sanitize.js';

test('registerSchema accepts valid input and rejects short password / bad username', () => {
  assert.equal(
    registerSchema.safeParse({
      username: 'cricket_fan',
      email: 'fan@example.com',
      password: 'password123',
      displayName: 'Fan One',
    }).success,
    true
  );

  assert.equal(
    registerSchema.safeParse({
      username: 'bad name!',
      email: 'not-an-email',
      password: '123',
    }).success,
    false
  );
});

test('loginSchema requires identifier or email plus password', () => {
  assert.equal(loginSchema.safeParse({ identifier: 'fan@example.com', password: 'secret' }).success, true);
  assert.equal(loginSchema.safeParse({ password: 'secret' }).success, false);
});

test('predictionSchema accepts valid choices and rejects unknown team', () => {
  assert.equal(
    predictionSchema.safeParse({ predictedWinner: 'SLR', predictedTotalBand: '75_TO_95' }).success,
    true
  );
  assert.equal(predictionSchema.safeParse({ predictedWinner: 'INVALID' }).success, false);
});

test('chatMessageSchema enforces 1..280 characters', () => {
  assert.equal(chatMessageSchema.safeParse({ message: 'What a six!' }).success, true);
  assert.equal(chatMessageSchema.safeParse({ message: '   ' }).success, false);
  assert.equal(chatMessageSchema.safeParse({ message: 'a'.repeat(281) }).success, false);
});

test('askMatchSchema rejects too-short questions', () => {
  assert.equal(askMatchSchema.safeParse({ question: 'Who is winning?' }).success, true);
  assert.equal(askMatchSchema.safeParse({ question: 'a' }).success, false);
});

test('sanitization helpers strip HTML, control chars, emails, and API keys', () => {
  assert.equal(sanitizePlainText('  hello\u0000   world  '), 'hello world');
  assert.equal(sanitizeAiText('<script>alert(1)</script><b>Great shot</b>'), 'Great shot');
  const redacted = stripSensitiveData('mail me at test@example.com Bearer abc.def.ghi AIzaSy123456789012345678901234');
  assert.ok(redacted.includes('[EMAIL]'));
  assert.ok(redacted.includes('[REDACTED]'));
  assert.ok(redacted.includes('[REDACTED_KEY]'));
});
