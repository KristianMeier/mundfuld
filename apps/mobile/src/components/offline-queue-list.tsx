import { type Href, router } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator } from 'react-native';
import { da } from '@/i18n/da';
import { type QueuedLog, useOfflineQueue } from '@/lib/offline-queue';
import { useBetaFlags } from '@/lib/beta-flags';
import { useSession } from '@/lib/session';
import { IconButton, ListGroup, ListRow } from './ui';

const t = da.offline;

function what(item: QueuedLog): string {
  return item.kind === 'photo' ? t.photoItem : t.textItem(item.text ?? '');
}

/**
 * Beta "offline" in the diary: "Logget uden net" – the logs waiting on the phone. Opening the
 * diary (and the phone coming online) sends the waiting ones one by one; a ready one opens the
 * review with "Tjek og gem" (/log?ko=<id>). Render it only with the beta switch on.
 */
export function OfflineQueueList() {
  const { api, user } = useSession();
  const userId = user?.id ?? null;
  const { items, sending, queue } = useOfflineQueue(userId);

  useEffect(() => {
    if (!userId) return;
    void queue.flush(api, userId).catch(() => undefined);
    return queue.network.onOnline(() => void queue.flush(api, userId).catch(() => undefined));
  }, [api, userId, queue]);

  if (!userId || items.length === 0) return null;

  return (
    <ListGroup
      title={`${t.title} · ${t.count(items.length)}`}
      footer={t.hint}
      testID="offline-queue"
    >
      {items.map((item) => {
        const label = what(item);
        const status =
          sending === item.id
            ? t.sending
            : item.status === 'ready'
              ? t.ready
              : item.status === 'failed' || item.error
                ? (item.error ?? da.common.genericError)
                : t.waiting;
        const remove = (
          <IconButton
            icon="trash"
            tone="muted"
            label={t.discardLabel(label)}
            onPress={() => void queue.remove(item.id)}
          />
        );
        if (item.status === 'ready') {
          return (
            <ListRow
              key={item.id}
              icon={item.kind === 'photo' ? 'camera' : 'keyboard'}
              label={label}
              sublabel={status}
              accessibilityLabel={t.reviewLabel(label)}
              onPress={() => router.push(`/log?ko=${encodeURIComponent(item.id)}` as Href)}
              right={remove}
            />
          );
        }
        return (
          <ListRow
            key={item.id}
            icon={item.kind === 'photo' ? 'camera' : 'keyboard'}
            label={label}
            sublabel={status}
            chevron={false}
            {...(item.status === 'failed'
              ? {
                  accessibilityLabel: `${t.retry}: ${label}`,
                  onPress: () => void queue.retry(api, item.id, userId),
                }
              : {})}
            right={sending === item.id ? <ActivityIndicator /> : remove}
          />
        );
      })}
    </ListGroup>
  );
}

/** The diary's "Logget uden net" section, shown only with the beta switch "offline" on. */
export function OfflineQueueSection() {
  const beta = useBetaFlags();
  return beta.has('offline') ? <OfflineQueueList /> : null;
}
