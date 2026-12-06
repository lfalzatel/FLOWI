'use client';
import { Send, Users } from 'lucide-react';
import { SharedExpenseEditor, SharedDraft, emptySharedDraft } from '@/components/forms/SharedExpenseEditor';
import type { useFriends } from '@/components/FriendsProvider';
import type { useSharedLinks } from '@/components/SharedLinksProvider';
import { useT } from '@/lib/i18n';

// Gasto compartido (quién debe cuánto) y "¿Es de otra persona? Enviar a un amigo"
export function ShareSection({ shared, setShared, amountNum, peopleNames, friends, linkFor, editId, fmt, cents, canSend, onSend }: {
  shared: SharedDraft | null;
  setShared: (v: SharedDraft | null) => void;
  amountNum: number;
  peopleNames: string[];
  friends: ReturnType<typeof useFriends>['friends'];
  linkFor: ReturnType<typeof useSharedLinks>['linkFor'];
  editId?: string;
  fmt: (n: number) => string;
  cents: boolean;
  canSend: boolean;    // gasto nuevo y con cuenta (no invitado)
  onSend: () => void;
}) {
  const { t } = useT();
  return shared ? (
      <div className="mt-2">
        <SharedExpenseEditor draft={shared} total={amountNum} knownNames={peopleNames}
                             friends={friends} linkStatus={(fu) => (editId ? linkFor(editId, fu)?.status : undefined)}
                             fmt={fmt} cents={cents} onChange={setShared} onRemove={() => setShared(null)} />
      </div>
    ) : (
      <>
      <button type="button" onClick={() => setShared(emptySharedDraft())} data-tour="exp-shared"
              className={`mt-2 flex items-center gap-1.5 text-xs font-semibold text-accent t-mono`}>
        <Users className="w-4 h-4" /> {t('Compartir este gasto (opcional)')}
      </button>
      {/* El gasto es 100 % de otra persona (p. ej. le escaneaste el recibo): se le envía sin guardarlo aquí */}
      {canSend && (
        <button type="button" onClick={onSend} disabled={!(amountNum > 0)} data-tour="exp-send"
                title={amountNum > 0 ? undefined : t('Primero escribe el monto')}
                className={`mt-2 flex items-center gap-1.5 text-xs font-semibold text-accent disabled:opacity-40 t-mono`}>
          <Send className="w-4 h-4" /> {t('¿Es de otra persona? Enviar a un amigo')}
        </button>
      )}
      </>
  );
}
