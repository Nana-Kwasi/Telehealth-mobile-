import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';

/*
 * Without this, one faulty screen closed the entire app. Now only that screen is
 * replaced by a message; the menu still works and Try again reopens the screen.
 */
export default class ScreenGuard extends React.Component {
  state = { failed: false };

  static getDerivedStateFromError() { return { failed: true }; }

  componentDidCatch(error) { console.warn('[screen]', this.props.name || '', error?.message); }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <View style={s.page} accessibilityRole="alert">
        <Text style={s.title}>This screen could not open</Text>
        <Text style={s.body}>Something went wrong on our side. Anything you already saved is safe. Try again, or open another screen from the menu.</Text>
        <TouchableOpacity accessibilityRole="button" style={s.btn} onPress={() => this.setState({ failed: false })}>
          <Text style={s.btnText}>Try again</Text>
        </TouchableOpacity>
      </View>
    );
  }
}

/** For a navigator's screenLayout: every screen gets its own guard. */
export const guardScreen = ({ children, route }) => <ScreenGuard name={route?.name}>{children}</ScreenGuard>;

const s = StyleSheet.create({
  page: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, backgroundColor: '#f7f8fa' },
  title: { fontSize: 20, fontWeight: '800', color: '#1e293b', marginBottom: 8, textAlign: 'center' },
  body: { fontSize: 15, lineHeight: 22, color: '#64748b', textAlign: 'center', marginBottom: 20 },
  btn: { backgroundColor: '#2f7d43', borderRadius: 999, paddingHorizontal: 26, paddingVertical: 13 },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 15 },
});
