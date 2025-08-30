import React, { useState, useEffect, useRef } from 'react';
import { ChatMessage } from '@/entities/ChatMessage';
import { User } from '@/entities/User';
import { InvokeLLM, GenerateImage } from '@/integrations/Core';
import { AnimatePresence } from 'framer-motion';

import ChatHeader from '../components/chat/ChatHeader';
import MessageBubble from '../components/chat/MessageBubble';
import ChatInput from '../components/chat/ChatInput';
import WelcomeMessage from '../components/chat/WelcomeMessage';

export default function Chat() {
    const [messages, setMessages] = useState([]);
    const [isLoading, setIsLoading] = useState(false);
    const [user, setUser] = useState(null);
    const messagesEndRef = useRef(null);
    const [showTyping, setShowTyping] = useState(false);

    useEffect(() => {
        loadUserAndMessages();
    }, []);

    useEffect(() => {
        scrollToBottom();
    }, [messages, showTyping]);

    const loadUserAndMessages = async () => {
        try {
            const currentUser = await User.me();
            setUser(currentUser);
            const chatHistory = await ChatMessage.list('-created_date', 50);
            setMessages(chatHistory.reverse());
        } catch (error) {
            console.error('Error loading user or messages:', error);
        }
    };

    const scrollToBottom = () => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    };

    const handleSendMessage = async (content) => {
        if (!user) return;

        setIsLoading(true);

        const userMessageData = {
            content,
            sender: 'user',
            timestamp: new Date().toISOString(),
            type: 'text'
        };
        const savedUserMessage = await ChatMessage.create(userMessageData);
        setMessages(prev => [...prev, savedUserMessage]);
        
        setShowTyping(true);

        try {
            const llmResponse = await InvokeLLM({
                prompt: `You are a helpful, friendly AI assistant. Your capabilities include chatting and generating images.
Analyze the user's message: "${content}".

Your task is to determine if the user wants to generate an image.
- If the user is asking for an image (e.g., "draw a ...", "create a picture of ...", "이미지 만들어줘", "그려줘"), respond with a JSON object to trigger the image generation.
- Otherwise, respond with a normal conversational text message in Korean.

If it is an image request, provide a JSON object with this exact schema:
{"is_image_request": true, "image_prompt": "A detailed, descriptive prompt for an image generation model, in English.", "reply_text": "A short reply in Korean telling the user you are creating the image. (e.g., '네, 이미지를 생성하고 있어요.')"}

If it is NOT an image request, provide a JSON object with this exact schema:
{"is_image_request": false, "reply_text": "Your conversational reply in Korean."}
`,
                response_json_schema: {
                    type: "object",
                    properties: {
                        is_image_request: { type: "boolean" },
                        image_prompt: { type: "string" },
                        reply_text: { type: "string" }
                    },
                    required: ["is_image_request", "reply_text"]
                }
            });

            setShowTyping(false);
            
            const replyTextMessage = {
                content: llmResponse.reply_text,
                sender: 'ai',
                timestamp: new Date().toISOString(),
                type: 'text'
            };
            const savedReplyTextMessage = await ChatMessage.create(replyTextMessage);
            setMessages(prev => [...prev, savedReplyTextMessage]);

            if (llmResponse.is_image_request && llmResponse.image_prompt) {
                const imageResult = await GenerateImage({ prompt: llmResponse.image_prompt });
                if (imageResult && imageResult.url) {
                    const aiImageMessage = {
                        content: llmResponse.image_prompt,
                        sender: 'ai',
                        timestamp: new Date().toISOString(),
                        type: 'image',
                        image_url: imageResult.url
                    };
                    const savedAiImageMessage = await ChatMessage.create(aiImageMessage);
                    setMessages(prev => [...prev, savedAiImageMessage]);
                } else {
                    throw new Error("Image generation failed.");
                }
            }

        } catch (error) {
            console.error('Error in conversation flow:', error);
            setShowTyping(false);
            const errorMessage = {
                content: "죄송합니다, 요청을 처리하는 중 오류가 발생했습니다. 다시 시도해 주세요.",
                sender: 'ai',
                timestamp: new Date().toISOString(),
                type: 'text'
            };
            await ChatMessage.create(errorMessage);
            setMessages(prev => [...prev, errorMessage]);
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <div className="min-h-screen bg-gradient-to-br from-gray-50 via-white to-gray-50 flex flex-col">
            <ChatHeader />
            
            <div className="flex-1 overflow-y-auto">
                <div className="max-w-4xl mx-auto px-4 py-6">
                    {messages.length === 0 ? (
                        <WelcomeMessage />
                    ) : (
                        <div className="space-y-2">
                            <AnimatePresence>
                                {messages.map((message) => (
                                    <MessageBubble 
                                        key={message.id} 
                                        message={message} 
                                    />
                                ))}
                            </AnimatePresence>
                            
                            {showTyping && (
                                <MessageBubble 
                                    message={{ sender: 'ai' }} 
                                    isTyping={true} 
                                />
                            )}
                        </div>
                    )}
                    <div ref={messagesEndRef} />
                </div>
            </div>
            
            <ChatInput onSendMessage={handleSendMessage} isLoading={isLoading} />
        </div>
    );
}
