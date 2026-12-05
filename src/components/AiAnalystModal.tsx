import React, { useState } from 'react';
import { Cylinder, TransferRecord, VendorModel, WarehouseModel, UserProfile } from '../types';
import { analyzeCylinderData } from '../services/aiAnalystService';
import {
  Sparkles,
  Send,
  Bot,
  User,
  X,
  ShieldCheck,
  HelpCircle,
  Database,
  RefreshCw,
  AlertCircle,
} from 'lucide-react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  cylinders: Cylinder[];
  transfers: TransferRecord[];
  vendors: VendorModel[];
  warehouses: WarehouseModel[];
  userProfile: UserProfile | null;
}

interface ChatMessage {
  id: string;
  sender: 'user' | 'ai';
  text: string;
  sources?: string[];
  isAiPowered?: boolean;
  timestamp: string;
}

const SAMPLE_QUESTIONS = [
  'Vendor mana yang paling banyak punya cylinder >90 hari?',
  'Berapa cylinder vendor Samator yang masih outstanding?',
  'Tabung apa yang paling lama berada di IDMG?',
  'Berapa stock O2 di LBCT?',
  'Tabung nomor CYL-001 terakhir digunakan dimana?',
  'Berapa cylinder yang sedang IN USE?',
  'Berapa transfer yang belum diterima?',
  'Berikan summary kondisi cylinder minggu ini.',
];

export const AiAnalystModal: React.FC<Props> = ({
  isOpen,
  onClose,
  cylinders,
  transfers,
  vendors,
  warehouses,
  userProfile,
}) => {
  const [inputQuery, setInputQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      sender: 'ai',
      text: 'Halo! Saya adalah **AI Cylinder Analyst** yang didukung oleh Gemini. Saya siap membantu Anda menganalisis data inventaris tabung gas berdasarkan data aktual di dalam database tanpa melakukan perubahan apa pun.\n\nSilakan pilih pertanyaan di bawah atau ketik pertanyaan Anda sendiri!',
      sources: ['System Assistant'],
      isAiPowered: true,
      timestamp: new Date().toISOString(),
    },
  ]);

  if (!isOpen) return null;

  const handleSend = async (queryText?: string) => {
    const q = queryText || inputQuery;
    if (!q.trim() || loading) return;

    const userMsgId = 'user_' + Date.now();
    const newMsg: ChatMessage = {
      id: userMsgId,
      sender: 'user',
      text: q,
      timestamp: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, newMsg]);
    if (!queryText) setInputQuery('');
    setLoading(true);

    try {
      const result = await analyzeCylinderData(
        q,
        cylinders,
        transfers,
        vendors,
        warehouses,
        userProfile
      );

      const aiMsgId = 'ai_' + Date.now();
      setMessages((prev) => [
        ...prev,
        {
          id: aiMsgId,
          sender: 'ai',
          text: result.answer,
          sources: result.sources,
          isAiPowered: result.isAiPowered,
          timestamp: result.timestamp,
        },
      ]);
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        {
          id: 'err_' + Date.now(),
          sender: 'ai',
          text: `Maaf, terjadi kesalahan saat memproses analisis data: ${err.message || 'Unknown error'}`,
          sources: ['System Error'],
          timestamp: new Date().toISOString(),
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4 overflow-y-auto animate-fade-in">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-4xl h-[88vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-gradient-to-r from-cyan-950/80 via-slate-900 to-slate-950 text-white">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-cyan-600 to-blue-600 flex items-center justify-center shadow-lg shadow-cyan-500/20 text-white">
              <Sparkles className="w-5 h-5 animate-pulse" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-slate-100">
                  AI Cylinder Analyst
                </h2>
                <span className="text-[10px] px-2 py-0.5 rounded bg-cyan-950 text-cyan-300 border border-cyan-800 font-semibold">
                  Gemini-3.8-Flash
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Analisis data aktual inventaris multi-warehouse secara aman (Read-Only)
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Security & Read-Only Notice */}
        <div className="bg-cyan-50 dark:bg-cyan-950/40 border-b border-cyan-200 dark:border-cyan-900/50 px-6 py-2.5 flex items-center gap-2 text-xs text-cyan-800 dark:text-cyan-300">
          <ShieldCheck className="w-4 h-4 text-cyan-600 dark:text-cyan-400 shrink-0" />
          <span>
            <strong>Secure Read-Only Mode:</strong> AI hanya membaca data sesuai otorisasi RBAC Anda ({userProfile?.role} - {userProfile?.assignedWarehouse}) dan tidak dapat memodifikasi database.
          </span>
        </div>

        {/* Chat Messages Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4 bg-slate-50 dark:bg-slate-950">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex items-start gap-3 ${
                msg.sender === 'user' ? 'flex-row-reverse' : 'flex-row'
              }`}
            >
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 shadow-xs ${
                  msg.sender === 'user'
                    ? 'bg-cyan-600 text-white'
                    : 'bg-slate-800 text-cyan-400 border border-slate-700'
                }`}
              >
                {msg.sender === 'user' ? <User className="w-4 h-4" /> : <Bot className="w-4 h-4" />}
              </div>
              <div
                className={`max-w-[80%] rounded-2xl px-4 py-3 text-xs sm:text-sm leading-relaxed ${
                  msg.sender === 'user'
                    ? 'bg-cyan-600 text-white rounded-tr-none'
                    : 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-800 shadow-sm rounded-tl-none'
                }`}
              >
                <div className="whitespace-pre-wrap">{msg.text}</div>

                {msg.sources && msg.sources.length > 0 && (
                  <div className="mt-3 pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2 text-[11px] text-slate-400">
                    <Database className="w-3.5 h-3.5 text-cyan-500" />
                    <span>Sumber: {msg.sources.join(' • ')}</span>
                    {msg.isAiPowered !== undefined && (
                      <span className="ml-auto px-1.5 py-0.5 rounded bg-cyan-100 dark:bg-cyan-950 text-cyan-700 dark:text-cyan-300 text-[10px]">
                        {msg.isAiPowered ? 'Gemini AI' : 'Deterministic Engine'}
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))}

          {loading && (
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-slate-800 text-cyan-400 border border-slate-700 flex items-center justify-center animate-pulse">
                <Bot className="w-4 h-4" />
              </div>
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl px-4 py-3 text-xs text-slate-500 flex items-center gap-2">
                <RefreshCw className="w-4 h-4 animate-spin text-cyan-500" />
                <span>AI Cylinder Analyst sedang menganalisis database...</span>
              </div>
            </div>
          )}
        </div>

        {/* Quick Sample Questions Suggestions */}
        <div className="px-6 py-2.5 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 overflow-x-auto">
          <p className="text-[11px] font-semibold text-slate-400 mb-1.5 flex items-center gap-1">
            <HelpCircle className="w-3.5 h-3.5 text-cyan-500" /> Contoh Pertanyaan Cepat:
          </p>
          <div className="flex items-center gap-2 pb-1 overflow-x-auto scrollbar-none">
            {SAMPLE_QUESTIONS.map((q, idx) => (
              <button
                key={idx}
                onClick={() => handleSend(q)}
                disabled={loading}
                className="px-3 py-1 rounded-lg text-xs font-medium bg-slate-100 hover:bg-cyan-50 dark:bg-slate-800 dark:hover:bg-cyan-950/60 text-slate-700 dark:text-slate-300 hover:text-cyan-700 dark:hover:text-cyan-300 border border-slate-200 dark:border-slate-700 transition whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                {q}
              </button>
            ))}
          </div>
        </div>

        {/* Input Bar */}
        <div className="px-6 py-3 bg-slate-100 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex items-center gap-3">
          <input
            type="text"
            placeholder="Tanyakan analisis inventaris tabung pada AI Analyst..."
            value={inputQuery}
            onChange={(e) => setInputQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSend()}
            disabled={loading}
            className="flex-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-2.5 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500 disabled:opacity-50"
          />
          <button
            onClick={() => handleSend()}
            disabled={loading || !inputQuery.trim()}
            className="flex items-center gap-2 px-5 py-2.5 bg-cyan-600 hover:bg-cyan-500 text-white rounded-xl text-xs sm:text-sm font-semibold transition shadow-md shadow-cyan-600/20 disabled:opacity-50"
          >
            <Send className="w-4 h-4" />
            <span className="hidden sm:inline">Kirim</span>
          </button>
        </div>
      </div>
    </div>
  );
};
