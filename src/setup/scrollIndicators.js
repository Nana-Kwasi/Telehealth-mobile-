import React from 'react';

/*
 * No vertical scroll bar anywhere in the app.
 *
 * On the phone the vertical indicator was drawn in the middle of the screen
 * (about a sixth of the way in) on every scrolling screen, for every role.
 * The app scrolls with the finger and shows its own position cues, so the
 * bar adds nothing. Overriding React Native's exported ScrollView once here
 * covers every ScrollView, FlatList and SectionList (the lists import it from
 * 'react-native' and read it when they render). Horizontal indicators are
 * left as each screen sets them.
 */
// require, not `import * as`: a namespace copy would be cached with the old getter.
const RN = require('react-native');
const Original = RN.ScrollView;
if (Original && !Original.__nessaNoVerticalBar) {
  const NessaScrollView = function NessaScrollView(props) {
    return React.createElement(Original, { ...props, showsVerticalScrollIndicator: false });
  };
  Object.assign(NessaScrollView, Original);
  NessaScrollView.displayName = 'ScrollView';
  NessaScrollView.__nessaNoVerticalBar = true;
  try {
    Object.defineProperty(RN, 'ScrollView', {
      configurable: true, enumerable: true, get: () => NessaScrollView,
    });
  } catch { /* leave the stock ScrollView */ }
}
