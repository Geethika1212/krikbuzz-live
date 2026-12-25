import rateLimit from 'express-rate-limit';

function makeLimiter({ windowMs, max, code, message }) {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({
        error: { code, message },
      });
    },
  });
}

export const generalApiLimiter = makeLimiter({
  windowMs: 60_000,
  max: 180,
  code: 'RATE_LIMITED',
  message: 'Too many requests. Please slow down and try again shortly.',
});

export const authLimiter = makeLimiter({
  windowMs: 15 * 60_000,
  max: 30,
  code: 'AUTH_RATE_LIMITED',
  message: 'Too many login or registration attempts. Please try again in a few minutes.',
});

export const chatLimiter = makeLimiter({
  windowMs: 60_000,
  max: 12,
  code: 'CHAT_RATE_LIMITED',
  message: 'You are sending chat messages too quickly. Please wait a few seconds.',
});

export const aiLimiter = makeLimiter({
  windowMs: 60_000,
  max: 10,
  code: 'AI_RATE_LIMITED',
  message: 'Too many AI questions right now. Please wait a minute before asking again.',
});
