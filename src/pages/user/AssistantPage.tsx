import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { requestApi, requestError } from '../../api/client';
import UserHeader from './UserHeader';
import './AssistantPage.css';

interface ChatMessage {
  id: number;
  from: 'student' | 'assistant';
  text: string;
}

interface AssistantReply {
  reply: string;
  source: 'ai' | 'queue-data';
}

const SUGGESTIONS = [
  'How many people are ahead of me?',
  'How long is my wait?',
  'Which line is shortest right now?',
  'Which services are open?',
];

const MESSAGE_LIMIT = 300;

function AssistantPage() {
  const [messages, setMessages] = useState<ChatMessage[]>([{
    id: 0,
    from: 'assistant',
    text: 'Hi! Ask me about your place in line, your wait, or which line is shortest right now.',
  }]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<{ message: string; status: number } | null>(null);
  const nextId = useRef(1);
  const endOfChat = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endOfChat.current?.scrollIntoView?.({ block: 'end' });
  }, [messages]);

  async function send(text: string) {
    const question = text.trim();
    if (!question || sending) return;
    setMessages((current) => [...current, { id: nextId.current++, from: 'student', text: question }]);
    setDraft('');
    setError(null);
    setSending(true);
    try {
      const answer = await requestApi<AssistantReply>('/api/assistant', {
        method: 'POST', body: JSON.stringify({ message: question }),
      });
      setMessages((current) => [...current, { id: nextId.current++, from: 'assistant', text: answer.reply }]);
    } catch (problem) {
      const failure = requestError(problem);
      setError({ message: failure.message, status: failure.status });
    } finally {
      setSending(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void send(draft);
  }

  return (
    <div className="assistant-page">
      <UserHeader />
      <main className="assistant-main">
        <section className="assistant-card" aria-labelledby="assistant-title">
          <p className="assistant-eyebrow">QUEUE ASSISTANT</p>
          <h1 id="assistant-title">Ask about the line</h1>
          <p className="assistant-note">Answers use live queue data. Wait times are estimates.</p>

          <div className="assistant-chat" aria-live="polite">
            {messages.map((message) => (
              <div key={message.id} className={`assistant-message assistant-message--${message.from}`}>
                <span className="assistant-message__author">{message.from === 'student' ? 'You' : 'Assistant'}</span>
                <p>{message.text}</p>
              </div>
            ))}
            {sending && <div className="assistant-message assistant-message--assistant" role="status"><p>Checking the queue…</p></div>}
            <div ref={endOfChat} />
          </div>

          {error && (
            <p className="assistant-error" role="alert">
              {error.message} {error.status === 401 && <Link to="/login">Sign in</Link>}
            </p>
          )}

          <div className="assistant-suggestions" aria-label="Suggested questions">
            {SUGGESTIONS.map((suggestion) => (
              <button key={suggestion} type="button" disabled={sending} onClick={() => void send(suggestion)}>{suggestion}</button>
            ))}
          </div>

          <form className="assistant-form" onSubmit={submit}>
            <label htmlFor="assistant-question" className="assistant-sr-only">Your question</label>
            <input
              id="assistant-question"
              value={draft}
              maxLength={MESSAGE_LIMIT}
              placeholder="Type a question about the queue"
              autoComplete="off"
              onChange={(event) => setDraft(event.target.value)}
            />
            <button type="submit" disabled={sending || !draft.trim()}>Send</button>
          </form>
        </section>
      </main>
    </div>
  );
}

export default AssistantPage;
