import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { usePageTitle } from '@/hooks/usePageTitle';
import { toast } from 'sonner';
import { Save, LogOut, Bell, Banknote, Package, Users, MessageSquareHeart, Keyboard, RotateCcw } from 'lucide-react';
import type { CurrencyCode } from '@/types';
import { useAppData } from '@/app/providers';
import { useUpdateWorkspace, useWorkspace } from '@/hooks/useData';
import { useAttention } from '@/hooks/useAttention';
import { ATTENTION_GROUP_LABELS, type AttentionGroup } from '@/lib/calculations/attention';
import { cn } from '@/lib/utils';
import { Card, CardBody, CardHeader, PageHeader, Chip } from '@/components/ui/primitives';
import { Button } from '@/components/ui/button';
import { Checkbox, Field, Input, Select } from '@/components/ui/inputs';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';

const CURRENCIES: Array<{ value: CurrencyCode; label: string }> = [
  { value: 'BDT', label: 'BDT — Bangladeshi Taka (৳)' },
  { value: 'USD', label: 'USD — US Dollar ($)' },
  { value: 'EUR', label: 'EUR — Euro (€)' },
  { value: 'GBP', label: 'GBP — Pound Sterling (£)' },
  { value: 'INR', label: 'INR — Indian Rupee (₹)' },
];

/** The four notification areas, in the order the bell and notification center use. */
const NOTIFICATION_AREAS: Array<{ group: AttentionGroup; label: string; icon: typeof Bell }> = [
  { group: 'money', label: ATTENTION_GROUP_LABELS.money, icon: Banknote },
  { group: 'stock', label: ATTENTION_GROUP_LABELS.stock, icon: Package },
  { group: 'sales', label: ATTENTION_GROUP_LABELS.sales, icon: Users },
  { group: 'customers', label: ATTENTION_GROUP_LABELS.customers, icon: MessageSquareHeart },
];

const SHORTCUTS = [
  { keys: ['Ctrl', 'K'], description: 'Open global search (⌘ on Mac)' },
  { keys: ['Esc'], description: 'Close dialogs, search and menus' },
  { keys: ['↑', '↓'], description: 'Move through search results' },
  { keys: ['Enter'], description: 'Open the selected search result' },
  { keys: ['G', 'then'], description: 'Jump to a module: O Overview · C Cash Flow · I Inventory · P Pricing · S Sales · U Customer Care · N Notifications · , Settings' },
] as const;

function ShortcutKeys({ keys }: { keys: readonly string[] }) {
  return (
    <span className="flex shrink-0 items-center gap-1">
      {keys.map((k) => (
        <kbd key={k} className="rounded-md border border-line bg-canvas px-1.5 py-0.5 text-2xs font-bold text-ink-soft shadow-soft">
          {k}
        </kbd>
      ))}
    </span>
  );
}

/** Workspace settings + account + notification preferences + shortcuts. */
export function SettingsPage() {
  usePageTitle('Settings');
  const navigate = useNavigate();
  const { signOut, user, demo, resetDemoData } = useAppData();
  const workspace = useWorkspace();
  const updateWorkspace = useUpdateWorkspace();
  const attention = useAttention();

  const [name, setName] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>('BDT');
  const [allowNegativeStock, setAllowNegativeStock] = useState(false);
  const [signOutOpen, setSignOutOpen] = useState(false);

  useEffect(() => {
    if (workspace.data) {
      setName(workspace.data.name);
      setCurrency(workspace.data.currency);
      setAllowNegativeStock(workspace.data.allowNegativeStock);
    }
  }, [workspace.data]);

  const dirty = workspace.data
    ? name !== workspace.data.name || currency !== workspace.data.currency || allowNegativeStock !== workspace.data.allowNegativeStock
    : false;

  const save = async () => {
    if (!name.trim()) {
      toast.error('Workspace name is required.');
      return;
    }
    try {
      await updateWorkspace.mutateAsync({ name: name.trim(), currency, allowNegativeStock });
    } catch {
      // toast shown
    }
  };

  return (
    <>
      <PageHeader title="Settings" />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Workspace preferences */}
        <Card>
          <CardHeader title="Workspace" />
          <CardBody className="space-y-4">
            <Field label="Workspace name" htmlFor="ws-name">
              <Input id="ws-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your business name" />
            </Field>
            <Field label="Currency" htmlFor="ws-currency">
              <Select id="ws-currency" value={currency} onChange={(e) => setCurrency(e.target.value as CurrencyCode)}>
                {CURRENCIES.map((c) => (
                  <option key={c.value} value={c.value}>{c.label}</option>
                ))}
              </Select>
            </Field>
            <Checkbox
              id="ws-negstock"
              label="Allow stock to go negative on stock-out"
              checked={allowNegativeStock}
              onChange={(e) => setAllowNegativeStock(e.target.checked)}
            />
            <div className="flex justify-end">
              <Button onClick={save} loading={updateWorkspace.isPending} disabled={!dirty}>
                <Save className="h-4 w-4" aria-hidden /> Save settings
              </Button>
            </div>
          </CardBody>
        </Card>

        {/* Account */}
        <Card>
          <CardHeader title="Account" />
          <CardBody className="space-y-4">
            <div className="flex items-center gap-3 rounded-xl border border-line bg-canvas/50 p-4">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-100 text-sm font-extrabold text-brand-700" aria-hidden>
                {(user?.name ?? user?.email ?? '?').slice(0, 1).toUpperCase()}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-ink">{user?.name ?? 'Owner'}</p>
                <p className="truncate text-xs text-ink-faint">{user?.email}</p>
              </div>
              {demo ? (
                <Chip tone="amber" dot>
                  Demo
                </Chip>
              ) : (
                <Chip tone="green" dot>
                  Signed in
                </Chip>
              )}
            </div>
            {demo && (
              <p className="rounded-lg border border-amber-100 bg-amber-50 px-3 py-2.5 text-xs leading-5 text-amber-800">
                You are exploring the <strong>demo workspace</strong> — a sample business that lives only in this
                browser. Nothing is sent to a server, and signing out returns you to the sign-in screen.
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              {demo && (
                <Button variant="outline" onClick={() => resetDemoData()}>
                  <RotateCcw className="h-4 w-4" aria-hidden /> Reset demo data
                </Button>
              )}
              <Button variant="soft-danger" onClick={() => setSignOutOpen(true)}>
                <LogOut className="h-4 w-4" aria-hidden /> Sign out
              </Button>
            </div>
          </CardBody>
        </Card>

        {/* Notification preferences */}
        <Card>
          <CardHeader
            title={<span className="flex items-center gap-2"><Bell className="h-4 w-4 text-brand-500" aria-hidden /> Notifications</span>}
          />
          <CardBody>
            <ul className="divide-y divide-line rounded-xl border border-line">
              {NOTIFICATION_AREAS.map(({ group, label, icon: Icon }) => {
                const muted = attention.isGroupMuted(group);
                const mutedCount = attention.mutedItems.filter((item) => item.group === group).length;
                return (
                  <li key={group} className="flex items-center gap-3 px-3.5 py-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-canvas text-brand-500" aria-hidden>
                      <Icon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-ink">
                        {label}
                        {muted && mutedCount > 0 && (
                          <span className="ml-1.5 text-xs font-semibold text-danger-600">
                            · {mutedCount} hidden
                          </span>
                        )}
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={!muted}
                      onClick={() => attention.toggleGroupMuted(group)}
                      className={cn(
                        'relative h-6 w-11 shrink-0 rounded-full border transition-colors',
                        muted ? 'border-line bg-canvas' : 'border-brand-200 bg-brand-100',
                      )}
                      aria-label={`${muted ? 'Show' : 'Mute'} ${label.toLowerCase()} notifications`}
                    >
                      <span
                        className={cn(
                          'absolute top-[3px] h-4 w-4 rounded-full shadow transition-all',
                          muted ? 'left-[3px] bg-ink-faint' : 'left-[23px] bg-brand-500',
                        )}
                      />
                    </button>
                  </li>
                );
              })}
            </ul>
          </CardBody>
        </Card>

        {/* Keyboard shortcuts */}
        <Card>
          <CardHeader
            title={<span className="flex items-center gap-2"><Keyboard className="h-4 w-4 text-brand-500" aria-hidden /> Keyboard shortcuts</span>}
          />
          <CardBody>
            <ul className="divide-y divide-line">
              {SHORTCUTS.map((s) => (
                <li key={s.description} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                  <span className="text-sm text-ink-soft">{s.description}</span>
                  <ShortcutKeys keys={s.keys} />
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      </div>

      <ConfirmDialog
        open={signOutOpen}
        onClose={() => setSignOutOpen(false)}
        title={demo ? 'Leave the demo?' : 'Sign out?'}
        message={
          demo
            ? 'You will leave the demo workspace and return to the sign-in page. Your demo edits stay in this browser until you reset them.'
            : 'You will be returned to the sign-in page.'
        }
        confirmLabel={demo ? 'Leave demo' : 'Sign out'}
        onConfirm={async () => {
          await signOut();
          navigate('/auth');
        }}
      />
    </>
  );
}
