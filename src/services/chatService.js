import { chatRepo, matchRepo } from '../db/repositories.js';
import { moderateChatMessage } from './aiService.js';
import { createHttpError } from '../middleware/errorHandler.js';
import { sanitizePlainText } from '../utils/sanitize.js';

export const chatService = {
  async getRecentMessages(matchId, limit = 50) {
    const match = await matchRepo.getMatchById(matchId);
    if (!match) {
      throw createHttpError(404, 'MATCH_NOT_FOUND', `Match "${matchId}" was not found.`);
    }
    const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 100);
    return chatRepo.getRecentApproved(matchId, safeLimit);
  },

  async postMessage({ matchId, user, message, io = null, customAiClient = null }) {
    const match = await matchRepo.getMatchById(matchId);
    if (!match) {
      throw createHttpError(404, 'MATCH_NOT_FOUND', `Match "${matchId}" was not found.`);
    }

    const cleanMessage = sanitizePlainText(message, 280);
    if (!cleanMessage) {
      throw createHttpError(400, 'EMPTY_MESSAGE', 'Message cannot be empty.');
    }

    // Anti-spam check: max 3 messages per 10 seconds per user
    const recentCount = await chatRepo.countRecentByUser(user.id, 10);
    if (recentCount >= 3) {
      throw createHttpError(
        429,
        'CHAT_SPAM_COOLDOWN',
        'Please wait a few seconds before sending another message.'
      );
    }

    // Moderation before publishing (local guardrails + Gemini AI if configured)
    const mod = await moderateChatMessage(cleanMessage, { customClient: customAiClient });

    const saved = await chatRepo.createMessage({
      matchId,
      userId: user.id,
      username: user.username,
      displayName: user.displayName,
      message: cleanMessage,
      moderationStatus: mod.allowed ? 'APPROVED' : 'BLOCKED',
      moderationSource: mod.source,
      moderationReason: mod.reason,
    });

    if (!mod.allowed) {
      throw createHttpError(
        422,
        'MESSAGE_BLOCKED',
        `Your message was blocked by ${mod.source === 'gemini' ? 'AI' : 'community'} moderation: ${mod.reason || 'Content violates chat guidelines.'}`
      );
    }

    // Broadcast approved message to all fans in the match room
    if (io) {
      io.to(`match:${matchId}`).emit('chat:new', {
        matchId,
        message: saved,
      });
    }

    return saved;
  },
};
