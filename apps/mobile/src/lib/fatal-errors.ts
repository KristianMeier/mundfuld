import { Alert } from 'react-native';
import { da } from '@/i18n/da';

type FatalHandler = (error: unknown, isFatal?: boolean) => void;
type ErrorUtilsLike = { getGlobalHandler(): FatalHandler; setGlobalHandler(h: FatalHandler): void };

/**
 * Release builds: show an unhandled JS error instead of closing the app. Crash logs from TestFlight
 * leave out the error text, so without this a fatal JS error cannot be found. Non-fatal errors and
 * development keep React Native's own handling. Nothing is sent or stored.
 */
export function installFatalErrorAlert(
  utils = (globalThis as { ErrorUtils?: ErrorUtilsLike }).ErrorUtils,
  show: (title: string, message: string) => void = (title, message) => Alert.alert(title, message),
  dev: boolean = __DEV__,
): void {
  if (!utils || dev) return;
  const previous = utils.getGlobalHandler();
  let shown = false;
  utils.setGlobalHandler((error, isFatal) => {
    if (!isFatal) return previous(error, isFatal);
    if (shown) return;
    shown = true;
    const e = error as { message?: unknown; stack?: unknown } | null;
    const stack = typeof e?.stack === 'string' ? e.stack.slice(0, 600) : '';
    show(da.common.genericError, `${String(e?.message ?? error)}

${stack}`.trim());
  });
}
