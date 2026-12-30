import { useState } from 'react';
import { toast } from 'sonner';
import { Check, Copy } from 'lucide-react';
import { REPLY_TONE_LABELS, type ReplyTone } from '@/lib/calculations/reply';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/inputs';

/** Reply draft actions shared by complaint dialogs: tones + copy button. */
export function ReplyToneSelect({ tone, onToneChange }: { tone: ReplyTone; onToneChange: (t: ReplyTone) => void }) {
  return (
    <Select value={tone} onChange={(e) => onToneChange(e.target.value as ReplyTone)} aria-label="Reply tone">
      {(Object.keys(REPLY_TONE_LABELS) as ReplyTone[]).map((t) => (
        <option key={t} value={t}>
          {REPLY_TONE_LABELS[t]} tone
        </option>
      ))}
    </Select>
  );
}

export function CopyReplyButton({
  text,
  label = 'Copy reply',
  toastMessage = 'Reply copied to clipboard.',
}: {
  text: string;
  label?: string;
  toastMessage?: string;
}) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      toast.success(toastMessage);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      toast.error('Could not copy automatically. Select the text and copy manually.');
    }
  };
  return (
    <Button variant="outline" onClick={copy}>
      {copied ? <Check className="h-4 w-4 text-brand-600" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
      {copied ? 'Copied' : label}
    </Button>
  );
}
