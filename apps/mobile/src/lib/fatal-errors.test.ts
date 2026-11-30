import { installFatalErrorAlert } from './fatal-errors';

type Handler = (error: unknown, isFatal?: boolean) => void;

function setup(dev = false) {
  const previous = jest.fn();
  const show = jest.fn();
  let handler: Handler = previous;
  const utils = { getGlobalHandler: () => handler, setGlobalHandler: (h: Handler) => (handler = h) };
  installFatalErrorAlert(utils, show, dev);
  return { previous, show, fire: (e: unknown, fatal?: boolean) => handler(e, fatal) };
}

test('shows a fatal error once instead of passing it to the crashing handler', () => {
  const { previous, show, fire } = setup();
  fire(new Error('boom'), true);
  fire(new Error('again'), true);
  expect(show).toHaveBeenCalledTimes(1);
  expect(show.mock.calls[0][1]).toContain('boom');
  expect(previous).not.toHaveBeenCalled();
});

test('non-fatal errors and development keep the default handler', () => {
  const prod = setup();
  prod.fire(new Error('soft'), false);
  expect(prod.previous).toHaveBeenCalledTimes(1);
  const dev = setup(true);
  dev.fire(new Error('boom'), true);
  expect(dev.previous).toHaveBeenCalledTimes(1);
  expect(dev.show).not.toHaveBeenCalled();
});
