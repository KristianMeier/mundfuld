import {
  type BarcodeProduct,
  IsoDate,
  MEAL_ORDER,
  type Meal,
  Meal as MealSchema,
  type Per100g,
  mealForTime,
  normalizeBarcode,
} from '@mundfuld/shared';
import { type BarcodeScanningResult, CameraView, useCameraPermissions } from 'expo-camera';
import { router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { type BarcodeAmount, BarcodeAmountInput } from '@/components/barcode-amount';
import { Alert, Body, Button, Card, Screen, TextField, Title } from '@/components/ui';
import { da } from '@/i18n/da';
import { ApiError } from '@/lib/api';
import { formatDa, localDateString } from '@/lib/format';
import { useSession } from '@/lib/session';
import { RADIUS } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

type Step = 'scan' | 'loading' | 'result' | 'notFound';

/** The four retail formats OFF uses (SPEC.md F7); QR codes etc. are ignored. */
const BARCODE_TYPES = ['ean13', 'ean8', 'upc_a', 'upc_e'] as const;

const NUTRIENTS: { key: keyof Per100g; unit: string }[] = [
  { key: 'kcal', unit: 'kcal' },
  { key: 'protein', unit: 'g' },
  { key: 'carbs', unit: 'g' },
  { key: 'sugar', unit: 'g' },
  { key: 'fat', unit: 'g' },
  { key: 'fiber', unit: 'g' },
  { key: 'salt', unit: 'g' },
];

function errorMessage(err: unknown): string {
  return err instanceof ApiError ? err.message : da.common.genericError;
}

/**
 * Barcode scanning (SPEC.md F7): the camera's built-in scanner (expo-camera) or the number
 * typed in → GET /api/foods/barcode/:ean (cache, then Open Food Facts) → product → amount →
 * save with logSource 'barcode'. Params: ?dato=YYYY-MM-DD&maaltid=breakfast|lunch|dinner|snack.
 */
export default function BarcodeScreen() {
  const { api } = useSession();
  const { colors } = useTheme();
  const params = useLocalSearchParams<{ dato?: string; maaltid?: string }>();
  const parsedDate = IsoDate.safeParse(params.dato);
  const date = parsedDate.success ? parsedDate.data : localDateString();
  const parsedMeal = MealSchema.safeParse(params.maaltid);

  const [permission, requestPermission] = useCameraPermissions();
  const [view, setView] = useState<Step>('scan');
  const [scanning, setScanning] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const [denied, setDenied] = useState(false);
  const [manual, setManual] = useState('');
  const [manualInvalid, setManualInvalid] = useState(false);
  const [code, setCode] = useState<string | null>(null);
  const [product, setProduct] = useState<BarcodeProduct | null>(null);
  const [amount, setAmount] = useState<BarcodeAmount | null>(null);
  const [meal, setMeal] = useState<Meal>(
    parsedMeal.success ? parsedMeal.data : mealForTime(new Date()),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The scanner fires many times per second; only the first valid code counts.
  const handled = useRef(false);

  const lookup = useCallback(
    async (ean: string) => {
      setScanning(false);
      setCode(ean);
      setError(null);
      setView('loading');
      try {
        const p = await api.getBarcodeProduct(ean);
        setAmount(null);
        setProduct(p);
        setView('result');
      } catch (err) {
        if (err instanceof ApiError && err.code === 'NOT_FOUND') {
          setView('notFound');
          return;
        }
        setError(errorMessage(err));
        setView('scan');
      }
    },
    [api],
  );

  const scanAgain = useCallback(() => {
    setView('scan');
    setProduct(null);
    setAmount(null);
    setError(null);
  }, []);

  // Android back button: leave the camera or the product card before leaving the screen.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (scanning) {
        setScanning(false);
        return true;
      }
      if (view === 'result' || view === 'notFound') {
        scanAgain();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [scanning, view, scanAgain]);

  async function toggleCamera() {
    if (scanning) {
      setScanning(false);
      return;
    }
    setError(null);
    let granted = permission?.granted ?? false;
    if (!granted) {
      setRequesting(true);
      try {
        granted = (await requestPermission()).granted;
      } catch {
        granted = false;
      } finally {
        setRequesting(false);
      }
    }
    setDenied(!granted);
    if (!granted) return;
    handled.current = false;
    setScanning(true);
  }

  function onScanned(result: BarcodeScanningResult) {
    if (handled.current) return;
    const ean = normalizeBarcode(result.data);
    if (!ean) return; // misread or another format – keep looking
    handled.current = true;
    void lookup(ean);
  }

  function submitManual() {
    const ean = normalizeBarcode(manual);
    setManualInvalid(ean === null);
    if (ean) void lookup(ean);
  }

  function leave() {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }

  async function save(p: BarcodeProduct) {
    if (!amount) return;
    setBusy(true);
    setError(null);
    try {
      await api.saveEntries({
        date,
        meal,
        items: [{ foodId: p.food.id, ...amount, logSource: 'barcode' }],
      });
      leave();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  function searchManually() {
    router.push({ pathname: '/search', params: { dato: date, maaltid: meal } });
  }

  const back = view === 'scan' ? leave : scanAgain;

  return (
    <Screen>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={da.barcode.back}
          onPress={back}
          style={styles.backButton}
        >
          <Text style={{ color: colors.accent, fontSize: 16 }}>{`← ${da.barcode.back}`}</Text>
        </Pressable>
        <Title>{da.barcode.title}</Title>
      </View>

      {error ? <Alert>{error}</Alert> : null}

      {view === 'scan' ? (
        <>
          <Card>
            <Body>{da.barcode.intro}</Body>
            <Body muted>{da.barcode.cameraExplain}</Body>
            {scanning ? (
              <View style={styles.cameraBox}>
                <CameraView
                  style={StyleSheet.absoluteFill}
                  facing="back"
                  barcodeScannerSettings={{ barcodeTypes: [...BARCODE_TYPES] }}
                  onBarcodeScanned={onScanned}
                  accessibilityLabel={da.barcode.cameraLabel}
                  testID="barcode-camera"
                />
              </View>
            ) : null}
            {requesting || scanning ? (
              <Text style={{ color: colors.inkMuted }} accessibilityLiveRegion="polite">
                {requesting ? da.barcode.askingCamera : da.barcode.scanning}
              </Text>
            ) : null}
            <Button
              label={scanning ? da.barcode.stop : da.barcode.start}
              onPress={() => void toggleCamera()}
              busy={requesting}
            />
            {denied ? (
              <View
                accessibilityRole="alert"
                style={[styles.problem, { borderColor: colors.danger }]}
                testID="camera-denied"
              >
                <Text style={[styles.bold, { color: colors.ink }]}>{da.barcode.deniedTitle}</Text>
                <Body>{da.barcode.denied}</Body>
                <Body>{da.barcode.deniedSettings}</Body>
                <Button
                  label={da.barcode.openSettings}
                  variant="secondary"
                  onPress={() => void Linking.openSettings()}
                />
                <Body>{da.barcode.deniedManual}</Body>
              </View>
            ) : null}
          </Card>

          <Card>
            <TextField
              label={da.barcode.manualLabel}
              placeholder={da.barcode.manualPlaceholder}
              value={manual}
              onChangeText={setManual}
              keyboardType="number-pad"
              maxLength={20}
              autoComplete="off"
              returnKeyType="search"
              onSubmitEditing={submitManual}
              error={manualInvalid ? da.barcode.invalid : null}
            />
            <Button label={da.barcode.manualSubmit} variant="secondary" onPress={submitManual} />
          </Card>
        </>
      ) : null}

      {view === 'loading' ? (
        <Card>
          <ActivityIndicator color={colors.accent} />
          <Body muted>{da.barcode.lookingUp}</Body>
        </Card>
      ) : null}

      {view === 'notFound' ? (
        <Card>
          <View accessibilityRole="alert" testID="barcode-not-found">
            <Text style={[styles.h2, { color: colors.ink }]}>{da.barcode.notFoundTitle}</Text>
          </View>
          <Body muted>{da.barcode.notFound}</Body>
          {code ? <Body muted>{code}</Body> : null}
          <Button label={da.barcode.searchManually} variant="secondary" onPress={searchManually} />
          <Button label={da.barcode.scanAgain} variant="secondary" onPress={scanAgain} />
        </Card>
      ) : null}

      {view === 'result' && product ? (
        <Card>
          <View style={[styles.badge, { borderColor: colors.line }]}>
            <Text style={{ color: colors.ink, fontSize: 12, fontWeight: '600' }}>
              {da.barcode.source}
            </Text>
          </View>
          <Text accessibilityRole="header" style={[styles.h2, { color: colors.ink }]}>
            {product.food.name}
          </Text>
          {product.food.brand || product.quantity ? (
            <Body muted>
              {[product.food.brand, product.quantity].filter((x) => !!x).join(' · ')}
            </Body>
          ) : null}

          <Text style={[styles.bold, { color: colors.ink }]}>{da.barcode.per100}</Text>
          {NUTRIENTS.map((n) => {
            const v = product.food.per100g[n.key];
            return (
              <View key={n.key} style={[styles.nutrient, { borderTopColor: colors.line }]}>
                <Text style={{ color: colors.ink, paddingLeft: n.key === 'sugar' ? 16 : 0 }}>
                  {da.barcode.nutrients[n.key]}
                </Text>
                <Text style={{ color: colors.ink }} testID={`n-${n.key}`}>
                  {v === null ? da.barcode.missing : `${formatDa(v)} ${n.unit}`}
                </Text>
              </View>
            );
          })}

          <Text style={{ color: colors.inkMuted, fontSize: 12 }}>
            {`${da.barcode.attribution} (`}
            <Text
              style={{ color: colors.accent }}
              accessibilityRole="link"
              onPress={() => void WebBrowser.openBrowserAsync(da.barcode.licenseUrl)}
            >
              {da.barcode.license}
            </Text>
            {') · '}
            <Text
              style={{ color: colors.accent }}
              accessibilityRole="link"
              onPress={() =>
                void WebBrowser.openBrowserAsync(da.barcode.productUrl(product.barcode))
              }
            >
              {product.barcode}
            </Text>
            {` · ${da.barcode.checkData}`}
          </Text>

          {!product.complete ? (
            <View
              accessibilityRole="alert"
              style={[styles.problem, { borderColor: colors.danger }]}
              testID="barcode-incomplete"
            >
              <Text style={[styles.bold, { color: colors.ink }]}>{da.barcode.incomplete}</Text>
              <Body>{da.barcode.incompleteHint}</Body>
              <Button
                label={da.barcode.searchManually}
                variant="secondary"
                onPress={searchManually}
              />
            </View>
          ) : (
            <>
              <BarcodeAmountInput
                per100g={product.food.per100g}
                portionUnits={product.food.portionUnits}
                initialUnit="portion"
                onChange={setAmount}
              />
              <Text style={[styles.bold, { color: colors.ink }]}>{da.barcode.meal}</Text>
              <View
                style={styles.chips}
                accessibilityRole="radiogroup"
                accessibilityLabel={da.barcode.meal}
              >
                {MEAL_ORDER.map((m) => {
                  const selected = m === meal;
                  return (
                    <Pressable
                      key={m}
                      accessibilityRole="radio"
                      accessibilityState={{ selected, checked: selected }}
                      accessibilityLabel={da.diary.meals[m]}
                      onPress={() => setMeal(m)}
                      style={[
                        styles.chip,
                        {
                          borderColor: selected ? colors.accent : colors.line,
                          backgroundColor: selected ? colors.accent : colors.surfaceRaised,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          color: selected ? colors.accentInk : colors.ink,
                          fontWeight: '600',
                        }}
                      >
                        {da.diary.meals[m]}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <Button
                label={busy ? da.common.loading : da.barcode.save}
                onPress={() => void save(product)}
                disabled={!amount}
                busy={busy}
              />
            </>
          )}
        </Card>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: 4 },
  backButton: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  cameraBox: {
    width: '100%',
    aspectRatio: 4 / 3,
    borderRadius: RADIUS,
    overflow: 'hidden',
    backgroundColor: '#000',
  },
  problem: { borderWidth: 1, borderRadius: RADIUS, padding: 12, gap: 8 },
  bold: { fontSize: 15, fontWeight: '700' },
  h2: { fontSize: 20, fontWeight: '700' },
  badge: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  nutrient: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingVertical: 4,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
});
