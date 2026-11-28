import {
  type BarcodeProduct,
  IsoDate,
  type Meal,
  Meal as MealSchema,
  type Per100g,
  mealForTime,
  normalizeBarcode,
} from '@mundfuld/shared';
import { type BarcodeScanningResult, CameraView, useCameraPermissions } from 'expo-camera';
import { type Href, Stack, router, useLocalSearchParams } from 'expo-router';
import { DIARY_HREF } from '@/lib/routes';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { type BarcodeAmount, BarcodeAmountInput } from '@/components/barcode-amount';
import { sf } from '@/components/icon';
import { Sheet } from '@/components/sheet';
import { MealPicker } from '@/log/meal-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { haptic } from '@/lib/haptics';
import {
  Alert,
  Button,
  Card,
  Header,
  IconWell,
  ListGroup,
  ListRow,
  Loading,
  Screen,
  T,
  TextField,
  useAnnounce,
} from '@/components/ui';
import { da } from '@/i18n/da';
import { ApiError } from '@/lib/api';
import { SourceInfo } from '@/components/source-info';
import { useBetaFlags } from '@/lib/beta-flags';
import { formatDa, formatNutrientGrams, localDateString } from '@/lib/format';
import { useSession } from '@/lib/session';
import { RADIUS, SPACE } from '@/theme/tokens';
import { font } from '@/theme/type';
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
  const insets = useSafeAreaInsets();
  const sourcesOn = useBetaFlags().has('sources');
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
  /** "Indtast tal" while the camera runs: the number field in a native sheet. */
  const [manualOpen, setManualOpen] = useState(false);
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
  /** The camera was allowed in this visit: after an error the scanner starts again. */
  const cameraAllowed = useRef(false);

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
        if (cameraAllowed.current) {
          handled.current = false;
          setScanning(true);
        }
      }
    },
    [api],
  );

  async function startCamera() {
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
    cameraAllowed.current = granted;
    if (!granted) return;
    handled.current = false;
    setScanning(true);
  }

  async function toggleCamera() {
    if (scanning) {
      setScanning(false);
      return;
    }
    await startCamera();
  }

  // The camera starts by itself when the screen opens (also from the "Scan stregkode" quick
  // action) – if it is allowed or the system can still ask. A denied camera shows the help.
  const autoStarted = useRef(false);
  useEffect(() => {
    if (!permission || autoStarted.current) return;
    autoStarted.current = true;
    if (permission.granted || permission.canAskAgain) void startCamera();
    else setDenied(true);
    // startCamera only uses state setters and the permission that triggered this effect.
  }, [permission]);

  function scanAgain() {
    setView('scan');
    setProduct(null);
    setAmount(null);
    setError(null);
    if (cameraAllowed.current) {
      handled.current = false;
      setScanning(true);
    }
  }

  function onScanned(result: BarcodeScanningResult) {
    if (handled.current) return;
    const ean = normalizeBarcode(result.data);
    if (!ean) return; // misread or another format – keep looking
    handled.current = true;
    haptic.light();
    void lookup(ean);
  }

  function submitManual() {
    const ean = normalizeBarcode(manual);
    setManualInvalid(ean === null);
    if (!ean) return;
    setManualOpen(false);
    void lookup(ean);
  }

  function leave() {
    if (router.canGoBack()) router.back();
    else router.replace(DIARY_HREF);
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
      haptic.success();
      // Feedback wherever the scan started (Søg tab, "Tilføj" sheet, diary): close the modals
      // and show that day in the diary, where the new row highlights.
      router.dismissTo({ pathname: '/', params: { dato: date } } as Href);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  function searchManually() {
    router.replace({ pathname: '/add', params: { dato: date, maaltid: meal } });
  }

  const back = view === 'scan' ? leave : scanAgain;
  const live = view === 'scan' && scanning;
  // VoiceOver: say where to hold the code when the live camera opens.
  useAnnounce(live ? da.barcode.frameHint : null);

  const toolbar = (
    <>
      <Header title={da.barcode.title} />
      <Stack.Toolbar placement="left">
        {view === 'scan' ? (
          <Stack.Toolbar.Button accessibilityLabel={da.barcode.back} onPress={back}>
            <Stack.Toolbar.Label>{da.common.close}</Stack.Toolbar.Label>
          </Stack.Toolbar.Button>
        ) : (
          <Stack.Toolbar.Button
            icon={sf('chevronLeft')}
            accessibilityLabel={da.barcode.back}
            onPress={back}
          />
        )}
      </Stack.Toolbar>
    </>
  );

  const manualField = (
    <>
      <TextField
        label={da.barcode.manualLabel}
        placeholder={da.barcode.manualPlaceholder}
        value={manual}
        onChangeText={setManual}
        keyboardType="number-pad"
        keyboardDone
        maxLength={20}
        autoComplete="off"
        returnKeyType="search"
        onSubmitEditing={submitManual}
        error={manualInvalid ? da.barcode.invalid : null}
        {...(manualOpen ? { autoFocus: true } : {})}
      />
      <Button
        label={da.barcode.manualSubmit}
        icon="search"
        variant="secondary"
        onPress={submitManual}
      />
    </>
  );

  // DESIGN-APP.md "Stregkode: full-screen modal with live camera": the preview fills the
  // screen under the bar, a frame shows where to hold the code, "Indtast tal" at the bottom.
  if (live) {
    return (
      <View style={styles.live}>
        {toolbar}
        <CameraView
          style={StyleSheet.absoluteFill}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: [...BARCODE_TYPES] }}
          onBarcodeScanned={onScanned}
          accessibilityLabel={da.barcode.cameraLabel}
          testID="barcode-camera"
        />
        <View style={styles.frame} pointerEvents="none">
          <View style={[styles.frameBox, { borderColor: colors.plateRing }]} />
          <T variant="smallStrong" style={styles.frameHint}>
            {da.barcode.frameHint}
          </T>
        </View>
        <View style={[styles.liveBottom, { paddingBottom: Math.max(insets.bottom, SPACE.l) }]}>
          {error ? <Alert>{error}</Alert> : null}
          <Button
            label={da.barcode.typeNumber}
            icon="keyboard"
            variant="secondary"
            onPress={() => setManualOpen(true)}
          />
        </View>
        <Sheet
          native
          visible={manualOpen}
          title={da.barcode.manualTitle}
          onClose={() => setManualOpen(false)}
        >
          {manualField}
        </Sheet>
      </View>
    );
  }

  return (
    <Screen gap={SPACE.xl}>
      {toolbar}

      {error ? <Alert>{error}</Alert> : null}

      {view === 'scan' ? (
        <>
          <Card gap={SPACE.l} style={styles.hero}>
            <IconWell icon="barcode" size={56} />
            <T style={styles.center}>{da.barcode.intro}</T>
            {requesting ? (
              <T variant="small" tone="muted" style={styles.center}>
                {da.barcode.askingCamera}
              </T>
            ) : null}
            <Button
              label={da.barcode.start}
              icon="camera"
              style={styles.full}
              onPress={() => void toggleCamera()}
              busy={requesting}
            />
          </Card>

          {denied ? (
            <Alert
              title={da.barcode.deniedTitle}
              testID="camera-denied"
              actions={
                <Button
                  label={da.barcode.openSettings}
                  icon="settings"
                  variant="quiet"
                  onPress={() => void Linking.openSettings()}
                />
              }
            >
              <T variant="small">{da.barcode.denied}</T>
              <T variant="small">{da.barcode.deniedSettings}</T>
              <T variant="small">{da.barcode.deniedManual}</T>
            </Alert>
          ) : null}

          <Card gap={SPACE.m}>{manualField}</Card>
        </>
      ) : null}

      {view === 'loading' ? (
        <Card style={styles.hero}>
          <Loading label={da.barcode.lookingUp} />
          <T tone="muted" style={styles.center}>
            {da.barcode.lookingUp}
          </T>
        </Card>
      ) : null}

      {view === 'notFound' ? (
        <Card style={styles.hero} gap={SPACE.m}>
          <IconWell icon="search" size={56} tone="muted" />
          <View accessibilityRole="alert" testID="barcode-not-found">
            <T variant="heading" style={styles.center}>
              {da.barcode.notFoundTitle}
            </T>
          </View>
          <T variant="small" tone="muted" style={styles.center}>
            {da.barcode.notFound}
          </T>
          {code ? (
            <T variant="caption" tone="muted" style={styles.code}>
              {code}
            </T>
          ) : null}
          <Button
            label={da.barcode.searchManually}
            icon="search"
            style={styles.full}
            onPress={searchManually}
          />
          <Button
            label={da.barcode.scanAgain}
            icon="barcode"
            variant="secondary"
            style={styles.full}
            onPress={scanAgain}
          />
        </Card>
      ) : null}

      {view === 'result' && product ? (
        <>
          <Card gap={SPACE.m}>
            <View style={[styles.badge, { backgroundColor: colors.accentSoft }]}>
              <T variant="caption" tone="accent" style={styles.bold}>
                {da.barcode.source}
              </T>
            </View>
            <View style={styles.titleRow}>
              <View style={styles.flex}>
                <T variant="heading" accessibilityRole="header">
                  {product.food.name}
                </T>
                {product.food.brand || product.quantity ? (
                  <T variant="small" tone="muted">
                    {[product.food.brand, product.quantity].filter((x) => !!x).join(' · ')}
                  </T>
                ) : null}
              </View>
              {sourcesOn ? <SourceInfo foodId={product.food.id} name={product.food.name} /> : null}
            </View>

            <View style={[styles.table, { borderColor: colors.line }]}>
              <View style={[styles.nutrient, { backgroundColor: colors.surfaceSunken }]}>
                <T variant="caption" tone="muted">
                  {da.barcode.per100}
                </T>
              </View>
              {NUTRIENTS.map((n) => {
                const v = product.food.per100g[n.key];
                return (
                  <View
                    key={n.key}
                    style={[
                      styles.nutrient,
                      styles.nutrientBorder,
                      { borderTopColor: colors.line },
                    ]}
                  >
                    <T
                      variant="small"
                      tone={n.key === 'sugar' ? 'muted' : 'ink'}
                      style={n.key === 'sugar' ? styles.indent : undefined}
                    >
                      {da.barcode.nutrients[n.key]}
                    </T>
                    <T variant="smallStrong" style={styles.tabular} testID={`n-${n.key}`}>
                      {v === null
                        ? da.barcode.missing
                        : n.unit === 'g'
                          ? `${formatNutrientGrams(v)} g`
                          : `${formatDa(v)} ${n.unit}`}
                    </T>
                  </View>
                );
              })}
            </View>
          </Card>

          <ListGroup footer={`${da.barcode.attribution}. ${da.barcode.checkData}`}>
            <ListRow
              icon="externalLink"
              label={da.barcode.productPage}
              sublabel={product.barcode}
              external
              accessibilityRole="link"
              onPress={() =>
                void WebBrowser.openBrowserAsync(da.barcode.productUrl(product.barcode))
              }
            />
            <ListRow
              icon="info"
              label={da.barcode.licenseRow}
              external
              accessibilityRole="link"
              onPress={() => void WebBrowser.openBrowserAsync(da.barcode.licenseUrl)}
            />
          </ListGroup>

          {!product.complete ? (
            <Alert
              title={da.barcode.incomplete}
              testID="barcode-incomplete"
              actions={
                <Button
                  label={da.barcode.searchManually}
                  icon="search"
                  variant="quiet"
                  onPress={searchManually}
                />
              }
            >
              {da.barcode.incompleteHint}
            </Alert>
          ) : (
            <Card gap={SPACE.l}>
              <BarcodeAmountInput
                per100g={product.food.per100g}
                portionUnits={product.food.portionUnits}
                initialUnit="portion"
                onChange={setAmount}
              />
              <MealPicker value={meal} onChange={setMeal} label={da.barcode.meal} />
              <Button
                label={busy ? da.review.saving : da.barcode.save}
                icon="check"
                onPress={() => void save(product)}
                disabled={!amount}
                busy={busy}
              />
            </Card>
          )}
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: SPACE.s },
  center: { textAlign: 'center' },
  bold: font(700),
  tabular: { fontVariant: ['tabular-nums'] },
  full: { alignSelf: 'stretch' },
  hero: { alignItems: 'center', paddingVertical: SPACE.xxl },
  code: { fontVariant: ['tabular-nums'], letterSpacing: 1 },
  live: { flex: 1, backgroundColor: '#000' },
  frame: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACE.l,
  },
  frameBox: { width: '78%', aspectRatio: 1.8, borderWidth: 3, borderRadius: RADIUS.control },
  frameHint: {
    color: '#ffffff',
    textAlign: 'center',
    paddingHorizontal: SPACE.xl,
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowRadius: 4,
  },
  liveBottom: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: SPACE.xl,
    gap: SPACE.m,
  },
  badge: {
    alignSelf: 'flex-start',
    borderRadius: RADIUS.pill,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  table: { borderWidth: 1, borderRadius: RADIUS.control, overflow: 'hidden' },
  nutrient: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: SPACE.m,
    paddingVertical: SPACE.s,
  },
  nutrientBorder: { borderTopWidth: StyleSheet.hairlineWidth },
  indent: { paddingLeft: SPACE.l },
});
