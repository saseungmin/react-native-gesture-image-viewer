// The RN preset aliases window to the Node global, which Reanimated treats as a browser.
if (globalThis.window === globalThis) {
  delete globalThis.window;
}

jest.mock('react-native-worklets', () => require('react-native-worklets/src/mock'));

require('react-native-reanimated').setUpTests();

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
