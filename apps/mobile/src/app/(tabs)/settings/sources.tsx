import { useFocusEffect } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { type DataSourcesResponse } from '@mundfuld/shared';
import { useCallback, useState } from 'react';
import { Header, ListGroup, ListRow, Screen, T } from '@/components/ui';
import { da } from '@/i18n/da';
import { useSession } from '@/lib/session';
import { SPACE } from '@/theme/tokens';

const t = da.settings;

function open(url: string) {
  void WebBrowser.openBrowserAsync(url);
}

/**
 * Indstillinger → Kilder og licenser (pushed): the FCDB attribution exactly as in
 * data/README.md, Open Food Facts with its licence, and the imported dataset versions.
 * Links are rows that open the in-app browser – never underlined text.
 */
export default function SourcesScreen() {
  const { api } = useSession();
  const [sources, setSources] = useState<DataSourcesResponse['sources']>([]);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      // A nice-to-have: the licence texts are shown even if this fails.
      void (async () => {
        try {
          const res = await api.getSources();
          if (alive) setSources(res.sources);
        } catch {
          // ignore
        }
      })();
      return () => {
        alive = false;
      };
    }, [api]),
  );

  return (
    <>
      <Header title={t.sourcesTitle} />
      <Screen gap={SPACE.xxxl}>
        <T variant="footnote" tone="muted" style={{ paddingHorizontal: SPACE.l }}>
          {t.sourcesHint}
        </T>
        <ListGroup
          title="FCDB"
          footer={
            <T variant="footnote" tone="muted" testID="fcdb-attribution">
              {`${t.fcdbCitation} ${t.fcdbDoi} – ${t.licensedUnder} ${t.fcdbLicense}.`}
            </T>
          }
        >
          <ListRow
            label={t.fcdbDoiRow}
            accessibilityRole="link"
            external
            onPress={() => open(t.fcdbDoi)}
          />
          <ListRow
            label={t.fcdbLicenseRow}
            accessibilityRole="link"
            external
            onPress={() => open(t.fcdbLicenseUrl)}
          />
        </ListGroup>
        <ListGroup title="Open Food Facts" footer={t.offText}>
          <ListRow
            label={t.offRow}
            accessibilityRole="link"
            external
            onPress={() => open(t.offUrl)}
            testID="off-attribution"
          />
          <ListRow
            label={t.offLicenseRow}
            accessibilityRole="link"
            external
            onPress={() => open(t.offLicenseUrl)}
          />
        </ListGroup>
        {sources.length ? (
          <ListGroup>
            {sources.map((s) => (
              <ListRow
                key={s.name}
                label={t.datasetVersion(
                  s.name === 'fcdb' ? 'FCDB' : s.name === 'off' ? 'Open Food Facts' : s.name,
                  s.version,
                )}
              />
            ))}
          </ListGroup>
        ) : null}
      </Screen>
    </>
  );
}
