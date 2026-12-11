/**
 * ChatService — Centralized chat operations.
 * Equivalent to a dedicated chat/messaging microservice.
 */
import { base44 } from '@/api/base44Client';
import { STREAM } from './constants';
import RateLimitService from './RateLimitService';

class ChatService {
  /** Send a moderated chat message */
  async sendMessage({ streamId, user, wallet, messageData }) {
    if (!user) throw new Error('Please sign in to chat');
    if (!streamId) throw new Error('No active stream');
    
    const messageContent = typeof messageData === 'string' ? messageData : messageData.message;
    if (!messageContent?.trim()) throw new Error('Empty message');
    // Cap message length to prevent abuse
    if (messageContent.length > 500) throw new Error('Message too long (max 500 characters)');

    // Rate limit: max 5 messages per 5 seconds
    const rateCheck = RateLimitService.checkChat(user.email);
    if (!rateCheck.allowed) {
      throw new Error(`Slow down! Try again in ${Math.ceil(rateCheck.retryAfterMs / 1000)}s`);
    }

    // AI moderation
    const moderation = await base44.functions.invoke('aiModerateContent', {
      content_type: 'chat_message',
      content: messageContent,
      stream_id: streamId,
      user_email: user.email,
      user_name: user.full_name || 'Anonymous',
    });
    if (!moderation.data?.approved) {
      throw new Error(moderation.data?.reason || 'Message blocked');
    }

    const message = {
      stream_id: streamId,
      sender_email: user.email,
      sender_name: user.full_name || 'Anonymous',
      message: messageContent,
      message_type: messageData.message_type || 'text',
      vip_level: wallet?.vip_level || 0,
      mentions: messageData.mentions || [],
      reply_to_id: messageData.reply_to_id || null,
      reply_to_content: messageData.reply_to_content || null,
      reply_to_sender: messageData.reply_to_sender || null,
    };
    let saved;
    try {
      saved = await base44.entities.ChatMessage.create(message);
    } catch (error) {
      if (!['PGRST204', '42703'].includes(error.code) &&
          !(error.code === '23502' && error.message?.includes('"user_email"'))) throw error;
      saved = await base44.entities.ChatMessage.create({
        stream_id: streamId,
        user_email: user.email,
        message: messageContent,
      });
    }
    return this.normalizeMessage(saved);
  }

  normalizeMessage(message) {
    const senderEmail = message.sender_email || message.user_email;
    return {
      ...message,
      sender_email: senderEmail,
      sender_name: message.sender_name || senderEmail?.split('@')[0] || 'Viewer',
      message_type: message.message_type || 'text',
    };
  }

  async list(streamId) {
    const rows = await base44.entities.ChatMessage.filter({ stream_id: streamId }, '-created_date', STREAM.MAX_CHAT_BUFFER);
    return rows.reverse().map(message => this.normalizeMessage(message));
  }

  /** Create an optimistic message for instant UI feedback */
  createOptimisticMessage({ streamId, user, messageData, wallet }) {
    const messageContent = typeof messageData === 'string' ? messageData : messageData.message;
    return {
      id: `optimistic-${crypto.randomUUID()}`,
      stream_id: streamId,
      sender_email: user.email,
      sender_name: user.full_name || 'Anonymous',
      message: messageContent,
      message_type: messageData.message_type || 'text',
      vip_level: wallet?.vip_level || 0,
      created_date: new Date().toISOString(),
    };
  }

  /** Subscribe to new chat messages for a stream */
  subscribe(streamId, onNewMessage) {
    // Server-side filter: only this stream's messages reach this client.
    return base44.entities.ChatMessage.subscribe(
      (event) => {
        if (event.type === 'create' && event.data?.stream_id === streamId) {
          onNewMessage(this.normalizeMessage(event.data));
        }
      },
      { filter: `stream_id=eq.${streamId}`, channel: `chat-${streamId}` }
    );
  }

  /** Add a message to the buffer with deduplication and cap */
  addToBuffer(messages, newMessage) {
    // Skip if already exists
    if (messages.some(m => m.id === newMessage.id)) return messages;
    
    // Remove matching optimistic message
    const filtered = messages.filter(m => !(
      m.id?.startsWith('optimistic-') &&
      m.sender_email === newMessage.sender_email &&
      m.message === newMessage.message
    ));
    
    const next = [...filtered, newMessage];
    return next.length > STREAM.MAX_CHAT_BUFFER ? next.slice(-STREAM.MAX_CHAT_BUFFER) : next;
  }

  /** Extract unique recent chatters from messages */
  getRecentChatters(messages) {
    const seen = new Set();
    return messages.reduce((acc, msg) => {
      if (!seen.has(msg.sender_email)) {
        seen.add(msg.sender_email);
        acc.push({ sender_email: msg.sender_email, sender_name: msg.sender_name });
      }
      return acc;
    }, []);
  }
}

export default new ChatService();
