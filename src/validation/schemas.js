import { z } from 'zod';

export const registerSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters.')
    .max(24, 'Username must be at most 24 characters.')
    .regex(/^[a-zA-Z0-9_]+$/, 'Username may only contain letters, numbers, and underscores.'),
  email: z.string().trim().email('Please provide a valid email address.').max(255),
  password: z
    .string()
    .min(6, 'Password must be at least 6 characters.')
    .max(128, 'Password is too long.'),
  displayName: z
    .string()
    .trim()
    .min(2, 'Display name must be at least 2 characters.')
    .max(50, 'Display name must be at most 50 characters.')
    .optional(),
});

export const loginSchema = z.object({
  identifier: z.string().trim().min(2, 'Email or username is required.').max(255).optional(),
  email: z.string().trim().min(2).max(255).optional(),
  password: z.string().min(1, 'Password is required.').max(128),
}).refine((data) => Boolean(data.identifier || data.email), {
  message: 'Please provide your email or username.',
  path: ['identifier'],
});

export const updateProfileSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(2, 'Display name must be at least 2 characters.')
    .max(50, 'Display name must be at most 50 characters.'),
});

export const predictionSchema = z.object({
  predictedWinner: z.enum(['SLR', 'MTK', 'TIE'], {
    errorMap: () => ({ message: 'predictedWinner must be SLR, MTK, or TIE.' }),
  }),
  predictedTotalBand: z
    .enum(['UNDER_75', '75_TO_95', 'OVER_95'])
    .optional()
    .nullable(),
});

export const chatMessageSchema = z.object({
  message: z
    .string()
    .trim()
    .min(1, 'Message cannot be empty.')
    .max(280, 'Message must be 280 characters or fewer.'),
});

export const askMatchSchema = z.object({
  question: z
    .string()
    .trim()
    .min(2, 'Please ask a question (at least 2 characters).')
    .max(300, 'Question must be 300 characters or fewer.'),
  matchId: z.string().trim().min(1).max(64).optional(),
});

/**
 * Helper to validate request body with Zod and return clean 400 error responses.
 */
export function validateBody(schema) {
  return (req, res, next) => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      const details = parsed.error.issues.map((issue) => ({
        field: issue.path.join('.') || 'body',
        message: issue.message,
      }));
      return res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: details[0]?.message || 'Invalid request payload.',
          details,
        },
      });
    }
    req.validatedBody = parsed.data;
    return next();
  };
}
