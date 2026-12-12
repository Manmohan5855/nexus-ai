import { useState } from 'react';
import { Send } from 'lucide-react';
import { GlassCard } from '@/components/ui/GlassCard';
import { Button } from '@/components/ui/Button';
import { datasetsService } from '@/services/datasetsService';
import { workspaceService } from '@/services/workspaceService';
import { useAuthStore } from '@/stores/authStore';
import { useQuery } from '@tanstack/react-query';

export default function AssistantPage() {
  const { accessToken, activeProjectId } = useAuthStore();
  const [datasetId, setDatasetId] = useState('');
  const [conversationId, setConversationId] = useState<string | undefined>();
  const [message, setMessage] = useState('');
  const [messages, setMessages] = useState<Array<{ role: 'user' | 'assistant'; content: string }>>([]);
  const [loading, setLoading] = useState(false);
  const { data: datasets = [] } = useQuery({
    queryKey: ['datasets', activeProjectId],
    queryFn: () => datasetsService.list(activeProjectId || undefined),
    enabled: Boolean(accessToken),
  });

  const send = async () => {
    if (!message.trim()) return;
    const question = message.trim();
    setMessage('');
    setMessages((v) => [...v, { role: 'user', content: question }]);
    setLoading(true);
    try {
      const response = await workspaceService.chat({
        message: question,
        dataset_id: datasetId || datasets[0]?.id,
        project_id: activeProjectId || undefined,
        conversation_id: conversationId,
      });
      setConversationId(response.conversation_id);
      setMessages((v) => [...v, { role: 'assistant', content: response.answer }]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div><h1 className="font-display text-2xl font-bold">AI Data Assistant</h1><p className="mt-1 text-sm text-slate-500">Local Ollama enhanced with deterministic dataset analysis fallback.</p></div>
      <GlassCard className="flex h-[620px] flex-col p-5">
        <select value={datasetId || datasets[0]?.id || ''} onChange={(e) => setDatasetId(e.target.value)} className="mb-4 rounded-xl border px-3 py-2 text-sm dark:bg-[#0B1120]">
          {datasets.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <div className="flex-1 space-y-3 overflow-y-auto rounded-xl bg-slate-100/60 p-4 dark:bg-black/10">
          {messages.length === 0 && <p className="text-center text-sm text-slate-500">Ask for missing values, correlations, summaries, or chart ideas.</p>}
          {messages.map((m, i) => <div key={i} className={`max-w-[85%] rounded-xl px-4 py-3 text-sm ${m.role === 'user' ? 'ml-auto bg-[#00D4FF]/15' : 'bg-white dark:bg-[#0B1120]'}`}>{m.content}</div>)}
          {loading && <div className="w-fit rounded-xl bg-white px-4 py-3 text-sm dark:bg-[#0B1120]">Analyzing...</div>}
        </div>
        <div className="mt-4 flex gap-2">
          <input value={message} onChange={(e) => setMessage(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && send()} placeholder="Ask about this dataset..." className="flex-1 rounded-xl border px-4 py-3 text-sm dark:bg-[#0B1120]" />
          <Button variant="primary" onClick={send} loading={loading}><Send className="h-4 w-4" /></Button>
        </div>
      </GlassCard>
    </div>
  );
}
