'use client';

import React, { useState, useEffect, useRef } from 'react';
import { io, Socket } from 'socket.io-client';

export default function WidgetPage() {
  const [isOpen, setIsOpen] = useState(false);
  const [hotelId, setHotelId] = useState<string | null>(null);

  // Guest and Conversation State
  const [guestName, setGuestName] = useState('');
  const [guestId, setGuestId] = useState<string | null>(null);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [guestToken, setGuestToken] = useState<string | null>(null);
  const [isRegistered, setIsRegistered] = useState(false);

  // Messages & UI State
  const [messages, setMessages] = useState<{ sender: 'guest' | 'ai' | 'staff'; text: string; media_url?: string | null; time: string }[]>([]);
  const [inputValue, setInputValue] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [responderMode, setResponderMode] = useState<'ai' | 'human'>('ai');
  const [socketConnected, setSocketConnected] = useState(false);
  const [previewImage, setPreviewImage] = useState<string | null>(null);

  const socketRef = useRef<Socket | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // 1. Load Hotel ID from query params and Guest profile from localStorage
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const id = params.get('hotel_id');
    setHotelId(id);

    if (id) {
      const storedGuestName = localStorage.getItem(`jjnexus_guest_name_${id}`);
      const storedGuestId = localStorage.getItem(`jjnexus_guest_id_${id}`);
      const storedConvId = localStorage.getItem(`jjnexus_conv_id_${id}`);
      const storedToken = localStorage.getItem(`jjnexus_guest_token_${id}`);

      if (storedGuestName && storedGuestId && storedConvId) {
        setGuestName(storedGuestName);
        setGuestId(storedGuestId);
        setConversationId(storedConvId);
        setIsRegistered(true);

        if (storedToken) {
          setGuestToken(storedToken);
          loadMessageHistory(storedConvId, storedToken);
        } else {
          // Recover guest token if missing
          fetch('/api/auth/guest-token', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ hotel_id: id, conversation_id: storedConvId }),
          })
            .then(res => res.json())
            .then(data => {
              if (data.token) {
                localStorage.setItem(`jjnexus_guest_token_${id}`, data.token);
                setGuestToken(data.token);
                loadMessageHistory(storedConvId, data.token);
              }
            })
            .catch(err => console.error('Guest token recovery failed:', err));
        }
      }
    }
  }, []);

  // Post open/close message to parent iframe to resize itself
  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.parent.postMessage(isOpen ? 'jjnexus-widget-open' : 'jjnexus-widget-close', '*');
    }
  }, [isOpen]);

  // Scroll to bottom on new messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isTyping]);

  // 2. Establish Socket.IO Connection once registered & hotelId/guestToken is present
  useEffect(() => {
    if (!hotelId || !conversationId || !guestToken) return;

    let socketServer = process.env.NEXT_PUBLIC_SOCKET_SERVER_URL || 'http://localhost:4000';
    if (typeof window !== 'undefined' && window.location.protocol === 'https:') {
      socketServer = socketServer.replace(/^http:/, 'https:').replace(/^ws:/, 'wss:');
    }
    const socket = io(socketServer, {
      transports: ['websocket'],
      auth: { token: guestToken }
    });

    socketRef.current = socket;

    socket.on('connect', () => {
      setSocketConnected(true);
    });

    socket.on('disconnect', () => {
      setSocketConnected(false);
    });

    // Handle incoming messages
    socket.on('new_message', (data: any) => {
      if (data.conversation_id === conversationId) {
        const msg = data.message;
        if (msg.sender_type !== 'guest') {
          setMessages(prev => [
            ...prev,
            {
              sender: msg.sender_type,
              text: msg.message,
              media_url: msg.media_url,
              time: new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
            }
          ]);
        }
      }
    });

    // Handle typing indicator updates
    socket.on('typing_indicator', (data: any) => {
      if (data.conversation_id === conversationId && data.sender_type === 'ai') {
        setIsTyping(data.is_typing);
      }
    });

    // Handle takeover updates
    socket.on('takeover', (data: any) => {
      if (data.conversation_id === conversationId) {
        setResponderMode(data.responder_mode);
      }
    });

    return () => {
      socket.disconnect();
    };
  }, [hotelId, conversationId, guestToken]);

  // Load old messages from backend
  async function loadMessageHistory(convId: string, token?: string) {
    try {
      const tokenToUse = token || guestToken;
      if (!tokenToUse) return;
      const res = await fetch(`/api/chat/messages?conversation_id=${convId}&guest_token=${tokenToUse}`);
      if (res.ok) {
        const data = await res.json();
        const formatted = (data.messages || []).map((m: any) => ({
          sender: m.sender_type,
          text: m.message,
          media_url: m.media_url,
          time: new Date(m.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        }));
        setMessages(formatted);
      } else if (res.status === 401 && hotelId) {
        // Attempt token refresh using the expired token
        const refreshRes = await fetch('/api/auth/guest-token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ hotel_id: hotelId, conversation_id: convId, guest_token: tokenToUse }),
        });
        if (refreshRes.ok) {
          const refreshData = await refreshRes.json();
          if (refreshData.token) {
            localStorage.setItem(`jjnexus_guest_token_${hotelId}`, refreshData.token);
            setGuestToken(refreshData.token);
            // Retry history load
            const retryRes = await fetch(`/api/chat/messages?conversation_id=${convId}&guest_token=${refreshData.token}`);
            if (retryRes.ok) {
              const data = await retryRes.json();
              const formatted = (data.messages || []).map((m: any) => ({
                sender: m.sender_type,
                text: m.message,
                media_url: m.media_url,
                time: new Date(m.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
              }));
              setMessages(formatted);
            }
          }
        }
      }
    } catch (err) {
      console.error('History load failed:', err);
    }
  }

  // Register guest & create first conversation
  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    if (!guestName.trim() || !hotelId) return;

    try {
      const res = await fetch('/api/chat/message', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hotel_id: hotelId,
          guest_name: guestName.trim(),
          message: 'Hello! I just joined the chat.',
        }),
      });

      const data = await res.json();
      if (res.ok) {
        setGuestId(data.message.sender_name); // mock tracking
        setConversationId(data.conversation_id);
        setGuestToken(data.guest_token);
        setIsRegistered(true);

        localStorage.setItem(`jjnexus_guest_name_${hotelId}`, guestName.trim());
        localStorage.setItem(`jjnexus_guest_id_${hotelId}`, data.message.sender_name);
        localStorage.setItem(`jjnexus_conv_id_${hotelId}`, data.conversation_id);
        localStorage.setItem(`jjnexus_guest_token_${hotelId}`, data.guest_token);

        setMessages([
          {
            sender: 'guest',
            text: 'Hello! I just joined the chat.',
            time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
          }
        ]);
      }
    } catch (err) {
      console.error('Registration failed:', err);
    }
  }

  // Send message
  async function handleSendMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!inputValue.trim() || !hotelId || !conversationId) return;

    const userMsg = inputValue.trim();
    setInputValue('');

    // Append instantly locally
    setMessages(prev => [
      ...prev,
      {
        sender: 'guest',
        text: userMsg,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      }
    ]);

    try {
      const res = await fetch('/api/chat/message', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hotel_id: hotelId,
          guest_id: guestId,
          conversation_id: conversationId,
          guest_name: guestName,
          message: userMsg,
          guest_token: guestToken,
        }),
      });

      if (res.status === 401) {
        // Refresh token using the expired token
        const refreshRes = await fetch('/api/auth/guest-token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ hotel_id: hotelId, conversation_id: conversationId, guest_token: guestToken }),
        });
        if (refreshRes.ok) {
          const refreshData = await refreshRes.json();
          if (refreshData.token) {
            localStorage.setItem(`jjnexus_guest_token_${hotelId}`, refreshData.token);
            setGuestToken(refreshData.token);
            // Retry sending message with the refreshed token
            await fetch('/api/chat/message', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                hotel_id: hotelId,
                guest_id: guestId,
                conversation_id: conversationId,
                guest_name: guestName,
                message: userMsg,
                guest_token: refreshData.token,
              }),
            });
          }
        }
      }
    } catch (err) {
      console.error('Failed to dispatch message:', err);
    }
  }

  if (!isOpen) {
    // Launcher Button (Standard floating orb)
    return (
      <button
        onClick={() => setIsOpen(true)}
        style={{
          position: 'fixed', bottom: '20px', right: '20px',
          width: '60px', height: '60px', borderRadius: '50%',
          background: 'linear-gradient(135deg, #f97316, #ea580c)',
          border: 'none', cursor: 'pointer', display: 'flex',
          alignItems: 'center', justifyContent: 'center',
          boxShadow: '0 8px 30px rgba(249, 115, 22, 0.3)',
          transition: 'transform 0.2s', zIndex: 9999
        }}
        onMouseEnter={e => e.currentTarget.style.transform = 'scale(1.05)'}
        onMouseLeave={e => e.currentTarget.style.transform = 'scale(1)'}
      >
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
        </svg>
      </button>
    );
  }

  return (
    <div style={{
      position: 'fixed', bottom: '20px', right: '20px',
      width: '380px', height: '560px',
      background: '#ffffff', border: '1px solid #e2e8f0',
      borderRadius: '16px', boxShadow: '0 12px 40px rgba(0, 0, 0, 0.1)',
      display: 'flex', flexDirection: 'column', overflow: 'hidden',
      fontFamily: "'Inter', -apple-system, sans-serif", zIndex: 9999
    }}>
      {/* Widget Header */}
      <div style={{
        padding: '16px 20px',
        background: 'linear-gradient(135deg, #f97316, #ea580c)',
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        color: '#fff'
      }}>
        <div>
          <div style={{ fontWeight: '700', fontSize: '16px' }}>JJ Nexus Support</div>
          <div style={{ fontSize: '11px', opacity: 0.8, display: 'flex', alignItems: 'center', gap: '4px' }}>
            <span style={{ height: '6px', width: '6px', borderRadius: '50%', background: socketConnected ? '#4ade80' : '#f87171', display: 'inline-block' }} />
            {socketConnected ? 'Online' : 'Offline'}
          </div>
        </div>
        <button onClick={() => setIsOpen(false)} style={{ background: 'none', border: 'none', color: '#fff', cursor: 'pointer', padding: 0 }}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      </div>

      {/* Human Takeover Banner */}
      {responderMode === 'human' && (
        <div style={{ padding: '8px 12px', background: 'rgba(234, 179, 8, 0.1)', borderBottom: '1px solid rgba(234, 179, 8, 0.2)', color: '#eab308', fontSize: '12px', textAlign: 'center', fontWeight: '500' }}>
          A hotel agent has joined the conversation.
        </div>
      )}

      {/* Body Area */}
      <div style={{ flex: 1, padding: '20px', overflowY: 'auto', display: 'flex', flexDirection: 'column', background: '#f8fafc' }}>
        {!isRegistered ? (
          /* Registration overlay */
          <form onSubmit={handleRegister} style={{ margin: 'auto 0', display: 'grid', gap: '16px' }}>
            <div style={{ textAlign: 'center', marginBottom: '8px' }}>
              <div style={{ fontSize: '15px', color: '#0f172a', fontWeight: '600' }}>Welcome!</div>
              <div style={{ fontSize: '13px', color: '#475569', marginTop: '4px' }}>Please enter your name to start chatting.</div>
            </div>
            <input
              type="text" value={guestName} onChange={e => setGuestName(e.target.value)}
              required placeholder="Your Name" autoFocus
              style={{
                width: '100%', padding: '12px', background: '#ffffff',
                border: '1px solid #cbd5e1', borderRadius: '8px', color: '#0f172a',
                outline: 'none', boxSizing: 'border-box'
              }}
            />
            <button type="submit" style={{ padding: '12px', background: 'linear-gradient(135deg, #f97316, #ea580c)', border: 'none', borderRadius: '8px', color: '#fff', fontWeight: '600', cursor: 'pointer' }}>
              Start Chat
            </button>
          </form>
        ) : (
          /* Chat Message Thread */
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', flex: 1 }}>
            {messages.map((m, idx) => {
              const isGuest = m.sender === 'guest';
              const hasMedia = !!m.media_url;
              return (
                <div key={idx} style={{ display: 'flex', flexDirection: 'column', alignSelf: isGuest ? 'flex-end' : 'flex-start', maxWidth: '75%' }}>
                  {hasMedia ? (
                    <div style={{
                      borderRadius: '12px',
                      overflow: 'hidden',
                      border: '1px solid #1e1e2e',
                      background: '#13131a',
                      cursor: 'pointer',
                      boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
                      transition: 'transform 0.2s',
                    }}
                    onClick={() => setPreviewImage(m.media_url || null)}
                    >
                      <img 
                        src={m.media_url!} 
                        alt="Room View" 
                        loading="lazy"
                        style={{ width: '100%', height: 'auto', display: 'block', maxHeight: '180px', objectFit: 'cover' }}
                      />
                      {m.text && !m.text.startsWith('[Photo]') && (
                        <div style={{ padding: '10px 14px', fontSize: '13px', color: '#e4e4ef', borderTop: '1px solid #1e1e2e', lineHeight: '1.4' }}>
                          {m.text}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div style={{
                      padding: '10px 14px', borderRadius: '12px',
                      borderTopRightRadius: isGuest ? '2px' : '12px',
                      borderTopLeftRadius: isGuest ? '12px' : '2px',
                      background: isGuest ? 'linear-gradient(135deg, #f97316, #ea580c)' : '#ffffff',
                      border: isGuest ? 'none' : '1px solid #e2e8f0',
                      color: isGuest ? '#fff' : '#0f172a', fontSize: '13.5px', lineHeight: '1.4'
                    }}>{m.text}</div>
                  )}
                  <span style={{ fontSize: '10px', color: '#6b6b80', marginTop: '4px', alignSelf: isGuest ? 'flex-end' : 'flex-start' }}>{m.time}</span>
                </div>
              );
            })}

            {isTyping && (
              <div style={{ display: 'flex', gap: '4px', alignSelf: 'flex-start', background: '#ffffff', padding: '10px 16px', borderRadius: '12px', border: '1px solid #e2e8f0' }}>
                <span className="dot" style={{ height: '6px', width: '6px', borderRadius: '50%', background: '#f97316', display: 'inline-block', animation: 'bounce 1s infinite alternate' }} />
                <span className="dot" style={{ height: '6px', width: '6px', borderRadius: '50%', background: '#f97316', display: 'inline-block', animation: 'bounce 1s infinite alternate 0.2s' }} />
                <span className="dot" style={{ height: '6px', width: '6px', borderRadius: '50%', background: '#f97316', display: 'inline-block', animation: 'bounce 1s infinite alternate 0.4s' }} />
                <style>{`
                  @keyframes bounce {
                    from { transform: translateY(0); }
                    to { transform: translateY(-5px); }
                  }
                `}</style>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>
        )}
      </div>

      {/* Message Inputs Footer */}
      {isRegistered && (
        <form onSubmit={handleSendMessage} style={{ padding: '16px', borderTop: '1px solid #e2e8f0', background: '#ffffff', display: 'flex', gap: '10px' }}>
          <input
            type="text" value={inputValue} onChange={e => setInputValue(e.target.value)}
            placeholder="Type a message..."
            style={{
              flex: 1, padding: '10px 14px', background: '#f8fafc',
              border: '1px solid #cbd5e1', borderRadius: '8px', color: '#0f172a',
              outline: 'none'
            }}
          />
          <button type="submit" style={{
            background: 'linear-gradient(135deg, #f97316, #ea580c)',
            border: 'none', borderRadius: '8px', width: '38px', height: '38px',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            cursor: 'pointer', padding: 0
          }}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.5">
              <line x1="22" y1="2" x2="11" y2="13" />
              <polygon points="22 2 15 22 11 13 2 9 22 2" />
            </svg>
          </button>
        </form>
      )}

      {/* Fullscreen Image Preview Overlay (Feature 7) */}
      {previewImage && (
        <div 
          style={{
            position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            zIndex: 100000, cursor: 'zoom-out'
          }}
          onClick={() => setPreviewImage(null)}
        >
          <img 
            src={previewImage} 
            alt="Fullscreen View" 
            style={{ maxWidth: '90%', maxHeight: '90%', objectFit: 'contain', borderRadius: '8px', boxShadow: '0 8px 30px rgba(0,0,0,0.5)' }} 
          />
        </div>
      )}
    </div>
  );
}
